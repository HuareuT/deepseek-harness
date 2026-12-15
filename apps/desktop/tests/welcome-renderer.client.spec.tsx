// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Welcome } from '../src/client/WelcomePage.tsx'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { resolveDesktopLocale } from '../src/locale.ts'
import type { AccountView } from '@deepseek-ai/dsh-deepseek-account/types'
import type { WelcomeLoginResult, WelcomeNotice } from '../src/welcome-api.ts'

const html = readFileSync(join(import.meta.dirname, '../renderer/welcome.html'), 'utf8')
afterEach(cleanup)

function mount(language = 'zh-CN', takeNotice = vi.fn<() => Promise<WelcomeNotice | undefined>>().mockResolvedValue(undefined)) {
  cleanup()
  const stopAccount = vi.fn()
  const api = {
    takeNotice,
    analytics: vi.fn(async (_event: string, _attributes: object) => {}),
    analyticsEnabled: async () => true,
    onAccountState: vi.fn((_listener: (state: AccountView) => void) => stopAccount),
    startSignIn: vi.fn(async (): Promise<AccountView> => ({ links: { usageUrl: 'http://localhost/usage', topUpUrl: 'http://localhost/top_up' }, status: 'signed-out', attempt: null })),
    cancelSignIn: vi.fn(async (): Promise<AccountView> => ({ links: { usageUrl: 'http://localhost/usage', topUpUrl: 'http://localhost/top_up' }, status: 'signed-out', attempt: null })),
    copySignInLink: vi.fn(async () => undefined),
    saveApiKey: vi.fn(async (_value: string) => ({ ok: true as const })),
    loginCredentials: vi.fn<(username: string, password: string) => Promise<WelcomeLoginResult>>().mockResolvedValue({ ok: true }),
    skip: vi.fn(async () => {}),
    ...resolveDesktopLocale(language),
  }
  const mounted = render(<Welcome api={api} />)
  const username = document.querySelector<HTMLInputElement>('#credentials-username')!
  const password = document.querySelector<HTMLInputElement>('#credentials-password')!
  const error = () => document.querySelector<HTMLElement>('#credentials-error')!
  const signInButton = () => document.querySelector<HTMLButtonElement>('#sign-in')!
  const enter = (usernameValue: string, passwordValue: string) => {
    fireEvent.change(username, { target: { value: usernameValue } })
    fireEvent.change(password, { target: { value: passwordValue } })
  }
  const submit = () => fireEvent.submit(document.querySelector('form')!)
  const copy = () => [
    document.title, document.querySelector('img')!.alt,
    document.querySelector<HTMLElement>('#welcome-heading')!.textContent,
    document.querySelector<HTMLElement>('#welcome-description')!.textContent,
    `${username.placeholder} [${username.type}${username.disabled ? ' disabled' : ''}]`,
    `${password.placeholder} [${password.type}${password.disabled ? ' disabled' : ''}]`,
    ...[...document.querySelectorAll('button')].map(item => `${item.textContent || item.getAttribute('aria-label')}${item.disabled ? ' [disabled]' : ''}`),
    '',
  ].join('\n')
  return { document, api, username, password, error, signInButton, enter, submit, copy, unmount: mounted.unmount, stopAccount }
}

