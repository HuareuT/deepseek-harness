/**
 * Host half of the TripBuddy admin console: reads the desktop login's session
 * file and answers the panel's `session` Remote call with the signed-in
 * account and the standalone admin console's embed URL. The `tbAdmin`
 * Remote namespace this service owns is the panel's only backend.
 */
import { Context } from '@deepseek-ai/cordis'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { isAbsolute, join } from 'node:path'
import { z } from 'zod'
import { readSession, type TripbuddySession } from './session.ts'
import type { TbAdminSession, TbAdminSignedOutValue } from './types.ts'

export type {} from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Host half of the TripBuddy admin console; its methods are the `tbAdmin` Remote namespace. */
    tbAdmin: TbAdminController
  }
}

const SIGNED_OUT: TbAdminSignedOutValue = Object.freeze({ signedIn: false })

/**
 * Answer the admin panel's `session` Remote call from the desktop login's
 * session file. The answer reports the account without its tokens plus the
 * standalone admin console's embed URL; no other backend data crosses this
 * service.
 */
export default class TbAdminController extends TypertRemoteService {
  static inject = []

  static Config = z.object({
    /** Session file the desktop login writes; relative paths resolve against the profile directory. */
    sessionFile: z.string().default('registry-auth.json'),
    /** Base URL of the standalone TripBuddy admin console the panel embeds. */
    embedUrl: z.url().default('http://localhost:5173/'),
  })

  private readonly sessionPath: string
  private readonly embedUrl: string

  /**
   * @param ctx - Host context.
   * @param config - the session file location and the embed URL.
   */
  constructor(ctx: Context, config: z.infer<typeof TbAdminController.Config>) {
    super(ctx, 'tbAdmin')
    const profile = ctx.get('profileContext')
    this.sessionPath = profile !== undefined && !isAbsolute(config.sessionFile)
      ? join(profile.dir, config.sessionFile)
      : config.sessionFile
    this.embedUrl = config.embedUrl
  }

  /**
   * The signed-in account the session file names and the console's embed URL.
   * The URL carries a single-use sign-in code when the backend grants one, so
   * the console signs in without a password form.
   * @returns the session; `signedIn: false` when the session file is missing or unreadable.
   */
  @Remote('session')
  async session(): Promise<TbAdminSession> {
    const session = await readSession(this.sessionPath)
    if (session === undefined) return SIGNED_OUT
    return { signedIn: true, username: session.username, embedUrl: await this.embedWithCode(session) }
  }

  /** The embed URL with a freshly minted sign-in code, or the plain URL when minting fails. */
  private async embedWithCode(session: TripbuddySession): Promise<string> {
    const code = await this.mintCode(session)
    if (code === undefined) return this.embedUrl
    const url = new URL(this.embedUrl)
    url.searchParams.set('code', code)
    return url.toString()
  }

  /** Ask the backend for a single-use embed code using the desktop's session token. */
  private async mintCode(session: TripbuddySession): Promise<string | undefined> {
    let response: Response
    try {
      response = await fetch(new URL('api/auth/token-code', session.apiUrl), {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.accessToken}` },
      })
    } catch (error) {
      // A network failure (backend offline) only downgrades the console to its sign-in form.
      void (error as Error).message
      return undefined
    }
    const payload: unknown = await response.json().catch(() => undefined)
    if (!response.ok || typeof payload !== 'object' || payload === null) return undefined
    const code: unknown = (payload as { data?: { code?: unknown } }).data?.code
    return typeof code === 'string' && code !== '' ? code : undefined
  }
}
