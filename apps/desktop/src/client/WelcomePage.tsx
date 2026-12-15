/** Desktop welcome presentation; account and credential operations stay in the preload. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { SyntheticEvent } from 'react'
import { Toast } from '@deepseek-ai/dsh-client-ui-primitives/src/client/Toast.tsx'
import type { WelcomeApi, WelcomeLoginResult } from '../welcome-api.ts'

/**
 * Render the TripBuddy enterprise sign-in page using shell-owned operations and localized copy.
 * A successful account verification closes the window from the main process.
 * @param props.api - isolated preload API; no account credentials reach the renderer.
 * @returns the credentials form with a fixed bottom action.
 */
export function Welcome({ api }: { api: WelcomeApi }) {
  const { messages: m } = api
  const [expiryNotice, setExpiryNotice] = useState(false)
  const [usernameDraft, setUsernameDraft] = useState('')
  const [passwordDraft, setPasswordDraft] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const mounted = useRef(true)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    mounted.current = true
    document.documentElement.lang = api.id
    document.title = m.welcomeTitle
    void api.takeNotice().then((notice) => {
      if (mounted.current && notice === 'session-expired') setExpiryNotice(true)
    }).catch((_closedChannel: unknown) => {
      // A closed Welcome IPC channel must not interrupt the sign-in page.
    })
    return () => { mounted.current = false }
  }, [api, m.welcomeTitle])

  useEffect(() => { input.current?.focus() }, [])

  async function signIn(event: SyntheticEvent) {
    event.preventDefault()
    if (busyRef.current) return
    const username = usernameDraft.trim()
    if (username === '' || passwordDraft === '') {
      setError(m.welcomeCredentialsBlank)
      input.current?.focus()
      return
    }
    busyRef.current = true
    setBusy(true)
    setError('')
    let result: WelcomeLoginResult
    try {
      result = await api.loginCredentials(username, passwordDraft)
    } catch (_invokeFailed) {
      // A broken IPC channel fails like an unreachable sign-in service.
      result = { ok: false, reason: 'unavailable' }
    } finally {
      busyRef.current = false
      if (mounted.current) setBusy(false)
    }
    if (mounted.current && !result.ok) {
      setError(result.reason === 'rejected' ? m.welcomeCredentialsFailed : m.welcomeCredentialsUnavailable)
      input.current?.focus()
    }
  }

  const dismissExpiry = useCallback((): void => { setExpiryNotice(false) }, [])

  return <>
    {expiryNotice && <Toast text={m.welcomeSessionExpired} onDone={dismissExpiry} />}
    <div className="titlebar" aria-hidden="true" />
    <main className="welcome" aria-labelledby="welcome-heading">
      <img className="brand" src="assets/welcome-brand.svg" alt={m.welcomeBrand} width="472" height="40" />
      <div id="tagline" className="tagline">
        <h1 id="welcome-heading"><span>{m.welcomeTaglineBefore}</span><em>{m.welcomeTaglineBrand}</em><span>{m.welcomeTaglineAfter}</span></h1>
        <p id="welcome-description">{m.welcomeDescription}</p>
      </div>
      <form id="credentials-form" className="key-form" noValidate onSubmit={(event) => { void signIn(event) }} aria-busy={busy}>
        <div className="key-field">
          <label className="visually-hidden" htmlFor="credentials-username">{m.welcomeCredentialsUsername}</label>
          <input ref={input} id="credentials-username" type="text" autoComplete="username" autoCapitalize="off" autoCorrect="off" spellCheck={false} required
            placeholder={m.welcomeCredentialsUsername} value={usernameDraft} disabled={busy}
            aria-describedby="credentials-error" aria-invalid={error !== ''}
            onChange={(event) => { setUsernameDraft(event.target.value); setError('') }} />
        </div>
        <div className="key-field">
          <label className="visually-hidden" htmlFor="credentials-password">{m.welcomeCredentialsPassword}</label>
          <input id="credentials-password" type="password" autoComplete="current-password" required
            placeholder={m.welcomeCredentialsPassword} value={passwordDraft} disabled={busy}
            aria-describedby="credentials-error" aria-invalid={error !== ''}
            onChange={(event) => { setPasswordDraft(event.target.value); setError('') }} />
        </div>
        <p id="credentials-error" className="key-error" role="alert" hidden={error === ''}>{error}</p>
      </form>
      <div id="entry-actions" className="actions">
        <button id="sign-in" className="primary" type="submit" form="credentials-form" disabled={busy}>{m.welcomeSignIn}</button>
      </div>
    </main>
  </>
}
