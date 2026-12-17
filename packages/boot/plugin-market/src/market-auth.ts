/** Market index authentication through a session file the desktop login writes. */

import { readFile, writeFile } from 'node:fs/promises'

/** One stored market session: the account, its roles and admin menus, its tokens, and the endpoints they belong to. */
export interface MarketAuth {
  readonly apiUrl: string
  readonly registry: string
  readonly username: string
  readonly roles: readonly string[]
  /** Admin-console menu codes the account's roles grant. */
  readonly menus: readonly string[]
  /** Whether any role the account holds carries the administrator switch. */
  readonly isAdmin: boolean
  readonly accessToken: string
  readonly refreshToken: string
}

/** The fields every {@link MarketAuth} carries as non-empty strings. */
const MARKET_AUTH_FIELDS = ['apiUrl', 'registry', 'username', 'accessToken', 'refreshToken'] as const

/** The list fields a {@link MarketAuth} carries as string arrays. */
const MARKET_AUTH_LIST_FIELDS = ['roles', 'menus'] as const

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string')
}

function isMarketAuth(value: unknown): value is MarketAuth {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return MARKET_AUTH_FIELDS.every(field => typeof record[field] === 'string' && record[field] !== '')
    && MARKET_AUTH_LIST_FIELDS.every(field => record[field] === undefined || isStringArray(record[field]))
    && (record.isAdmin === undefined || typeof record.isAdmin === 'boolean')
}

/**
 * The authorization header a stored session adds to an index request.
 * @param auth - the session to authenticate with, if any.
 * @returns headers to spread into the index fetch, empty when anonymous.
 */
export function authorizationOf(auth: MarketAuth | undefined): Record<string, string> {
  return auth === undefined ? {} : { authorization: `Bearer ${auth.accessToken}` }
}

/** Normalize a validated session document: absent list fields become empty lists. */
function normalizeAuth(auth: MarketAuth): MarketAuth {
  return { ...auth, roles: auth.roles ?? [], menus: auth.menus ?? [], isAdmin: auth.isAdmin === true }
}

/**
 * Read the stored market session and select it for one index URL when the URL belongs to the session's API.
 * A file that is absent, unreadable, or malformed leaves the fetch anonymous.
 * @param path - the session file the desktop login wrote.
 * @param url - the index URL about to be fetched.
 * @returns the session, or undefined when it does not apply to the URL.
 */
export async function readMarketAuth(path: string, url: string): Promise<MarketAuth | undefined> {
  let auth: unknown
  try {
    auth = JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return undefined
  }
  if (!isMarketAuth(auth) || !URL.canParse(url) || !URL.canParse(auth.apiUrl)) return undefined
  return new URL(url).origin === new URL(auth.apiUrl).origin ? normalizeAuth(auth) : undefined
}

/**
 * Exchange the stored refresh token for a fresh pair and rewrite the session file.
 *
 * The response's `data.user.roles` and `data.user.menus` replace the
 * stored lists when they are string arrays; fields the response omits keep
 * their stored values.
 * @param path - the session file, rewritten with the new tokens and identity fields.
 * @param auth - the session the refresh token comes from.
 * @param signal - deadline of the refresh request.
 * @returns the refreshed session, or undefined when the API rejected the refresh.
 */
export async function refreshMarketAuth(path: string, auth: MarketAuth, signal: AbortSignal): Promise<MarketAuth | undefined> {
  let response: Response
  try {
    response = await fetch(new URL('/api/auth/refresh', auth.apiUrl), {
      method: 'POST', signal, redirect: 'error',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify({ refreshToken: auth.refreshToken }),
    })
  } catch {
    return undefined
  }
  if (!response.ok) {
    await response.body?.cancel()
    return undefined
  }
  const payload = await response.json().catch(() => null) as { code?: unknown; data?: unknown } | null
  if (payload?.code !== 0 || typeof payload.data !== 'object' || payload.data === null) return undefined
  const data = payload.data as Record<string, unknown>
  const user = typeof data.user === 'object' && data.user !== null ? data.user as Record<string, unknown> : undefined
  const next: MarketAuth = {
    apiUrl: auth.apiUrl, registry: auth.registry, username: auth.username,
    roles: isStringArray(user?.roles) ? user.roles : auth.roles,
    menus: isStringArray(user?.menus) ? user.menus : auth.menus,
    isAdmin: user !== undefined && 'isAdmin' in user ? user.isAdmin === true : auth.isAdmin,
    accessToken: typeof data.accessToken === 'string' ? data.accessToken : auth.accessToken,
    refreshToken: typeof data.refreshToken === 'string' ? data.refreshToken : auth.refreshToken,
  }
  if (next.accessToken === auth.accessToken && next.refreshToken === auth.refreshToken) return undefined
  try {
    await writeFile(path, `${JSON.stringify(next, null, 2)}\n`, 'utf8')
  } catch {
    return next
  }
  return next
}
