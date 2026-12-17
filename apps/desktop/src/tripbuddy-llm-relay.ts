/** Relay model wiring for the TripBuddy desktop login: credential, provider row, and their removal. */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { appendManagedBlock, removeManagedBlocks } from './patch-blocks.ts'
import { defaultTripbuddyHome } from './tripbuddy-home.ts'

/** Profile user-patch filename owned by the Harness profile format. */
const PROFILE_PATCH_FILENAME = 'cordis.patch.yml'

/** Managed-block markers so the shell never interprets or rewrites managed patch content. */
const RELAY_BEGIN = '# dsh-tripbuddy:llm-relay begin (managed by the TripBuddy desktop shell; do not edit)'
const RELAY_END = '# dsh-tripbuddy:llm-relay end'

/** Credentials-document filename inside the harness home, as `dsh-credentials-local` reads it. */
const CREDENTIALS_FILENAME = '.credentials.yaml'

/** Credential reference the provider row names; the document stores the relay key under it. */
export const TRIPBUDDY_RELAY_CREDENTIAL_REF = 'TRIPBUDDY_RELAY_API_KEY'

/** Route key the provider row registers and model requests select. */
const RELAY_PROVIDER_KEY = 'tripbuddy-relay'

/** One model the relay serves, with the capability hints the row declares. */
export interface TripbuddyRelayModel {
  readonly id: string
  readonly contextWindow: number
  readonly maxTokens: number
}

/** The backend's relay grant: where to dial, the key to present, and the models offered. */
export interface TripbuddyRelayGrant {
  readonly baseUrl: string
  readonly token: string
  readonly models: readonly TripbuddyRelayModel[]
}

/** Resolve the harness home the credentials document lives under, as `applyTripbuddyIsolation` fixes it. */
function tripbuddyHome(env: NodeJS.ProcessEnv): string {
  if (env.DSH_TRIPBUDDY_HOME?.trim() !== '' && env.DSH_TRIPBUDDY_HOME !== undefined) return env.DSH_TRIPBUDDY_HOME
  if (env.DSH_HOME?.trim() !== '' && env.DSH_HOME !== undefined) return env.DSH_HOME
  return defaultTripbuddyHome()
}

/**
 * Fetch the relay grant the backend holds for one signed-in account.
 * @param apiUrl - TripBuddy API base URL whose tokens authorize the call.
 * @param accessToken - the account's current access token.
 * @returns the grant, or undefined when the backend is unreachable or refused; the login itself already succeeded.
 */
