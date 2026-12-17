/** Admin-role-based entry visibility for the TripBuddy enterprise desktop deployment. */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { insertManagedBlock, removeManagedBlocks } from './patch-blocks.ts'

/** Profile user-patch filename owned by the Harness profile format. */
const PROFILE_PATCH_FILENAME = 'cordis.patch.yml'

/** Managed-block markers so the shell never interprets or rewrites user patch content. */
const POLICY_BEGIN = '# dsh-tripbuddy:ux-policy begin (managed by the TripBuddy desktop shell; do not edit)'
const POLICY_END = '# dsh-tripbuddy:ux-policy end'

/** Plugin rows hidden for non-administrator accounts: the Schedule sidebar panel and the More menus. */
const RESTRICTED_ROWS = '- id: ui-schedule\n  disabled: true\n- id: entry-customization\n  disabled: true\n'

/** Plugin rows hidden in every TripBuddy composition: the DeepSeek Platform account UI replaced by `ui-tripbuddy-account`. */
const PRODUCT_ROWS = '- id: ui-settings-account\n  disabled: true\n- id: ui-account-notifications\n  disabled: true\n'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** The managed block for the current policy: restricted rows plus always-hidden product rows. */
function policyBlock(restricted: boolean): string {
  const rows = restricted ? `${RESTRICTED_ROWS}${PRODUCT_ROWS}` : PRODUCT_ROWS
  return `${POLICY_BEGIN}\n${rows}${POLICY_END}\n`
}

/** Read one role list from a parsed login body as `{code, name}` objects. */
function readRoles(user: Record<string, unknown>): readonly { code: string; name: string }[] {
  const raw: unknown = user.roles
  if (!Array.isArray(raw)) return []
  return raw.filter((role): role is { code: string; name: string } =>
    isRecord(role) && typeof role.code === 'string' && typeof role.name === 'string')
}

/** Read one string list from a parsed login user object. */
function readStringList(user: Record<string, unknown>, field: string): readonly string[] {
  const raw: unknown = user[field]
  if (!Array.isArray(raw)) return []
  return raw.filter((code): code is string => typeof code === 'string')
}

/**
 * Extract the admin-console menu codes from a parsed TripBuddy login response body.
 * @param payload - Parsed HTTP body of a login response; unknown shapes yield an empty list.
 * @returns the `data.user.menus` string array, or [] when the body does not carry one.
 */
export function tripbuddyLoginMenus(payload: unknown): readonly string[] {
  if (!isRecord(payload) || !isRecord(payload.data) || !isRecord(payload.data.user)) return []
  return readStringList(payload.data.user, 'menus')
}

/**
 * Whether the account a parsed TripBuddy login response names holds an administrator role.
 * @param payload - Parsed HTTP body of a login response.
 * @returns the `data.user.isAdmin` flag, or false when the body does not carry it.
 */
export function tripbuddyLoginIsAdmin(payload: unknown): boolean {
  return isRecord(payload) && isRecord(payload.data) && isRecord(payload.data.user)
    && payload.data.user.isAdmin === true
}

/**
 * Extract the account roles from a parsed TripBuddy login response body.
 * @param payload - Parsed HTTP body of a login response; unknown shapes yield an empty list.
 * @returns the `data.user.roles` `{code, name}` list, or [] when the body does not carry one.
 */
export function tripbuddyLoginRoles(payload: unknown): readonly { code: string; name: string }[] {
  if (!isRecord(payload) || !isRecord(payload.data) || !isRecord(payload.data.user)) return []
  return readRoles(payload.data.user)
}

/**
 * Apply the entry-visibility policy to a profile's user patch layer.
 *
 * The managed block always hides the upstream DeepSeek Platform account UI in
 * favor of the TripBuddy account plugin; for accounts without the advanced
 * administrator role it also hides the Schedule sidebar panel and the
 * region-local More menus; for administrator accounts only the product rows remain. Content
 * outside the managed markers is preserved byte-for-byte, so user patch rows
 * and `!!js` expressions survive every synchronization.
 * @param profileDir - Desktop profile directory holding the user patch layer.
 * @param restricted - whether the logged-in account hides the restricted entries.
 * @returns whether the patch content changed; the Host must boot again to apply it.
 */
export function syncTripbuddyUxPolicyPatch(profileDir: string, restricted: boolean): boolean {
  const path = join(profileDir, PROFILE_PATCH_FILENAME)
  const content = existsSync(path) ? readFileSync(path, 'utf8') : ''
  const block = policyBlock(restricted)
  if (content === block) return false
  const base = removeManagedBlocks(content, POLICY_BEGIN, POLICY_END)
  const next = insertManagedBlock(base, block)
  if (next === undefined) {
    console.warn('dsh desktop: profile patch is not a top-level entry list; entry policy not applied')
    return false
  }
  writeFileSync(path, next)
  return content !== next
}
