/** TripBuddy desktop account launcher and sign-out. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Menu, IconEllipsisOutlineMedium, IconSettingsOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { LogoutIcon } from './LogoutIcon.tsx'
import { SignOutDialog } from './SignOutDialog.tsx'
import { tripBuddyAccountBridge } from './bridge.ts'
import type { DesktopAccountIdentity } from '../types.ts'
import css from './TripBuddyAccountMenu.module.css'

/** TripBuddy account launcher composed into the sidebar settings seat. */
export type TripBuddyAccountMenuProps = PropsRuntime<'settings.launcher'> & PropsLocale<'tripbuddy.account'>

/**
 * The launcher renders nothing until the desktop identity resolves.
 * @param props - sidebar geometry, settings navigation, and locale.
 * @returns the TripBuddy account launcher.
 */
export function TripBuddyAccountMenu({ wide, settingsShortcut, openSettings, t }: TripBuddyAccountMenuProps) {
  const [identity, setIdentity] = useState<DesktopAccountIdentity | null | undefined>(undefined)
  useEffect(() => {
    let cancelled = false
    let pushed = false
    const bridge = tripBuddyAccountBridge()
    if (bridge === undefined) { setIdentity(null); return }
    const unsubscribe = bridge.subscribe((value) => {
      pushed = true
      if (!cancelled) setIdentity(value)
    })
    // A commit between subscribe and who() resolution outranks the who() snapshot.
    void bridge.who().then(
      (value) => { if (!cancelled && !pushed) setIdentity(value) },
      () => { if (!cancelled && !pushed) setIdentity(null) })
    return () => { cancelled = true; unsubscribe() }
  }, [])
  const [open, setOpen] = useState(false)
  const [signOutOpen, setSignOutOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const closeMenu = useCallback((): void => { setOpen(false) }, [])
  const requestSignOut = useCallback((): void => { setOpen(false); setSignOutOpen(true) }, [])
  const closeSignOut = useCallback((): void => { setSignOutOpen(false) }, [])
  const signOut = useCallback(async (): Promise<void> => { await tripBuddyAccountBridge()?.signOut() }, [])
  const selectMenuItem = useCallback((id: string): void => {
    setOpen(false)
    if (id === 'settings') { trigger.current?.focus(); openSettings() }
    else if (id === 'signOut') requestSignOut()
  }, [openSettings, requestSignOut])
  if (identity === undefined) return null
  const signedIn = identity !== null
  return <div className={css.root} data-inset={signedIn && wide}>
    <Menu open={open} side="top" portal autoFocus className={css.anchor}
      anchor={<button ref={trigger} type="button" className={css.trigger} data-collapsed={!wide} data-signed-out={!signedIn}
        aria-label={signedIn ? t('menu') : t('more')} aria-haspopup="menu" aria-expanded={open}
        onClick={() => { setOpen(value => !value) }}>
        {signedIn
          ? <span className={css.avatar} aria-hidden="true">{identity.username.slice(0, 1).toUpperCase()}</span>
          : <IconEllipsisOutlineMedium size={14} />}
        {wide && <span className={css.label}>{signedIn ? identity.username : t('more')}</span>}
      </button>}
      items={[
        { id: 'settings', label: t('settings'), icon: <IconSettingsOutlineRegular size={14} />,
          ...(settingsShortcut === undefined ? {} : { shortcut: settingsShortcut }) },
        ...(signedIn ? [{ id: 'signOut', label: t('signOut'), icon: <LogoutIcon /> }] : []),
      ]}
      onClose={closeMenu}
      onSelect={selectMenuItem} />
    {signedIn && signOutOpen && <SignOutDialog t={t} signOut={signOut} close={closeSignOut} />}
  </div>
}
