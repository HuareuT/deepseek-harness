/** TripBuddy entry-visibility policy: managed patch blocks and login role extraction. */
import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isTripbuddyAdminRole, syncTripbuddyUxPolicyPatch, tripbuddyLoginRole } from '../src/tripbuddy-ux-policy.ts'

const POLICY_BEGIN = '# dsh-tripbuddy:ux-policy begin (managed by the TripBuddy desktop shell; do not edit)'
const POLICY_END = '# dsh-tripbuddy:ux-policy end'

/** A fresh profile directory with the given patch file content. */
function profile(content?: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-tripbuddy-ux-policy-'))
  if (content !== undefined) writeFileSync(join(dir, 'cordis.patch.yml'), content)
  return dir
}

const patch = (dir: string): string => readFileSync(join(dir, 'cordis.patch.yml'), 'utf8')

/** The pristine initProfile template: comments plus an empty entry list. */
const TEMPLATE = '# Your patch layer for this dsh profile, applied after every bundle layer:\n# a top-level YAML array of loader patch entries (id-targeted config\n# overrides, disables, and insert lists; `!!js` expressions allowed).\n[]\n'

describe('tripbuddyLoginRole', () => {
  it('reads the role from a login response body', () => {
    expect(tripbuddyLoginRole({ code: 0, data: { user: { id: 1, role: 'admin' } } })).toBe('admin')
    expect(tripbuddyLoginRole({ code: 0, data: { user: { role: 'user' } } })).toBe('user')
  })

  it('yields undefined for bodies without a usable role', () => {
    expect(tripbuddyLoginRole(null)).toBeUndefined()
    expect(tripbuddyLoginRole('ok')).toBeUndefined()
    expect(tripbuddyLoginRole({ code: 0 })).toBeUndefined()
    expect(tripbuddyLoginRole({ code: 0, data: null })).toBeUndefined()
    expect(tripbuddyLoginRole({ code: 0, data: { user: null } })).toBeUndefined()
    expect(tripbuddyLoginRole({ code: 0, data: { user: {} } })).toBeUndefined()
    expect(tripbuddyLoginRole({ code: 0, data: { user: { role: 7 } } })).toBeUndefined()
    expect(tripbuddyLoginRole({ code: 0, data: { user: { role: '' } } })).toBeUndefined()
  })
})

describe('isTripbuddyAdminRole', () => {
  it('grants entry visibility only to the administrator role', () => {
    expect(isTripbuddyAdminRole('admin')).toBe(true)
    expect(isTripbuddyAdminRole('user')).toBe(false)
    expect(isTripbuddyAdminRole('superadmin')).toBe(false)
  })
})

describe('syncTripbuddyUxPolicyPatch', () => {
  it('replaces the template empty list with the managed block', () => {
    const dir = profile(TEMPLATE)
    expect(syncTripbuddyUxPolicyPatch(dir, true)).toBe(true)
    const content = patch(dir)
    expect(content).toContain(POLICY_BEGIN)
    expect(content).not.toContain('[]')
    expect(content).toContain('- id: ui-schedule\n  disabled: true')
    expect(content.endsWith('\n')).toBe(true)
    // The surrounding comments survive byte-for-byte.
    expect(content).toContain('# Your patch layer for this dsh profile, applied after every bundle layer:')
  })

  it('is idempotent while the block is present', () => {
    const dir = profile(TEMPLATE)
    expect(syncTripbuddyUxPolicyPatch(dir, true)).toBe(true)
    const applied = patch(dir)
    expect(syncTripbuddyUxPolicyPatch(dir, true)).toBe(false)
    expect(patch(dir)).toBe(applied)
  })

  it('appends after existing top-level entries without touching them', () => {
    const userRows = '- id: ui-sidebar-browser\n  disabled: true\n'
    const dir = profile(userRows)
    expect(syncTripbuddyUxPolicyPatch(dir, true)).toBe(true)
    const content = patch(dir)
    expect(content).toContain(userRows)
    expect(content.indexOf('- id: ui-sidebar-browser')).toBeLessThan(content.indexOf(POLICY_BEGIN))
  })

  it('appends after comment-only content', () => {
    const dir = profile('# only comments\n')
    expect(syncTripbuddyUxPolicyPatch(dir, true)).toBe(true)
    expect(patch(dir)).toBe(`# only comments\n${POLICY_BEGIN}\n- id: ui-schedule\n  disabled: true\n- id: entry-customization\n  disabled: true\n${POLICY_END}\n`)
  })

  it('creates the patch file for a profile directory without one', () => {
    const dir = profile()
    expect(syncTripbuddyUxPolicyPatch(dir, true)).toBe(true)
    expect(patch(dir)).toBe(`${POLICY_BEGIN}\n- id: ui-schedule\n  disabled: true\n- id: entry-customization\n  disabled: true\n${POLICY_END}\n`)
  })

  it('leaves a non-list top level untouched and warns instead of writing broken YAML', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const mapping = 'plugins:\n  - something\n'
      const dir = profile(mapping)
      expect(syncTripbuddyUxPolicyPatch(dir, true)).toBe(false)
      expect(patch(dir)).toBe(mapping)
      expect(warn).toHaveBeenCalledOnce()
    } finally {
      warn.mockRestore()
    }
  })

  it('tolerates CRLF templates', () => {
    const dir = profile(TEMPLATE.replaceAll('\n', '\r\n'))
    expect(syncTripbuddyUxPolicyPatch(dir, true)).toBe(true)
    const content = patch(dir)
    expect(content).toContain(POLICY_BEGIN)
    expect(content).toContain('- id: ui-schedule')
  })

  it('removes the managed block for administrators and keeps user rows', () => {
    const dir = profile(TEMPLATE)
    syncTripbuddyUxPolicyPatch(dir, true)
    writeFileSync(join(dir, 'cordis.patch.yml'), `${patch(dir)}- id: ui-sidebar-browser\n  disabled: true\n`)
    expect(syncTripbuddyUxPolicyPatch(dir, false)).toBe(true)
    const content = patch(dir)
    expect(content).not.toContain(POLICY_BEGIN)
    expect(content).not.toContain('ui-schedule')
    expect(content).not.toContain('entry-customization')
    expect(content).toContain('- id: ui-sidebar-browser\n  disabled: true')
  })

  it('removal is idempotent when no block exists', () => {
    const dir = profile(TEMPLATE)
    expect(syncTripbuddyUxPolicyPatch(dir, false)).toBe(false)
    expect(patch(dir)).toBe(TEMPLATE)
  })
})
