/** TripBuddy desktop account registration. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import { TripBuddyAccountMenu } from './TripBuddyAccountMenu.tsx'
import { en, ja, es, fr, de, ru, pt, zh, type TripBuddyAccountKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap { 'tripbuddy.account': TripBuddyAccountKey }
}

/** Services required by the TripBuddy account launcher. */
export const inject = ['slots', 'locale']

/** Register the TripBuddy account launcher in the sidebar settings seat. @param ctx - client plugin context. */
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register('tripbuddy.account', { en, zh, ja, es, fr, de, ru, pt }), 'tripbuddy-account: dictionaries')
  ctx.slots.inject('settings.launcher', () => ctx.slots.register({
    name: 'settings.launcher', locale: 'tripbuddy.account',
  }, TripBuddyAccountMenu))
}
