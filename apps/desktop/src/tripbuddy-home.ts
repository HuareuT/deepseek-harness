/** TripBuddy product data isolation from any coexisting DeepSeek Harness installation. */

import { homedir } from 'node:os'
import { join } from 'node:path'

/** Directory name of the TripBuddy home under the OS home. */
export const TRIPBUDDY_HOME_DIR_NAME = '.tripbuddy'

/**
 * Resolve the default TripBuddy Harness home. TripBuddy is an independent
 * product: its sessions, workspaces, profiles, and plugins never mix with a
 * coexisting DeepSeek Harness installation, whose data lives under `~/.dsh`.
 * @returns the absolute TripBuddy home path.
 */
export function defaultTripbuddyHome(): string {
  return join(homedir(), TRIPBUDDY_HOME_DIR_NAME)
}

/**
 * Keep TripBuddy data out of a coexisting DeepSeek Harness installation.
 *
 * Sessions, workspaces, profiles, and plugins live under the Harness home, and
 * shared skills and instructions live under the agents root; both default to
 * product-private locations. A machine-published `DSH_HOME` or
 * `DSH_AGENTS_HOME` names the *other* product's data, so TripBuddy ignores it;
 * relocation uses the TripBuddy-owned `DSH_TRIPBUDDY_HOME`, which also nests
 * the agents root unless `DSH_TRIPBUDDY_AGENTS_HOME` names its own.
 * @param env - environment mapping mutated in place.
 */
export function applyTripbuddyIsolation(env: NodeJS.ProcessEnv): void {
  const home = env.DSH_TRIPBUDDY_HOME?.trim() !== '' && env.DSH_TRIPBUDDY_HOME !== undefined
    ? env.DSH_TRIPBUDDY_HOME
    : defaultTripbuddyHome()
  env.DSH_HOME = home
  env.DSH_AGENTS_HOME = env.DSH_TRIPBUDDY_AGENTS_HOME?.trim() !== '' && env.DSH_TRIPBUDDY_AGENTS_HOME !== undefined
    ? env.DSH_TRIPBUDDY_AGENTS_HOME
    : join(home, '.agents')
}
