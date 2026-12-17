/** TripBuddy entry-visibility policy: managed patch blocks and login identity extraction. */
import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { syncTripbuddyUxPolicyPatch, tripbuddyLoginIsAdmin, tripbuddyLoginMenus, tripbuddyLoginRoles } from '../src/tripbuddy-ux-policy.ts'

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

describe('tripbuddyLoginMenus', () => {
  it('reads the admin menu codes from a login response body', () => {
    expect(tripbuddyLoginMenus({ code: 0, data: { user: { id: 1, menus: ['users', 'roles'] } } })).toEqual(['users', 'roles'])
    expect(tripbuddyLoginMenus({ code: 0, data: { user: { menus: [] } } })).toEqual([])
  })

  it('yields an empty list for bodies without usable menus', () => {
    expect(tripbuddyLoginMenus(null)).toEqual([])
    expect(tripbuddyLoginMenus('ok')).toEqual([])
    expect(tripbuddyLoginMenus({ code: 0 })).toEqual([])
    expect(tripbuddyLoginMenus({ code: 0, data: null })).toEqual([])
    expect(tripbuddyLoginMenus({ code: 0, data: { user: null } })).toEqual([])
    expect(tripbuddyLoginMenus({ code: 0, data: { user: {} } })).toEqual([])
    expect(tripbuddyLoginMenus({ code: 0, data: { user: { menus: 'users' } } })).toEqual([])
    expect(tripbuddyLoginMenus({ code: 0, data: { user: { menus: [7] } } })).toEqual([])
  })
})

describe('tripbuddyLoginRoles', () => {
  it('reads the roles from a login response body', () => {
    expect(tripbuddyLoginRoles({ code: 0, data: { user: { roles: [{ code: 'admin', name: '管理员' }] } } }))
      .toEqual([{ code: 'admin', name: '管理员' }])
  })

  it('yields an empty list for bodies without usable roles', () => {
    expect(tripbuddyLoginRoles({ code: 0, data: { user: { roles: 'admin' } } })).toEqual([])
    expect(tripbuddyLoginRoles({ code: 0, data: { user: { roles: [{ code: 'admin' }] } } })).toEqual([])
  })
})

describe('tripbuddyLoginIsAdmin', () => {
  it('grants entry visibility only to bodies carrying the administrator flag', () => {
    expect(tripbuddyLoginIsAdmin({ code: 0, data: { user: { isAdmin: true } } })).toBe(true)
    expect(tripbuddyLoginIsAdmin({ code: 0, data: { user: { isAdmin: false } } })).toBe(false)
    expect(tripbuddyLoginIsAdmin({ code: 0, data: { user: { } } })).toBe(false)
    expect(tripbuddyLoginIsAdmin(null)).toBe(false)
  })
})

describe('syncTripbuddyUxPolicyPatch', () => {
  /** The managed block the current policy state writes, excluding markers. */
  const policyRows = (restricted: boolean): string => restricted
    ? '- id: ui-schedule\n  disabled: true\n- id: entry-customization\n  disabled: true\n- id: ui-settings-account\n  disabled: true\n- id: ui-account-notifications\n  disabled: true\n'
    : '- id: ui-settings-account\n  disabled: true\n- id: ui-account-notifications\n  disabled: true\n'

  it('replaces the template empty list with the managed block', () => {
    const dir = profile(TEMPLATE)
    expect(syncTripbuddyUxPolicyPatch(dir, true)).toBe(true)
    const content = patch(dir)
    expect(content).toContain(POLICY_BEGIN)
    expect(content).not.toContain('[]')
    expect(content).toContain('- id: ui-schedule\n  disabled: true')
    expect(content).toContain('- id: ui-settings-account\n  disabled: true')
    expect(content).toContain('- id: ui-account-notifications\n  disabled: true')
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

  it('inserts above existing top-level entries without touching them', () => {
    const userRows = '- id: ui-sidebar-browser\n  disabled: true\n'
    const dir = profile(userRows)
    expect(syncTripbuddyUxPolicyPatch(dir, true)).toBe(true)
    const content = patch(dir)
    expect(content).toContain(userRows)
    expect(content.indexOf(POLICY_BEGIN)).toBeLessThan(content.indexOf('- id: ui-sidebar-browser'))
    expect(content.indexOf(POLICY_END)).toBeLessThan(content.indexOf('- id: ui-sidebar-browser'))
  })

  it('appends after comment-only content', () => {
    const dir = profile('# only comments\n')
    expect(syncTripbuddyUxPolicyPatch(dir, true)).toBe(true)
    expect(patch(dir)).toBe(`# only comments\n${POLICY_BEGIN}\n${policyRows(true)}${POLICY_END}\n`)
  })

  it('creates the patch file for a profile directory without one', () => {
    const dir = profile()
    expect(syncTripbuddyUxPolicyPatch(dir, true)).toBe(true)
    expect(patch(dir)).toBe(`${POLICY_BEGIN}\n${policyRows(true)}${POLICY_END}\n`)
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

  it('trims the block down to product rows for administrators and keeps user rows', () => {
    const dir = profile(TEMPLATE)
    syncTripbuddyUxPolicyPatch(dir, true)
    writeFileSync(join(dir, 'cordis.patch.yml'), `${patch(dir)}- id: ui-sidebar-browser\n  disabled: true\n`)
    expect(syncTripbuddyUxPolicyPatch(dir, false)).toBe(true)
    const content = patch(dir)
    expect(content).toContain(POLICY_BEGIN)
    expect(content).toContain(policyRows(false))
    expect(content).not.toContain('ui-schedule')
    expect(content).not.toContain('entry-customization')
    expect(content).toContain('- id: ui-sidebar-browser\n  disabled: true')
  })

  it('administrator state is idempotent while the product rows are present', () => {
    const dir = profile(TEMPLATE)
    expect(syncTripbuddyUxPolicyPatch(dir, false)).toBe(true)
    expect(syncTripbuddyUxPolicyPatch(dir, false)).toBe(false)
    expect(patch(dir)).toContain(policyRows(false))
  })

  it('keeps rows appended below a trailing legacy block while moving the block to the top', () => {
    // The shape before this fix: the block led the file's write order as the trailing
    // content, so rows the settings layer appended landed inside the marker region.
    const legacy = [
      '- id: agent-default-model',
      '  config:',
      '    provider: zy-token',
      POLICY_BEGIN,
      '- id: ui-settings-account',
      '  disabled: true',
      POLICY_END,
      '- id: plugin-market',
      '  config:',
      '    indexes:',
      '      - https://market.tipsmuseum.com/index.json',
      '',
    ].join('\n')
    const dir = profile(legacy)
    expect(syncTripbuddyUxPolicyPatch(dir, false)).toBe(true)
    const content = patch(dir)
    // The settings-layer row survives the synchronization.
    expect(content).toContain('- id: plugin-market')
    expect(content).toContain('https://market.tipsmuseum.com/index.json')
    // The managed block now leads the entry list, so later appends stay outside it.
    expect(content.indexOf(POLICY_BEGIN)).toBeLessThan(content.indexOf('- id: agent-default-model'))
    expect(content.indexOf(POLICY_END)).toBeLessThan(content.indexOf('- id: agent-default-model'))
  })
})
