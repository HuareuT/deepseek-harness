// @vitest-environment jsdom
/** Sign-out confirmation, failure retry, and the busy dismissal guard. */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SignOutDialog } from '../src/client/SignOutDialog.tsx'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

function mount(signOut = vi.fn(async () => {})) {
  const close = vi.fn()
  render(<SignOutDialog t={key => en[key]} signOut={signOut} close={close} />)
  return close
}

it('signs out on confirmation and closes', async () => {
  const signOut = vi.fn(async () => {})
  const close = mount(signOut)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: en.signOut })) })
  expect(signOut).toHaveBeenCalledOnce()
  expect(close).toHaveBeenCalledOnce()
})

it('keeps a failed sign-out open with the localized failure copy, then retries to close', async () => {
  const signOut = vi.fn(async () => {}).mockRejectedValueOnce(new Error('offline'))
  const close = mount(signOut)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: en.signOut })) })
  expect(screen.getByRole('alert').textContent).toBe(en.failed)
  expect(close).not.toHaveBeenCalled()
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: en.signOut })) })
  expect(signOut).toHaveBeenCalledTimes(2)
  expect(close).toHaveBeenCalledOnce()
})

it('blocks dismissal while sign-out is pending and closes when it settles', async () => {
  const pending = Promise.withResolvers<undefined>()
  const close = mount(vi.fn(() => pending.promise))
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: en.signOut })) })
  fireEvent.keyDown(document, { key: 'Escape' })
  fireEvent.click(screen.getByRole('button', { name: en.cancel }))
  expect(close).not.toHaveBeenCalled()
  await act(async () => { pending.resolve() })
  expect(close).toHaveBeenCalledOnce()
})

it.each(['cancel', 'close'] as const)('dismisses with $action without signing out', (action) => {
  const signOut = vi.fn()
  const close = mount(signOut)
  fireEvent.click(screen.getByRole('button', { name: action === 'cancel' ? en.cancel : en.close }))
  expect(close).toHaveBeenCalledOnce()
  expect(signOut).not.toHaveBeenCalled()
})
