/** TripBuddy desktop account bridge access. */
import type { TripBuddyAccountBridge } from '../types.ts'

/** Local view of the desktop preload surface; the desktop owns the real declaration. */
type DesktopWindow = Window & { dshDesktop?: { account?: TripBuddyAccountBridge } }

/**
 * The account bridge, when this window runs inside the TripBuddy desktop shell.
 * @returns the desktop's account bridge, or `undefined` outside the desktop.
 */
export function tripBuddyAccountBridge(): TripBuddyAccountBridge | undefined {
  return (window as DesktopWindow).dshDesktop?.account
}
