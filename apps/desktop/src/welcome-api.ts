/** Operations available to the isolated native welcome renderer. */

import type { ProductEventMap } from '@deepseek-ai/dsh-client-product-analytics/types'
import type { DesktopLocale } from './locale.ts'

/** Private native welcome channels, installed only while its window exists. */
export const WELCOME_IPC = {
  analytics: 'dsh-welcome:analytics',
  analyticsEnabled: 'dsh-welcome:analytics-enabled',
  skip: 'dsh-welcome:skip',
  start: 'dsh-welcome:start',
  cancel: 'dsh-welcome:cancel',
  copyLink: 'dsh-welcome:copy-link',
  state: 'dsh-welcome:state',
  takeNotice: 'dsh-welcome:take-notice',
} as const

/** One-time notification retained by the main process until Welcome receives it. */
export type WelcomeNotice = 'session-expired'

type WelcomeEventName = 'auth_page_view' | 'auth_page_click'

/**
 * One browser-authorization attempt as the renderer sees it.
 *
 * The desktop never holds account credentials; it opens the authorization page in
 * the system browser and polls the backend until that page completes the login.
 */
export interface TripbuddySignInAttempt {
  /** Stable id of this attempt within the process. */
  readonly id: string
  /** 'initializing' → 'waiting-browser' → 'committing' → 'succeeded', or 'expired'/'failed'. */
  readonly phase: 'initializing' | 'waiting-browser' | 'committing' | 'succeeded' | 'expired' | 'failed'
  /** Authorization page URL once the backend accepts the attempt. */
  readonly authorizeUrl?: string
}

/** Safe account snapshot the renderer subscribes to. */
export interface TripbuddyAccountView {
  /** 'credential-stored' once a session is committed and persisted. */
  readonly status: 'signed-out' | 'credential-stored'
  /** Current sign-in attempt, null while signed out or settled. */
  readonly attempt: TripbuddySignInAttempt | null
}

/** Host-owned operations used by the welcome window. */
export interface WelcomeOperations {
  /** @param eventName - allowed welcome event. @param attributes - approved fields without credentials. */
  analytics?<K extends WelcomeEventName>(eventName: K, attributes: ProductEventMap[K]): Promise<void>
  /** @returns the Host's current effective collection policy. */
  analyticsEnabled(): Promise<boolean>
  /** @returns the pending notification, clearing it before another renderer can receive it. */
  takeNotice(): Promise<WelcomeNotice | undefined>
  /** @returns account state after starting a browser-authorization attempt. */
  startSignIn(): Promise<TripbuddyAccountView>
  /** @param id - attempt to cancel. @returns the settled state. */
  cancelSignIn(id: string): Promise<TripbuddyAccountView>
  /** @param id - current waiting attempt whose authorization URL is copied to the system clipboard. */
  copySignInLink(id: string): Promise<void>
  /**
   * Enter the workspace without writing an onboarding-completion setting.
   * @returns completion after the workspace opens.
   */
  skip(): Promise<void>
}

/** The renderer receives localized copy, login operations, and safe account snapshots. */
export type WelcomeApi = DesktopLocale & WelcomeOperations & {
  /** @param listener - safe account snapshot recipient. @returns subscription disposer. */
  onAccountState(listener: (state: TripbuddyAccountView) => void): () => void
}

/** Authentication facts supplied at cold start or after a completed sign-out. */
export interface WelcomeAuthentication {
  readonly loggedIn: boolean
}

/**
 * Decide whether a startup or sign-out requires the welcome entry.
 * @param authentication - current persisted-session facts.
 * @returns true only when no persisted session survived.
 */
export function needsWelcome(authentication: WelcomeAuthentication): boolean {
  return !authentication.loggedIn
}
