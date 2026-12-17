/** Market session minting and profile wiring for the TripBuddy desktop login. */

import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { appendManagedBlock, removeManagedBlocks } from './patch-blocks.ts'
import { clearTripbuddyRegistryToken, writeTripbuddyRegistryToken } from './tripbuddy-plugin-registry.ts'

/** Market session file the plugin-market Host reads; written into the profile directory. */
const MARKET_AUTH_FILENAME = 'registry-auth.json'

/** Profile user-patch filename owned by the Harness profile format. */
const PROFILE_PATCH_FILENAME = 'cordis.patch.yml'

/** Managed-block markers so the shell never interprets or rewrites managed patch content. */
const MARKET_BEGIN = '# dsh-tripbuddy:plugin-market begin (managed by the TripBuddy desktop shell; do not edit)'
const MARKET_END = '# dsh-tripbuddy:plugin-market end'

/** Route of the permission-filtered market index on the backend that issued the session. */
const MARKET_INDEX_ROUTE = '/api/v1/market/index'

/** One market session persisted for the plugin-market Host. */
export interface TripbuddyMarketSession {
  /** TripBuddy API base URL the session tokens belong to. */
  readonly apiUrl: string
  /** Private npm registry the account mints tokens for. */
  readonly registry: string
  /** Account name the tokens identify. */
  readonly username: string
  /** Role codes the backend reported for the account. */
  readonly roles: readonly string[]
  /** Admin-console menu codes the account's roles grant. */
  readonly menus: readonly string[]
  /** Whether any role the account holds carries the administrator switch. */
  readonly isAdmin: boolean
  /** Backend access token authenticating index reads. */
  readonly accessToken: string
  /** Backend refresh token renewing the access token. */
  readonly refreshToken: string
}

/**
 * The market index URL the desktop profile reads: the same backend that issued the session,
 * so the session's tokens authenticate index reads on it. Deployments that split the two
 * override through DSH_TRIPBUDDY_MARKET_INDEX.
 * @param env - Environment carrying the override; an empty value falls back to the derived URL.
 * @param apiUrl - TripBuddy API base URL the session tokens belong to.
 * @returns the permission-filtered market index URL.
 */
export function tripbuddyMarketIndexUrl(env: NodeJS.ProcessEnv, apiUrl: string): string {
  return env.DSH_TRIPBUDDY_MARKET_INDEX?.trim() !== '' && env.DSH_TRIPBUDDY_MARKET_INDEX !== undefined
    ? env.DSH_TRIPBUDDY_MARKET_INDEX
    : new URL(MARKET_INDEX_ROUTE, apiUrl).toString()
}

/**
 * Persist one verified account's market session and ensure the profile points the plugin-market at it.
 *
 * Writes the session file the plugin-market Host reads, keeps the registry token the
 * backend minted during the browser leg in the profile `.npmrc`, and appends the managed
 * patch row wiring the market index to the session file. A missing registry token leaves
 * plugin installs unauthenticated while index reads keep the backend tokens.
 * @param profileDir - Desktop profile directory holding the session and patch files.
 * @param env - Environment carrying the registry and index overrides.
 * @param session - Verified account session from the login.
 * @param registryToken - npm token the backend minted, or undefined when minting failed.
 * @returns whether the profile patch changed; the Host must boot again to apply it.
 */
export async function writeTripbuddyMarketSession(
  profileDir: string, env: NodeJS.ProcessEnv, session: TripbuddyMarketSession, registryToken: string | undefined,
): Promise<boolean> {
  if (registryToken === undefined) {
    console.warn('dsh desktop: registry token mint failed; plugin installs may stay unauthenticated')
  } else {
    writeTripbuddyRegistryToken(profileDir, env, registryToken)
  }
  try {
    writeFileSync(join(profileDir, MARKET_AUTH_FILENAME), `${JSON.stringify(session, null, 2)}\n`)
  } catch (_sessionWriteFailed) {
    // Index reads stay anonymous without the session file; the login itself already succeeded.
    console.warn('dsh desktop: market session file not written')
  }
  return syncTripbuddyMarketAuthPatch(profileDir, env, session)
}

/**
 * Remove the stored market session: the session file, the registry token, and the managed patch row.
 *
 * The Host keeps its loaded configuration until the next boot; the next login rewrites the
 * session and restarts the Host when the patch changes.
 * @param profileDir - Desktop profile directory holding the session and patch files.
 * @param env - Environment carrying the registry override.
 */
export function clearTripbuddyMarketAuth(profileDir: string, env: NodeJS.ProcessEnv): void {
  rmSync(join(profileDir, MARKET_AUTH_FILENAME), { force: true })
  clearTripbuddyRegistryToken(profileDir, env)
  const path = join(profileDir, PROFILE_PATCH_FILENAME)
  const content = existsSync(path) ? readFileSync(path, 'utf8') : ''
  const next = removeManagedBlocks(content, MARKET_BEGIN, MARKET_END)
  if (next !== content) writeFileSync(path, next)
}

/** The managed market row for the profile patch. */
function marketBlock(profileDir: string, env: NodeJS.ProcessEnv, session: TripbuddyMarketSession): string {
  return `${MARKET_BEGIN}\n`
    + '- id: plugin-market\n'
    + '  name: "@deepseek-ai/dsh-plugin-market"\n'
    + '  config:\n'
    + `    indexes:\n      - ${tripbuddyMarketIndexUrl(env, session.apiUrl)}\n`
    + `    marketAuthFile: ${JSON.stringify(join(profileDir, MARKET_AUTH_FILENAME))}\n`
    + `${MARKET_END}\n`
}

/**
 * Keep the managed market row in the profile patch.
 *
 * The row is appended after every existing entry so it keeps ownership of the
 * `plugin-market` entry's config over any earlier row for the same id; content outside
 * the managed markers is preserved byte-for-byte.
 * @param profileDir - Desktop profile directory holding the user patch layer.
 * @param env - Environment carrying the index override.
 * @param session - Session the index URL derives from.
 * @returns whether the patch content changed; the Host must boot again to apply it.
 */
function syncTripbuddyMarketAuthPatch(profileDir: string, env: NodeJS.ProcessEnv, session: TripbuddyMarketSession): boolean {
  const path = join(profileDir, PROFILE_PATCH_FILENAME)
  const content = existsSync(path) ? readFileSync(path, 'utf8') : ''
  const block = marketBlock(profileDir, env, session)
  const base = removeManagedBlocks(content, MARKET_BEGIN, MARKET_END)
  const next = appendManagedBlock(base, block)
  if (next === undefined) {
    console.warn('dsh desktop: profile patch is not a top-level entry list; market wiring not applied')
    return false
  }
  if (next === content) return false
  writeFileSync(path, next)
  return true
}
