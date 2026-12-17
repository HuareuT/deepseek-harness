/** Browser-authorization login flow for the TripBuddy desktop shell. */

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { TripbuddyAccountSession } from './tripbuddy-session.ts'
import type { TripbuddyAccountView, TripbuddySignInAttempt } from './welcome-api.ts'

/** Attempt state the machine tracks internally; the renderer view omits absent optional fields. */
interface InternalAttempt {
  readonly id: string
  readonly phase: TripbuddySignInAttempt['phase']
  readonly authorizeUrl?: string
}

/** Full session the backend returns once the browser authorization completes. */
export interface TripbuddyLoginSession extends TripbuddyAccountSession {
  readonly userId: number
  readonly displayName: string
  readonly accessToken: string
  readonly refreshToken: string
  /** Private-registry npm token minted during the browser leg; undefined when minting failed. */
  readonly registryToken: string | undefined
}

/** Credentials persisted for silent cold-start sign-in. */
export interface TripbuddyStoredCredentials {
  readonly apiUrl: string
  readonly userId: number
  readonly username: string
  readonly displayName: string
  readonly refreshToken: string
  readonly roles: readonly { code: string; name: string }[]
  readonly menus: readonly string[]
  readonly isAdmin: boolean
}

/** Environment carrying the backend URL override. */
export interface TripbuddyLoginEnvironment {
  readonly DSH_TRIPBUDDY_AUTH_URL?: string | undefined
}

/** Production TripBuddy backend; local development overrides through DSH_TRIPBUDDY_AUTH_URL. */
const DEFAULT_AUTH_URL = 'https://api.tipsmuseum.com'

/** Backend poll interval while the browser leg is pending. */
const POLL_INTERVAL_MS = 2_000

/** Backend-side attempt lifetime; polling stops after the same window. */
const POLL_TIMEOUT_MS = 5 * 60_000

/**
 * Resolve the TripBuddy backend base URL.
 * @param env - Environment carrying the override; empty values fall back to production.
 * @returns the base URL without a trailing slash.
 */
export function tripbuddyAuthUrl(env: TripbuddyLoginEnvironment): string {
  const override = env.DSH_TRIPBUDDY_AUTH_URL?.trim()
  return (override !== undefined && override !== '' ? override : DEFAULT_AUTH_URL).replace(/\/+$/, '')
}

/** Credentials file the shell writes beside the app's other persisted state. */
const CREDENTIALS_FILENAME = 'tripbuddy-credentials.json'

/**
 * Resolve the persisted-credentials path.
 * @param userDataDir - Electron user-data directory of this application.
 * @returns the credentials file path.
 */
export function tripbuddyCredentialsPath(userDataDir: string): string {
  return join(userDataDir, CREDENTIALS_FILENAME)
}

/** Decoded `{ code, data }` backend response envelope. */
interface BackendEnvelope { readonly code: number; readonly data?: unknown }

/** Decode the standard backend response envelope or fail. */
async function decodeEnvelope(response: Response): Promise<BackendEnvelope> {
  const payload: unknown = await response.json().catch(() => undefined)
  if (!response.ok || typeof payload !== 'object' || payload === null
    || (payload as { code?: unknown }).code !== 0) {
    throw new Error(`tripbuddy login: backend rejected (${response.status})`)
  }
  return payload as BackendEnvelope
}

/** Shape the desktop session built from a completed backend answer. */
interface BackendSessionAnswer {
  accessToken: string
  refreshToken: string
  user: {
    id: number
    username: string
    displayName: string
    roles: readonly { code: string; name: string }[]
    menus: readonly string[]
    isAdmin: boolean
  }
}

/** Read a completed session answer from a poll response's data field. */
function sessionFromAnswer(data: Record<string, unknown>, registryToken: string | undefined): TripbuddyLoginSession {
  const user = data.user as BackendSessionAnswer['user']
  return {
    userId: user.id,
    username: user.username,
    displayName: user.displayName,
    roles: user.roles,
    menus: user.menus,
    isAdmin: user.isAdmin,
    accessToken: data.accessToken as string,
    refreshToken: data.refreshToken as string,
    registryToken,
  }
}

