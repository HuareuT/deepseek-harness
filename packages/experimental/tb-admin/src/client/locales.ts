/**
 * Client dictionaries for the TripBuddy admin panel.
 */
import type { Context } from '@deepseek-ai/cordis'

/** Locale namespace this panel owns. */
export const NS = 'tbAdmin'

/** Chinese dictionary; shared with the client specs. */
export const zh = {
  'panel': '管理',
  'title': 'TripBuddy 管理台',
  'session.account': '账号',
  'session.refresh': '刷新',
  'session.loading': '正在读取登录状态…',
  'session.loadFailed': '登录状态读取失败',
  'session.signedOutHint': '登录 TripBuddy 账号后可使用管理后台。',
} as const

const en: Record<keyof typeof zh, string> = {
  'panel': 'Admin',
  'title': 'TripBuddy admin',
  'session.account': 'Account',
  'session.refresh': 'Refresh',
  'session.loading': 'Reading the sign-in state…',
  'session.loadFailed': 'Failed to read the sign-in state',
  'session.signedOutHint': 'Sign in to your TripBuddy account to use the admin console.',
} as const

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    [NS]: keyof typeof zh
  }
}

/**
 * Register this panel's dictionaries until the client disposes.
 * @param ctx - Client context.
 */
export function registerTbAdminLocale(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'tb-admin: dictionaries')
}
