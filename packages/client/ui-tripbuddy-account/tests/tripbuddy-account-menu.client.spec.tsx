// @vitest-environment jsdom
/** TripBuddy account launcher identity states, menu, and sign-out flow. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { TripBuddyAccountMenu, type TripBuddyAccountMenuProps } from '../src/client/TripBuddyAccountMenu.tsx'
import { en, type TripBuddyAccountKey } from '../src/client/locales.ts'
import type {} from '../src/client/index.ts'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { DesktopAccountIdentity, TripBuddyAccountBridge } from '../src/types.ts'

type DesktopWindow = Window & { dshDesktop?: { account: TripBuddyAccountBridge } }
const desktop = window as DesktopWindow
const IDENTITY: DesktopAccountIdentity = { username: 'Zhang San', roles: [{ code: 'user', name: '普通用户' }], menus: [], isAdmin: false }

afterEach(() => { cleanup(); delete desktop.dshDesktop })

function stubBridge(bridge: TripBuddyAccountBridge): void { desktop.dshDesktop = { account: bridge } }

function mount(overrides: Partial<TripBuddyAccountMenuProps> = {}) {
  const props: TripBuddyAccountMenuProps = {
    ...({} as GlobalStandardProps),
    wide: true,
    settingsOpen: false,
    openSettings: vi.fn(),
    openOnboarding: vi.fn(),
    t: key => key in en ? en[key as TripBuddyAccountKey] : key,
    ...overrides,
  }
  const view = render(<TripBuddyAccountMenu {...props} />)
  return { props, view }
}

/** Resolve the identity effect of a mounted launcher. */
async function settled(): Promise<void> { await act(async () => {}) }

it('renders nothing until the desktop identity resolves', () => {
  const pending = Promise.withResolvers<DesktopAccountIdentity | null>()
  stubBridge({ who: () => pending.promise, signOut: vi.fn(async () => {}), subscribe: () => () => {} })
  const { view } = mount()
  expect(view.container.innerHTML).toBe('')
  pending.resolve(null)
})

it('shows the signed-in identity behind the account-menu trigger', async () => {
  stubBridge({ who: async () => IDENTITY, signOut: vi.fn(async () => {}), subscribe: () => () => {} })
  const { view } = mount()
  await settled()
  const trigger = screen.getByRole('button', { name: en.menu })
  expect(trigger.textContent).toContain('Zhang San')
  expect(view.container.querySelector('[data-signed-out="false"]')).toBeTruthy()
  expect(screen.getByText('Z')).toBeTruthy()
})

it('hides the username in the collapsed rail', async () => {
  stubBridge({ who: async () => IDENTITY, signOut: vi.fn(async () => {}), subscribe: () => () => {} })
  mount({ wide: false })
  await settled()
  expect(screen.getByRole('button', { name: en.menu })).toBeTruthy()
  expect(screen.queryByText('Zhang San')).toBeNull()
})

it.each([
  ['signed out', () => { stubBridge({ who: async () => null, signOut: vi.fn(async () => {}), subscribe: () => () => {} }) }],
  ['unreachable bridge', () => { /* no dshDesktop global */ }],
  ['failed identity read', () => { stubBridge({ who: async () => { throw new Error('offline') }, signOut: vi.fn(async () => {}), subscribe: () => () => {} }) }],
] as const)('offers settings only while $state', async (_state, stub) => {
  stub()
  mount()
  await settled()
  fireEvent.click(screen.getByRole('button', { name: en.more }))
  expect(screen.getByRole('menuitem', { name: en.settings })).toBeTruthy()
  expect(screen.queryByRole('menuitem', { name: en.signOut })).toBeNull()
})

it('opens settings and re-focuses the trigger from the menu', async () => {
  stubBridge({ who: async () => IDENTITY, signOut: vi.fn(async () => {}), subscribe: () => () => {} })
  const { props } = mount()
  await settled()
  fireEvent.click(screen.getByRole('button', { name: en.menu }))
  fireEvent.click(screen.getByRole('menuitem', { name: en.settings }))
  expect(props.openSettings).toHaveBeenCalledOnce()
  expect(document.activeElement).toBe(screen.getByRole('button', { name: en.menu }))
})

it('confirms sign-out from the menu and closes the dialog on success', async () => {
  const signOut = vi.fn(async () => {})
  stubBridge({ who: async () => IDENTITY, signOut, subscribe: () => () => {} })
  mount()
  await settled()
  fireEvent.click(screen.getByRole('button', { name: en.menu }))
  fireEvent.click(screen.getByRole('menuitem', { name: en.signOut }))
  expect(screen.getByRole('dialog')).toBeTruthy()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: en.signOut })) })
  expect(signOut).toHaveBeenCalledOnce()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('follows desktop identity commits pushed after mount', async () => {
  let commit: ((identity: DesktopAccountIdentity | null) => void) | undefined
  stubBridge({ who: async () => null, signOut: vi.fn(async () => {}), subscribe: (listener) => {
    commit = listener
    return () => { commit = undefined }
  } })
  mount()
  await settled()
  expect(screen.getByRole('button', { name: en.more })).toBeTruthy()
  await act(async () => { commit?.(IDENTITY) })
  expect(screen.getByRole('button', { name: en.menu }).textContent).toContain('Zhang San')
  await act(async () => { commit?.(null) })
  expect(screen.getByRole('button', { name: en.more })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: en.more }))
  expect(screen.queryByRole('menuitem', { name: en.signOut })).toBeNull()
})
