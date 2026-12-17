/** TripBuddy main-process account session: the identity remembered after enterprise login. */

/** One role of a signed-in account, as the backend reports it. */
export interface TripbuddyAccountRole {
  readonly code: string
  readonly name: string
}

/**
 * Signed-in TripBuddy identity: the account, its roles, the admin menus they grant, and whether any role is an administrator role.
 */
export interface TripbuddyAccountSession {
  readonly username: string
  readonly roles: readonly TripbuddyAccountRole[]
  /** Admin-console menu codes the account's roles grant. */
  readonly menus: readonly string[]
  /** Whether any role the account holds carries the administrator switch. */
  readonly isAdmin: boolean
}

/** Process-lifetime owner of the signed-in TripBuddy identity. */
export interface TripbuddySessionStore {
  /** @returns the remembered identity, or undefined before the first login and after sign-out. */
  get(): TripbuddyAccountSession | undefined
  /** Remember the identity of an accepted login.
   * @param session - identity the backend accepted.
   */
  remember(session: TripbuddyAccountSession): void
  /** Drop the identity; the next accepted login re-establishes it. */
  clear(): void
}

/**
 * Create the session store for one application run; login remembers the identity and sign-out clears it.
 * @returns the store owning the process-lifetime TripBuddy identity.
 */
export function createTripbuddySessionStore(): TripbuddySessionStore {
  let current: TripbuddyAccountSession | undefined
  return {
    get: () => current,
    remember: (session) => { current = session },
    clear: () => { current = undefined },
  }
}
