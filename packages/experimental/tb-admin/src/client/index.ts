/**
 * Client entry of the TripBuddy admin console.
 */
import type { Context } from '@deepseek-ai/cordis'
import remote from '@tripbuddy/tb-admin/remote'
import { mountTbAdmin } from './mount.ts'

export { inject } from './mount.ts'
export type {} from './locales.ts'
export type { TbAdminPageFace } from './TbAdminPage.tsx'
export type {} from '../types.ts'

/**
 * Mount the admin console's Remote namespace and UI slots for this plugin's lifetime.
 * @param ctx - Client root.
 * @returns the disposer that withdraws the UI, then the Remote.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  return await mountTbAdmin(ctx, remote)
}