/** Collaborators the login state machine needs from the shell. */
export interface TripbuddyLoginDependencies {
  /** @returns the backend base URL fresh at every call. */
  readonly apiUrl: () => string
  /** @returns the persisted-credentials file path. */
  readonly credentialsPath: () => string
  /** Open the authorization page in the system browser. */
  readonly openExternal: (url: string) => Promise<void>
  /**
   * Persist one completed session; throws when the shell cannot store it.
   * @param session - the completed login to remember.
   */
  readonly commit: (session: TripbuddyLoginSession) => Promise<void>
}

/** Browser-authorization login state machine owned by the main process. */
export interface TripbuddyDesktopLogin {
  /** @returns the current renderer-safe view. */
  view(): TripbuddyAccountView
  /**
   * Subscribe to view changes.
   * @param listener - view recipient.
   * @returns subscription disposer.
   */
  onChange(listener: (view: TripbuddyAccountView) => void): () => void
  /**
   * Begin one browser-authorization attempt; a live attempt is returned unchanged.
   * @returns the view carrying the new or existing attempt.
   */
  start(): Promise<TripbuddyAccountView>
  /**
   * Cancel a pending attempt; settled and committed attempts cannot be cancelled.
   * @param id - the attempt the renderer asked to cancel.
   * @returns the view after cancellation.
   */
  cancel(id: string): Promise<TripbuddyAccountView>
  /** @returns the authorization URL of a pending attempt, when the backend has accepted it. */
  authorizeUrl(id: string): string | undefined
  /**
   * Silently restore the previous session from persisted credentials.
   * @returns the restored session, or undefined when no valid credentials survive.
   */
  restore(): Promise<TripbuddyLoginSession | undefined>
}

/**
 * Create the desktop login state machine.
 *
 * The desktop never holds a password: `start` opens the backend's authorization page
 * in the system browser, polls until that page completes the login, and hands the
 * session to `commit`. Network failures settle the attempt as `failed` so the
 * renderer can offer a retry.
 * @param deps - shell collaborators.
 * @returns the state machine driving the welcome window's account view.
 */
