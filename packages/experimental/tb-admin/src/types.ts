/**
 * Wire types shared by the Host service, its generated Remote definitions, and
 * the admin panel. The `tbAdmin/session` answer carries no token material.
 * @module @tripbuddy/tb-admin/types
 */
import type {} from '@deepseek-ai/dsh-typert-protocol'

/** The signed-in TripBuddy account the session file names, plus the embed target. */
export interface TbAdminSessionValue {
  readonly signedIn: true
  readonly username: string
  /** Base URL of the standalone TripBuddy admin console the panel embeds. */
  readonly embedUrl: string
}

/** No readable session: the panel has no account to embed the console for. */
export interface TbAdminSignedOutValue {
  readonly signedIn: false
}

/** The `tbAdmin/session` answer. */
export type TbAdminSession = TbAdminSessionValue | TbAdminSignedOutValue
