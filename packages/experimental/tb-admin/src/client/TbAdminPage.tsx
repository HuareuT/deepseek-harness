/**
 * The TripBuddy admin page: the signed-in account and the embedded standalone
 * TripBuddy admin console.
 */
import { useEffect, type ReactNode } from 'react'
import { Button, IconRefreshOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRuntime, InjectFace } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { TbAdminStore } from './store.ts'
import css from './TbAdminPage.module.css'

/** Face the `main` slot derives for the admin page from its registration. */
export interface TbAdminPageFace {
  readonly hooks: { readonly tbAdmin: TbAdminStore['store'] }
  /** Load the session when not loaded yet. */
  readonly ensure: () => void
  /** Reload the session now. */
  readonly refresh: () => void
}

/** Props the `main` slot passes the admin page. */
export type TbAdminPageProps = PropsRuntime<'main'>
  & PropsLocale<'tbAdmin'>
  & InjectFace<TbAdminPageFace>

/** Render the session card and the embedded admin console. */
export function TbAdminPage(props: TbAdminPageProps): ReactNode {
  const { t } = props
  const state = props.useTbAdmin(snapshot => snapshot)
  useEffect(() => { props.ensure() }, [props])
  const session = state.session
  return <div className={css.page}>
    <div className={css.head}>
      <h2 className={css.title}>{t('title')}</h2>
      {session?.signedIn === true && <span className={css.account}>
        {t('session.account')}<span className={css.accountValue}>{session.username}</span>
      </span>}
      <Button onClick={props.refresh} disabled={state.status === 'loading'}>
        <IconRefreshOutlineRegular size={13} />{t('session.refresh')}
      </Button>
    </div>
    {state.status === 'error' && state.error !== undefined
      && <div className={css.error} role="alert">{t('session.loadFailed')}: {state.error}</div>}
    {session === undefined
      ? <div className={css.empty}>{t('session.loading')}</div>
      : session.signedIn
        ? <iframe className={css.embed} title={t('title')} src={session.embedUrl} />
        : <div className={css.empty}>{t('session.signedOutHint')}</div>}
  </div>
}