export function createTripbuddyDesktopLogin(deps: TripbuddyLoginDependencies): TripbuddyDesktopLogin {
  let attempt: InternalAttempt | null = null
  let status: TripbuddyAccountView['status'] = 'signed-out'
  let cancelled = false
  let counter = 0
  const listeners = new Set<(view: TripbuddyAccountView) => void>()
  const attemptView = (source: InternalAttempt): TripbuddySignInAttempt => source.authorizeUrl === undefined
    ? { id: source.id, phase: source.phase }
    : { id: source.id, phase: source.phase, authorizeUrl: source.authorizeUrl }
  const publish = (): TripbuddyAccountView => {
    const view: TripbuddyAccountView = { status, attempt: attempt === null ? null : attemptView(attempt) }
    for (const listener of listeners) listener(view)
    return view
  }
  const settle = (phase: 'expired' | 'failed'): void => {
    if (attempt === null) return
    attempt = { ...attempt, phase }
    cancelled = true
    publish()
  }
  const poll = async (id: string, requestId: string): Promise<void> => {
    const deadline = Date.now() + POLL_TIMEOUT_MS
    while (!cancelled && attempt?.id === id && attempt.phase === 'waiting-browser') {
      if (Date.now() > deadline) return settle('expired')
      await delay(POLL_INTERVAL_MS)
      if (cancelled || attempt?.id !== id || attempt.phase !== 'waiting-browser') return
      let response: Response
      try {
        response = await fetch(`${deps.apiUrl()}/api/auth/desktop/poll?requestId=${encodeURIComponent(requestId)}`, { signal: AbortSignal.timeout(5_000) })
      } catch {
        return settle('failed')
      }
      let envelope: BackendEnvelope
      try { envelope = await decodeEnvelope(response) } catch { return settle('failed') }
      const data = (envelope.data ?? {}) as Record<string, unknown>
      if (data.status === 'waiting') continue
      if (data.status === 'expired') return settle('expired')
      if (data.status !== 'completed') return settle('failed')
      if (attempt === null || attempt.id !== id) return
      attempt = { ...attempt, phase: 'committing' }
      publish()
      const session = sessionFromAnswer(data, typeof data.registryToken === 'string' ? data.registryToken : undefined)
      try {
        await deps.commit(session)
      } catch (error) {
        console.error('tripbuddy login: committing the session failed', error)
        return settle('failed')
      }
      if (attempt === null || attempt.id !== id) return
      attempt = { ...attempt, phase: 'succeeded' }
      status = 'credential-stored'
      cancelled = true
      publish()
      return
    }
  }
  return {
    view: () => ({ status, attempt: attempt === null ? null : attemptView(attempt) }),
    onChange: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    start: async () => {
      if (attempt !== null && (attempt.phase === 'initializing' || attempt.phase === 'waiting-browser' || attempt.phase === 'committing')) {
        return { status, attempt: attemptView(attempt) }
      }
      cancelled = false
      const id = `login-${Date.now().toString(36)}-${++counter}`
      attempt = { id, phase: 'initializing' }
      publish()
      let response: Response
      try {
        response = await fetch(`${deps.apiUrl()}/api/auth/desktop/start`, {
          method: 'POST', signal: AbortSignal.timeout(5_000), headers: { accept: 'application/json' },
        })
      } catch {
        settle('failed')
        return { status, attempt: { id: attempt.id, phase: attempt.phase } }
      }
      let envelope: BackendEnvelope
      try { envelope = await decodeEnvelope(response) } catch {
        settle('failed')
        return { status, attempt: { id: attempt.id, phase: attempt.phase } }
      }
      const requestId = (envelope.data as { requestId?: unknown } | undefined)?.requestId
      const secret = (envelope.data as { secret?: unknown } | undefined)?.secret
      if (typeof requestId !== 'string' || typeof secret !== 'string') {
        settle('failed')
        return { status, attempt: { id: attempt.id, phase: attempt.phase } }
      }
      if (attempt === null || attempt.id !== id) return { status, attempt: null }
      const authorizeUrl = `${deps.apiUrl()}/api/auth/desktop/authorize?requestId=${encodeURIComponent(requestId)}&secret=${encodeURIComponent(secret)}`
      attempt = { ...attempt, phase: 'waiting-browser', authorizeUrl }
      publish()
      await deps.openExternal(authorizeUrl).catch((error: unknown) => { console.error('tripbuddy login: opening the browser failed', error) })
      void poll(id, requestId).catch((error: unknown) => { console.error('tripbuddy login: polling failed', error) })
      return { status, attempt: { id: attempt.id, phase: attempt.phase, authorizeUrl } }
    },
    cancel: async (id) => {
      if (attempt?.id === id && (attempt.phase === 'initializing' || attempt.phase === 'waiting-browser')) {
        cancelled = true
        attempt = null
        publish()
      }
      return { status, attempt: null }
    },
    authorizeUrl: id => attempt?.id === id && attempt.phase === 'waiting-browser' ? attempt.authorizeUrl : undefined,
    restore: async () => {
      let stored: string
      try { stored = await readFile(deps.credentialsPath(), 'utf8') } catch { return undefined }
      let parsed: unknown
      try { parsed = JSON.parse(stored) } catch { return undefined }
      if (typeof parsed !== 'object' || parsed === null) return undefined
      const record = parsed as Record<string, unknown>
      if (typeof record.apiUrl !== 'string' || typeof record.refreshToken !== 'string' || record.refreshToken === '') return undefined
      let response: Response
      try {
        response = await fetch(`${record.apiUrl.replace(/\/+$/, '')}/api/auth/refresh`, {
          method: 'POST', signal: AbortSignal.timeout(10_000),
          headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: record.refreshToken }),
        })
      } catch { return undefined }
      let envelope: BackendEnvelope
      try { envelope = await decodeEnvelope(response) } catch { return undefined }
      const data = (envelope.data ?? {}) as Record<string, unknown>
      if (typeof data.accessToken !== 'string' || typeof data.refreshToken !== 'string') return undefined
      return sessionFromAnswer(data, undefined)
    },
  }
}

/**
 * Persist credentials enabling silent cold-start sign-in.
 * @param path - credentials file path.
 * @param credentials - the completed session to persist.
 */
export async function writeTripbuddyCredentials(path: string, credentials: TripbuddyStoredCredentials): Promise<void> {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(credentials, null, 2)}\n`, 'utf8')
}

/**
 * Remove persisted credentials; the next cold start requires the welcome login.
 * @param path - credentials file path.
 */
export async function clearTripbuddyCredentials(path: string): Promise<void> {
  await rm(path, { force: true }).catch(() => undefined)
}

/** @param ms - milliseconds to sleep. */
function delay(ms: number): Promise<void> { return new Promise((resolve) => { setTimeout(resolve, ms) }) }
