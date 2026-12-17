/** Private plugin registry wiring for the TripBuddy desktop profile. */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Private npm registry serving TripBuddy plugins; deployments override through DSH_TRIPBUDDY_PLUGIN_REGISTRY. */
const DEFAULT_PLUGIN_REGISTRY = 'https://registry.tipsmuseum.com/'

/** Profile pnpm configuration filename, resolved by pnpm inside the profile directory. */
const PROFILE_NPMRC = '.npmrc'

/**
 * The registry the desktop profile asks for plugin packages.
 * @param env - Environment carrying the override; an empty value falls back to the default.
 * @returns an http(s) registry URL.
 */
export function tripbuddyPluginRegistry(env: NodeJS.ProcessEnv): string {
  return env.DSH_TRIPBUDDY_PLUGIN_REGISTRY?.trim() !== '' && env.DSH_TRIPBUDDY_PLUGIN_REGISTRY !== undefined
    ? env.DSH_TRIPBUDDY_PLUGIN_REGISTRY
    : DEFAULT_PLUGIN_REGISTRY
}

/**
 * Point the profile's pnpm at the TripBuddy plugin registry.
 *
 * The plugin manager resolves update checks of installed packages through pnpm's own
 * configuration in the profile directory; the registry an install used is recorded in
 * process memory only, so after a restart a check would ask a public registry where no
 * TripBuddy plugin is published. The profile `.npmrc` is the durable per-profile override.
 * Only the `registry` line is managed; every other line is preserved verbatim apart from
 * normalized line endings.
 * @param projectDir - Desktop profile directory holding the pnpm configuration.
 * @param env - Environment carrying the registry override.
 * @returns whether the file changed.
 */
export function syncTripbuddyPluginRegistry(projectDir: string, env: NodeJS.ProcessEnv): boolean {
  const path = join(projectDir, PROFILE_NPMRC)
  const line = `registry=${tripbuddyPluginRegistry(env)}`
  const existing = existsSync(path) ? readFileSync(path, 'utf8').replaceAll('\r\n', '\n') : ''
  const kept = existing.split('\n').filter(row => row.trim() !== '' && !row.trim().startsWith('registry='))
  const next = kept.length === 0 ? `${line}\n` : `${line}\n${kept.join('\n')}\n`
  if (existing === next) return false
  writeFileSync(path, next)
  return true
}

/**
 * Write the registry's authentication token into the profile `.npmrc`, replacing any earlier token for it.
 *
 * The npm registry serves TripBuddy plugins to authenticated accounts, so plugin installs and
 * update checks need the token minted at login alongside the registry line
 * {@link syncTripbuddyPluginRegistry} keeps. Only the token line of the configured registry is
 * managed; every other line is preserved verbatim.
 * @param projectDir - Desktop profile directory holding the pnpm configuration.
 * @param env - Environment carrying the registry override.
 * @param token - npm authentication token the registry login issued.
 * @returns whether the file changed.
 */
export function writeTripbuddyRegistryToken(projectDir: string, env: NodeJS.ProcessEnv, token: string): boolean {
  const prefix = registryTokenPrefix(env)
  if (prefix === undefined) return false
  return writeRegistryTokenRow(projectDir, prefix, `${prefix}${token}`)
}

/**
 * Remove the registry's authentication token from the profile `.npmrc`.
 * @param projectDir - Desktop profile directory holding the pnpm configuration.
 * @param env - Environment carrying the registry override.
 * @returns whether the file changed.
 */
export function clearTripbuddyRegistryToken(projectDir: string, env: NodeJS.ProcessEnv): boolean {
  const prefix = registryTokenPrefix(env)
  if (prefix === undefined) return false
  return writeRegistryTokenRow(projectDir, prefix, undefined)
}

/** The `.npmrc` token-line prefix of the configured registry, undefined when it is not an http(s) URL. */
function registryTokenPrefix(env: NodeJS.ProcessEnv): string | undefined {
  const registry = tripbuddyPluginRegistry(env)
  if (!URL.canParse(registry)) return undefined
  return `//${new URL(registry).host}/:_authToken=`
}

/** Rewrite the `.npmrc` holding one managed token line; a undefined row removes the line. */
function writeRegistryTokenRow(projectDir: string, prefix: string, row: string | undefined): boolean {
  const path = join(projectDir, PROFILE_NPMRC)
  const existing = existsSync(path) ? readFileSync(path, 'utf8').replaceAll('\r\n', '\n') : ''
  const kept = existing.split('\n').filter(line => line.trim() !== '' && !line.startsWith(prefix))
  const next = row === undefined
    ? (kept.length === 0 ? '' : `${kept.join('\n')}\n`)
    : (kept.length === 0 ? `${row}\n` : `${kept.join('\n')}\n${row}\n`)
  if (existing === next) return false
  writeFileSync(path, next)
  return true
}
