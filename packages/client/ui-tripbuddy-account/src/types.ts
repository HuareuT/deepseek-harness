/** Types for the TripBuddy desktop account surface. */

/** One backend role attached to the signed-in account. */
export interface DesktopAccountRole {
  /** Stable role code, for example `admin`. */
  readonly code: string
  /** Localized role name, for example `管理员`. */
  readonly name: string
}

/** The signed-in TripBuddy identity reported by the desktop preload bridge. */
export interface DesktopAccountIdentity {
  /** Account name shown in the sidebar launcher. */
  readonly username: string
  /** Backend roles attached to the account. */
  readonly roles: readonly DesktopAccountRole[]
  /** Admin-console menu codes the attached roles grant. */
  readonly menus: readonly string[]
  /** Whether any attached role carries the administrator switch. */
  readonly isAdmin: boolean
}

/** The `window.dshDesktop.account` surface of the TripBuddy desktop preload bridge. */
export interface TripBuddyAccountBridge {
  /**
   * Read the signed-in identity.
   * @returns the identity, or null when the desktop holds none.
   */
  who(): Promise<DesktopAccountIdentity | null>
  /** Sign out of the desktop account; the desktop returns to its login window. */
  signOut(): Promise<void>
  /**
   * Observe committed identity changes from the desktop session.
   * @param listener - receives the committed identity; null after sign-out.
   * @returns an unsubscribe function.
   */
  subscribe(listener: (identity: DesktopAccountIdentity | null) => void): () => void
}
