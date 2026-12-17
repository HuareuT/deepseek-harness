/**
 * Client half of the TripBuddy admin console: locale, the `tbAdmin` Remote
 * namespace, and the `main` + sidebar panel registrations.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import type { TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol'
import { TbAdminStore } from './store.ts'
import { registerTbAdminLocale } from './locales.ts'
import { TbAdminPage, type TbAdminPageFace } from './TbAdminPage.tsx'
import { TbAdminPanelIcon } from './TbAdminPanelIcon.tsx'

/** The `main` slot key this panel occupies. */
const PANEL_ID = 'tbAdmin' as MainPanelId

/** Services the admin console's client half waits for before mounting;
 * `remote.tbAdmin` arrives with {@link mountTbAdmin}'s own Remote mount. */
export const inject = ['remote', 'locale', 'slots']

/**
 * Mount the admin console's Remote namespace, then its locale and UI slots
 * until the client disposes.
 * @param ctx - Client root.
 * @param contribution - generated `tbAdmin` Remote definitions.
 * @returns the disposer that withdraws the UI, then the Remote.
 */
export async function mountTbAdmin(ctx: Context, contribution: TypertRemoteContribution): Promise<() => Promise<void>> {
  const disposeRemote = await ctx.remote.$mount(contribution)
  const ui = ctx.inject(['remote.tbAdmin', 'locale', 'slots'], registerUi)
  try { await ui } catch (error) { await ui.dispose(); await disposeRemote(); throw error }
  return async () => { await ui.dispose(); await disposeRemote() }
}

function registerUi(ctx: Context): void {
  registerTbAdminLocale(ctx)
  const t = ctx.locale.bind('tbAdmin')
  const store = new TbAdminStore(ctx)
  const face = (): TbAdminPageFace => ({
    hooks: { tbAdmin: store.store },
    ensure: () => { store.ensure() },
    refresh: () => { store.refresh() },
  })
  ctx.effect(() => ctx.slots.register({
    name: 'main', key: PANEL_ID, locale: 'tbAdmin', inject: face,
  }, TbAdminPage), 'tb-admin: main panel')
  ctx.effect(() => ctx.slots.register({
    name: 'sidebar.panellist', id: PANEL_ID, order: 20, label: () => t('panel'), locale: 'tbAdmin',
  }, TbAdminPanelIcon), 'tb-admin: sidebar entry')
}
