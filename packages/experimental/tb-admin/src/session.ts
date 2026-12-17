/**
 * Reading the TripBuddy session file the desktop login writes.
 * @module @tripbuddy/tb-admin/session
 */

import { readFile } from 'node:fs/promises'

/** The stored TripBuddy session fields this plugin reads. */
export interface TripbuddySession {
  readonly apiUrl: string
  readonly username: string
  readonly accessToken: string
  readonly refreshToken: string
}

/** The fields every session file carries, each a non-empty string. */
const SESSION_FIELDS = ['apiUrl', 'username', 'accessToken', 'refreshToken'] as const

/**
 * Read the stored TripBuddy session.
 * @param path - the session file the desktop login wrote.
 * @returns the session, or undefined when the file is absent, unreadable, or malformed.
 */
export async function readSession(path: string): Promise<TripbuddySession | undefined> {
  let parsed: unknown
  try {
    parsed = JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return undefined
  }
  if (typeof parsed !== 'object' || parsed === null) return undefined
  const record = parsed as Record<string, unknown>
  if (!SESSION_FIELDS.every(field => typeof record[field] === 'string' && record[field] !== '')) return undefined
  const text = (field: (typeof SESSION_FIELDS)[number]): string => record[field] as string
  return {
    apiUrl: text('apiUrl'), username: text('username'),
    accessToken: text('accessToken'), refreshToken: text('refreshToken'),
  }
}
