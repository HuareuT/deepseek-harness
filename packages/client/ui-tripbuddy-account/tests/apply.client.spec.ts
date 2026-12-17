// @vitest-environment jsdom
/** TripBuddy account launcher in the composed client, mirroring the desktop profile. */
import { afterEach, beforeEach, expect, vi } from 'vitest'
import { ClientRoster, createClientTest, webApp } from '@deepseek-ai/dsh-client-test-runtime/src/assembly/index.ts'
import { TripBuddyAccountMenu } from '../src/client/TripBuddyAccountMenu.tsx'
import { en } from '../src/client/locales.ts'

const SELF = '@deepseek-ai/dsh-client-ui-tripbuddy-account'
/**
 * The desktop profile patch disables the DeepSeek account launcher and its
 * notifications row and enables this row; this composition mirrors that pairing
 * on top of the shipped web bundle rows.
 */
const desktopRoster = ClientRoster.of([...webApp.rows, {
  name: SELF,
  inject: ['@deepseek-ai/dsh-client-locale', '@deepseek-ai/dsh-client-ui-settings'],
  immediately: false,
}]).without(['@deepseek-ai/dsh-client-ui-settings-account', '@deepseek-ai/dsh-client-ui-account-notifications'])
const it = createClientTest({ roster: desktopRoster })

beforeEach(() => { vi.stubEnv('DSH_CLIENT_VERSION', '0.0.0-test') })
afterEach(() => { vi.unstubAllEnvs() })

it('registers the launcher and its dictionaries, keeping both after reload', async ({ start }) => {
  const c = await start()
  for (const reload of [false, true]) {
    if (reload) await c.reload(SELF)
    const entries = c.ctx.slots.entries('settings.launcher')
    expect(entries).toHaveLength(1)
    expect(entries[0]!.component).toBe(TripBuddyAccountMenu)
    expect(entries[0]!.locale).toBe('tripbuddy.account')
    c.mock.remote.settings.mutate.mockResolvedValue({ ok: true, value: {
      ns: 'locale', autoGenerate: false, schema: { type: 'object' }, value: { preference: 'en' },
      applies: 'live', secrets: [], revision: 1,
    } })
    c.ctx.locale.setLocale('en')
    expect(c.ctx.locale.bind('tripbuddy.account')('menu')).toBe(en.menu)
  }
}, 60_000)

it('withdraws the launcher and the dictionaries when the row unloads', async ({ start }) => {
  const c = await start()
  expect(c.ctx.slots.entries('settings.launcher')).toHaveLength(1)
  await c.unload(SELF)
  expect(c.ctx.slots.entries('settings.launcher')).toHaveLength(0)
  expect(c.ctx.locale.bind('tripbuddy.account')('menu')).toBe('menu')
}, 60_000)
