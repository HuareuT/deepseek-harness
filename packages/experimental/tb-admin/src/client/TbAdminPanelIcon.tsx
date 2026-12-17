/**
 * The admin panel icon on the sidebar.
 */
import type { ReactNode } from 'react'
import { IconUsersOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/** The users glyph the sidebar shows for the TripBuddy admin panel. */
export function TbAdminPanelIcon({ size }: PropsRuntime<'sidebar.panellist'>): ReactNode {
  return <IconUsersOutlineRegular size={size} />
}