describe('desktop welcome presentation', () => {
  it.each(['zh-CN', 'en'])('renders the %s credentials entry and focuses the username field', async (language) => {
    const view = mount(language)
    expect(view.document.documentElement.lang).toBe(language)
    expect(view.document.querySelector('img')!.getAttribute('src')).toBe('assets/welcome-brand.svg')
    expect(view.document.activeElement).toBe(view.username)
    expect(view.username.type).toBe('text')
    expect(view.password.type).toBe('password')
    expect(view.signInButton().disabled).toBe(false)
    await expect(view.copy()).toMatchFileSnapshot(`./expected/welcome/${language}.expected.txt`)
  })

  it('sends one trimmed username with the exact password, ignoring competing submissions', async () => {
    const view = mount()
    const pending = Promise.withResolvers<WelcomeLoginResult>()
    view.api.loginCredentials.mockReturnValue(pending.promise)
    view.enter('  ops  ', 'secret')
    view.submit()
    view.submit()
    expect(view.api.loginCredentials).toHaveBeenCalledExactlyOnceWith('ops', 'secret')
    expect(view.signInButton().disabled).toBe(true)
    expect(view.username.disabled).toBe(true)
    expect(view.password.disabled).toBe(true)
    expect(view.document.querySelector('#credentials-form')!.getAttribute('aria-busy')).toBe('true')
    pending.resolve({ ok: true })
    await vi.waitFor(() => { expect(view.signInButton().disabled).toBe(false) })
    expect(view.error().hidden).toBe(true)
    expect(view.document.body.textContent).not.toContain('secret')
  })

  it.each([
    ['', ''],
    ['ops', ''],
    ['', 'secret'],
  ])('rejects a blank username or password before sending it: %s/%s', (usernameValue, passwordValue) => {
    const view = mount()
    view.enter(usernameValue, passwordValue)
    view.submit()
    expect(view.api.loginCredentials).not.toHaveBeenCalled()
    expect(view.error().hidden).toBe(false)
    expect(view.error().textContent).toBe(view.api.messages.welcomeCredentialsBlank)
    expect(view.username.getAttribute('aria-invalid')).toBe('true')
    expect(view.password.getAttribute('aria-invalid')).toBe('true')
  })

  it('keeps drafts after rejected credentials and clears the error while typing', async () => {
    const view = mount()
    view.api.loginCredentials.mockResolvedValue({ ok: false, reason: 'rejected' })
    view.enter('ops', 'wrong')
    view.submit()
    await vi.waitFor(() => { expect(view.error().textContent).toBe(view.api.messages.welcomeCredentialsFailed) })
    expect(view.username.value).toBe('ops')
    expect(view.password.value).toBe('wrong')
    view.enter('ops!', 'wrong')
    expect(view.error().hidden).toBe(true)
    expect(view.username.getAttribute('aria-invalid')).toBe('false')
  })

  it('reports an unreachable sign-in service the same way as a broken channel', async () => {
    const view = mount()
    view.api.loginCredentials.mockResolvedValue({ ok: false, reason: 'unavailable' })
    view.enter('ops', 'secret')
    view.submit()
    await vi.waitFor(() => { expect(view.error().textContent).toBe(view.api.messages.welcomeCredentialsUnavailable) })
    view.api.loginCredentials.mockRejectedValueOnce(new Error('channel closed'))
    view.submit()
    await vi.waitFor(() => { expect(view.error().textContent).toBe(view.api.messages.welcomeCredentialsUnavailable) })
  })

  it('keeps visible copy in the shell dictionaries and denies network access', () => {
    expect([...html.matchAll(/>([^<]*\p{L}[^<]*)</gu)]).toEqual([])
    expect(html).toContain("default-src 'none'")
    expect(html).toContain("form-action 'none'")
  })
})

describe('desktop welcome session notice', () => {
  it.each(['zh-CN', 'en'])('shows the %s expiry notice once after a late logout', async (language) => {
    vi.useFakeTimers()
    try {
      const view = mount(language, vi.fn<() => Promise<WelcomeNotice | undefined>>().mockResolvedValue('session-expired'))
      await act(async () => {})
      const notice = screen.getByRole('alert')
      expect(notice.textContent).toBe(view.api.messages.welcomeSessionExpired)
      await act(async () => { await vi.advanceTimersByTimeAsync(4000) })
      expect(screen.queryByRole('alert')).toBeNull()
    } finally {
      cleanup()
      vi.useRealTimers()
    }
  })

  it('keeps the entry usable when notification IPC fails', async () => {
    mount('en', vi.fn<() => Promise<WelcomeNotice | undefined>>().mockRejectedValue(new Error('closed')))
    await act(async () => {})
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('ignores a notification received after its renderer unmounts', async () => {
    const pending = Promise.withResolvers<WelcomeNotice | undefined>()
    const view = mount('en', vi.fn<() => Promise<WelcomeNotice | undefined>>().mockReturnValue(pending.promise))
    view.unmount()
    mount('en')
    await act(async () => { pending.resolve('session-expired') })
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
