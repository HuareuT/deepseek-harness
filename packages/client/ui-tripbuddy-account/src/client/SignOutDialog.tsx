/** TripBuddy account sign-out confirmation. */
import { useCallback, useState } from 'react'
import { Button, IconCloseOutlineRegular, Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { TripBuddyAccountKey } from './locales.ts'
import css from './SignOutDialog.module.css'

/**
 * Sign out on confirmation and keep the dialog open on a refused request.
 * @param props - account sign-out action, localized copy, and close.
 * @returns sign-out confirmation.
 */
export function SignOutDialog({ signOut, close, t }: {
  signOut: () => Promise<void>
  close: () => void
  t: (key: TripBuddyAccountKey) => string
}) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const dismiss = useCallback((): void => { if (!busy) close() }, [busy, close])
  const confirm = useCallback(async (): Promise<void> => {
    setBusy(true)
    setFailed(false)
    try { await signOut(); close() }
    catch { setFailed(true) }
    finally { setBusy(false) }
  }, [close, signOut])
  const startSignOut = useCallback((): void => { void confirm() }, [confirm])
  return <Modal open headless title={t('signOut')} onClose={dismiss} className={css.dialog as string}>
    <div className={css.content}>
      <div className={css.header}>
        <h2 className={css.title}>{t('signOut')}</h2>
        <button type="button" className={css.close} aria-label={t('close')} disabled={busy} onClick={dismiss}>
          <IconCloseOutlineRegular size={14} />
        </button>
      </div>
      <p className={css.description}>{t('signOutDescription')}</p>
      {failed && <p className={css.description} role="alert">{t('failed')}</p>}
    </div>
    <div className={css.actions}>
      <Button variant="outline" className={css.secondaryButton} disabled={busy} onClick={dismiss}>{t('cancel')}</Button>
      <Button variant="primary" className={css.primaryButton} disabled={busy}
        onClick={startSignOut}>{t('signOut')}</Button>
    </div>
  </Modal>
}
