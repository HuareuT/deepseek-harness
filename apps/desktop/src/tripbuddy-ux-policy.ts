/** Login-role-based entry visibility for the TripBuddy enterprise desktop deployment. */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** Profile user-patch filename owned by the Harness profile format. */
const PROFILE_PATCH_FILENAME = 'cordis.patch.yml'

/** Managed-block markers so the shell never interprets or rewrites user patch content. */
const POLICY_BEGIN = '# dsh-tripbuddy:ux-policy begin (managed by the TripBuddy desktop shell; do not edit)'
const POLICY_END = '# dsh-tripbuddy:ux-policy end'

/** Plugin row hidden for non-administrator accounts: the Schedule task-management sidebar panel. */
const RESTRICTED_ROWS = '- id: ui-schedule\n  disabled: true\n- id: entry-customization\n  disabled: true\n'

/** The managed block as it appears in the profile patch, including its markers. */
const POLICY_BLOCK = `${POLICY_BEGIN}\n${RESTRICTED_ROWS}${POLICY_END}\n`

/** Marker and row lines used for line-level splicing. */
const POLICY_BLOCK_LINES = POLICY_BLOCK.slice(0, -1).split('\n')

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Whether one TripBuddy account role carries unrestricted entry visibility.
 * Unknown roles are not administrator roles.
 * @param role - Account role code from the TripBuddy backend.
 * @returns true only for the administrator role.
 */
export function isTripbuddyAdminRole(role: string): boolean {
  return role === 'admin'
}

/**
 * Extract the account role from a parsed TripBuddy login response body.
 * @param payload - Parsed HTTP body of a login response; unknown shapes yield undefined.
 * @returns the `data.user.role` string, or undefined when the body does not carry one.
 */
export function tripbuddyLoginRole(payload: unknown): string | undefined {
  if (!isRecord(payload) || !isRecord(payload.data) || !isRecord(payload.data.user)) return undefined
  const { role } = payload.data.user
  return typeof role === 'string' && role !== '' ? role : undefined
}

/**
 * Remove every managed block from profile patch content, preserving all other lines byte-for-byte.
 * @param content - Profile patch text.
 * @returns the content without any managed block.
 */
function removePolicyBlocks(content: string): string {
  const kept: string[] = []
  let inside = false
  for (const line of content.split('\n')) {
    const text = line.trim()
    if (text === POLICY_BEGIN) {
      inside = true
      continue
    }
    if (inside) {
      if (text === POLICY_END) inside = false
      continue
    }
    kept.push(line)
  }
  return kept.join('\n')
}

/**
 * Insert the managed block into profile patch content without parsing YAML.
 *
 * Insertion is safe when the top level is, or would become, a YAML entry list: the
 * template's `[]` line is replaced in place, an existing top-level sequence gains the
 * block as a trailing entry, and comment-only or empty content gains it at the end.
 * Any other top-level shape (a mapping, a scalar) returns undefined so the caller
 * leaves the user's file untouched instead of writing YAML the Host cannot load.
 * @param content - Profile patch text without a managed block.
 * @returns the new patch text, or undefined when insertion cannot stay loadable.
 */
function insertPolicyBlock(content: string): string | undefined {
  const lines = content === '' ? [] : content.split('\n')
  // A trailing newline produces one empty final element; re-attach it on write.
  const trailingNewline = lines.length > 0 && lines[lines.length - 1] === ''
  const body = trailingNewline ? lines.slice(0, -1) : [...lines]
  const firstContent = body.findIndex((line) => {
    const text = line.trim()
    return text !== '' && !text.startsWith('#')
  })
  const first = firstContent === -1 ? undefined : body[firstContent]
  if (first === undefined) return [...body, ...POLICY_BLOCK_LINES].join('\n') + '\n'
  if (first.trim() === '[]') {
    return [...body.slice(0, firstContent), ...POLICY_BLOCK_LINES, ...body.slice(firstContent + 1)].join('\n') + '\n'
  }
  if (first.trimStart().startsWith('-')) {
    return [...body, ...POLICY_BLOCK_LINES].join('\n') + '\n'
  }
  console.warn('dsh desktop: profile patch is not a top-level entry list; entry policy not applied')
  return undefined
}

/**
 * Apply the entry-visibility policy to a profile's user patch layer.
 *
 * For restricted accounts the managed block hides the Schedule sidebar panel and the
 * region-local More menus; for administrator accounts any managed block is removed.
 * Content outside the managed markers is preserved byte-for-byte, so user patch rows
 * and `!!js` expressions survive every synchronization.
 * @param profileDir - Desktop profile directory holding the user patch layer.
 * @param restricted - whether the logged-in account hides the restricted entries.
 * @returns whether the patch content changed; the Host must boot again to apply it.
 */
export function syncTripbuddyUxPolicyPatch(profileDir: string, restricted: boolean): boolean {
  const path = join(profileDir, PROFILE_PATCH_FILENAME)
  const content = existsSync(path) ? readFileSync(path, 'utf8') : ''
  if (restricted) {
    if (content.includes(POLICY_BEGIN)) return false
    const next = insertPolicyBlock(content)
    if (next === undefined) return false
    writeFileSync(path, next)
    return true
  }
  if (!content.includes(POLICY_BEGIN)) return false
  writeFileSync(path, removePolicyBlocks(content))
  return true
}