export async function fetchTripbuddyRelayGrant(apiUrl: string, accessToken: string): Promise<TripbuddyRelayGrant | undefined> {
  try {
    const response = await fetch(new URL('/api/v1/relay/key', apiUrl), {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) return undefined
    const payload = await response.json() as { code?: unknown; data?: unknown }
    if (payload.code !== 0 || typeof payload.data !== 'object' || payload.data === null) return undefined
    const data = payload.data as { baseUrl?: unknown; token?: unknown; models?: unknown }
    if (typeof data.baseUrl !== 'string' || data.baseUrl === '' || typeof data.token !== 'string' || data.token === '') return undefined
    if (!Array.isArray(data.models) || data.models.length === 0) return undefined
    const models: TripbuddyRelayModel[] = []
    for (const entry of data.models) {
      if (typeof entry !== 'object' || entry === null) continue
      const model = entry as { id?: unknown; contextWindow?: unknown; maxTokens?: unknown }
      if (typeof model.id !== 'string' || model.id === '') continue
      models.push({
        id: model.id,
        contextWindow: typeof model.contextWindow === 'number' && model.contextWindow > 0 ? model.contextWindow : 131072,
        maxTokens: typeof model.maxTokens === 'number' && model.maxTokens > 0 ? model.maxTokens : 32768,
      })
    }
    if (models.length === 0) return undefined
    return { baseUrl: data.baseUrl, token: data.token, models }
  } catch {
    return undefined
  }
}

/**
 * Store the relay key in the harness credentials document under the row's reference.
 *
 * The document is the version-1 `refs` map `dsh-credentials-local` reads, and that
 * provider hot-publishes external edits, so a later rotation rewrites the same
 * line and the running Host picks it up without a restart. The edit is line-based:
 * the reference exists as one indented line under `refs:` and is replaced in place
 * or inserted directly below the section header; a document without a `refs:`
 * section is left untouched rather than rewritten around contents this editor
 * cannot locate.
 * @param dshHome - TripBuddy harness home holding the credentials document.
 * @param token - relay key the backend minted.
 */
export function writeTripbuddyRelayCredential(dshHome: string, token: string): void {
  const path = join(dshHome, CREDENTIALS_FILENAME)
  const line = `  ${TRIPBUDDY_RELAY_CREDENTIAL_REF}: ${JSON.stringify(token)}`
  if (!existsSync(path)) {
    writeFileSync(path, `version: 1\nrefs:\n${line}\n`)
    return
  }
  const content = readFileSync(path, 'utf8')
  const lines = content.split('\n')
  const refsIndex = lines.findIndex(refs => refs === 'refs:')
  if (refsIndex === -1) {
    console.warn('dsh desktop: credentials document has no refs section; relay key not stored')
    return
  }
  const existing = lines.findIndex(stored => stored === line)
  if (existing !== -1) return
  let replaceIndex = -1
  for (let index = refsIndex + 1; index < lines.length; index += 1) {
    const text: string | undefined = lines[index]
    if (text === undefined || text === '') continue
    if (!text.startsWith('  ')) break
    if (text.startsWith(`  ${TRIPBUDDY_RELAY_CREDENTIAL_REF}:`)) {
      replaceIndex = index
      break
    }
  }
  if (replaceIndex !== -1) lines[replaceIndex] = line
  else lines.splice(refsIndex + 1, 0, line)
  writeFileSync(path, lines.join('\n'))
}

/**
 * Remove the relay key from the harness credentials document, leaving every other entry byte-for-byte.
 * @param dshHome - TripBuddy harness home holding the credentials document.
 */
export function clearTripbuddyRelayCredential(dshHome: string): void {
  const path = join(dshHome, CREDENTIALS_FILENAME)
  if (!existsSync(path)) return
  const lines = readFileSync(path, 'utf8').split('\n')
  const next = lines.filter(stored => !stored.startsWith(`  ${TRIPBUDDY_RELAY_CREDENTIAL_REF}:`))
  if (next.length === lines.length) return
  writeFileSync(path, next.join('\n'))
}

/** The managed provider row for the profile patch, as one insert entry. */
function relayBlock(grant: TripbuddyRelayGrant): string {
  const models = grant.models
    .map(model => `          - id: ${JSON.stringify(model.id)}\n            contextWindow: ${model.contextWindow}\n            maxTokens: ${model.maxTokens}\n`)
    .join('')
  return `${RELAY_BEGIN}\n`
    + '- insert:\n'
    + '    - id: llm-pi-ai-tripbuddy-relay\n'
    + '      name: "@deepseek-ai/dsh-llm-pi-ai/provider"\n'
    + '      config:\n'
    + `        provider: ${RELAY_PROVIDER_KEY}\n`
    + '        displayName: TripBuddy\n'
    + `        apiKeyEnv: ${TRIPBUDDY_RELAY_CREDENTIAL_REF}\n`
    + '        api: openai-completions\n'
    + `        baseURL: ${JSON.stringify(grant.baseUrl)}\n`
    + '        compat:\n'
    + '          thinkingFormat: deepseek\n'
    + `        models:\n${models}`
    + `${RELAY_END}\n`
}

/**
 * Keep the managed provider row in the profile patch.
 *
 * The row is appended after every existing entry so it owns the
 * `llm-pi-ai-tripbuddy-relay` entry's config over any earlier row for the same id;
 * content outside the managed markers is preserved byte-for-byte.
 * @param profileDir - Desktop profile directory holding the user patch layer.
 * @param grant - Relay grant the row dials.
 * @returns whether the patch content changed; the Host must boot again to apply it.
 */
export function syncTripbuddyRelayPatch(profileDir: string, grant: TripbuddyRelayGrant): boolean {
  const path = join(profileDir, PROFILE_PATCH_FILENAME)
  const content = existsSync(path) ? readFileSync(path, 'utf8') : ''
  const base = removeManagedBlocks(content, RELAY_BEGIN, RELAY_END)
  const next = appendManagedBlock(base, relayBlock(grant))
  if (next === undefined) {
    console.warn('dsh desktop: profile patch is not a top-level entry list; relay model routes not applied')
    return false
  }
  if (next === content) return false
  writeFileSync(path, next)
  return true
}

/** Remove the managed provider row from the profile patch. */
export function clearTripbuddyRelayPatch(profileDir: string): void {
  const path = join(profileDir, PROFILE_PATCH_FILENAME)
  if (!existsSync(path)) return
  const content = readFileSync(path, 'utf8')
  const next = removeManagedBlocks(content, RELAY_BEGIN, RELAY_END)
  if (next !== content) writeFileSync(path, next)
}

/**
 * Apply one login's relay grant: store the credential and keep the provider row.
 * @param profileDir - Desktop profile directory holding the user patch layer.
 * @param env - Environment naming the harness home.
 * @param apiUrl - TripBuddy API base URL whose tokens authorize the grant read.
 * @param accessToken - the account's current access token.
 * @returns whether the profile patch changed; the Host must boot again to apply it.
 */
export async function applyTripbuddyRelaySession(
  profileDir: string, env: NodeJS.ProcessEnv, apiUrl: string, accessToken: string,
): Promise<boolean> {
  const grant = await fetchTripbuddyRelayGrant(apiUrl, accessToken)
  if (grant === undefined) {
    console.warn('dsh desktop: relay model grant unavailable; model routes not applied')
    return false
  }
  writeTripbuddyRelayCredential(tripbuddyHome(env), grant.token)
  return syncTripbuddyRelayPatch(profileDir, grant)
}

/**
 * Remove the stored relay session: the credential line and the managed provider row.
 * @param profileDir - Desktop profile directory holding the user patch layer.
 * @param env - Environment naming the harness home.
 */
export function clearTripbuddyRelay(profileDir: string, env: NodeJS.ProcessEnv): void {
  clearTripbuddyRelayCredential(tripbuddyHome(env))
  clearTripbuddyRelayPatch(profileDir)
}
