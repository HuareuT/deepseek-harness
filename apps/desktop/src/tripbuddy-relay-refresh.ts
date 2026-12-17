/**
 * Periodic relay-grant refresh for a signed-in TripBuddy desktop session.
 *
 * The shell commits the model-relay grant once at sign-in; this companion keeps it
 * current while the session stays open: every interval it revalidates the session
 * through the login service's silent restore, fetches the backend's current grant,
 * and applies profile and credential changes. A changed provider row reaches the
 * running Host through live configuration reload, so new models appear without a
 * restart. A failed fetch waits for the next tick; a dead session stops applying.
 */

/** Default interval between grant refreshes: 15 minutes. */
export const TRIPBUDDY_RELAY_REFRESH_INTERVAL_MS = 15 * 60_000

export interface TripbuddyRelayRefreshOptions {
  /** Interval between grant refreshes. */
  readonly intervalMs: number
  /**
   * Revalidate the session and resolve a live access token, or undefined when the
   * session did not survive revalidation.
   */
  readonly accessToken: () => Promise<string | undefined>
  /**
   * Fetch the grant and apply it; resolves whether the provider row changed.
   * @param accessToken - the revalidated session's access token.
   */
  readonly apply: (accessToken: string) => Promise<boolean>
}

/**
 * Start the companion refresh loop.
 *
 * Ticks never overlap: a tick still running when the interval fires is skipped, so
 * one slow request cannot queue a burst. Only errors from `apply` are logged;
 * `accessToken` resolves undefined to signal a session that stopped validating.
 * @param options - refresh collaborators.
 * @returns the stop function; idempotent.
 */
export function startTripbuddyRelayRefresh(options: TripbuddyRelayRefreshOptions): () => void {
  let stopped = false
  let running = false
  const tick = async (): Promise<void> => {
    if (stopped || running) return
    running = true
    try {
      const token = await options.accessToken().catch(() => undefined)
      if (token === undefined || stopped) return
      await options.apply(token)
    } catch (error) {
      console.error('tripbuddy relay: refreshing the grant failed', error)
    } finally {
      running = false
    }
  }
  const timer = setInterval(() => { void tick() }, options.intervalMs)
  return () => {
    stopped = true
    clearInterval(timer)
  }
}
