/** TripBuddy market session: registry token minting, session file, and profile patch wiring. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  clearTripbuddyMarketAuth, tripbuddyMarketIndexUrl, writeTripbuddyMarketSession, type TripbuddyMarketSession,
} from '../src/tripbuddy-market-auth.ts'

afterEach(() => { vi.unstubAllGlobals() })

/** A fresh profile directory with optional patch content. */
function profile(patch?: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-tripbuddy-market-auth-'))
  if (patch !== undefined) writeFileSync(join(dir, 'cordis.patch.yml'), patch)
  return dir
}

/** One verified account session. */
function session(): TripbuddyMarketSession {
  return {
    apiUrl: 'https://api.tipsmuseum.com',
    registry: 'https://registry.tipsmuseum.com/',
    username: 'admin',
    roles: ['admin'],
    menus: ['users', 'roles'],
    isAdmin: true,
    accessToken: 'access-token',
    refreshToken: 'refresh-token',
  }
}

/** Stub the registry token mint; `token` undefined makes the mint fail. */
function stubMint(token: string | undefined): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async () => ({
    ok: token !== undefined,
    json: async () => (token === undefined ? { error: 'denied' } : { token }),
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const authFile = (dir: string): string => readFileSync(join(dir, 'registry-auth.json'), 'utf8')
const patchFile = (dir: string): string => readFileSync(join(dir, 'cordis.patch.yml'), 'utf8')
const npmrc = (dir: string): string => readFileSync(join(dir, '.npmrc'), 'utf8')

describe('tripbuddyMarketIndexUrl', () => {
  it('derives from the session API and takes an environment override', () => {
    expect(tripbuddyMarketIndexUrl({}, 'https://api.tipsmuseum.com')).toBe('https://api.tipsmuseum.com/api/v1/market/index')
    expect(tripbuddyMarketIndexUrl({}, 'http://127.0.0.1:3001')).toBe('http://127.0.0.1:3001/api/v1/market/index')
    expect(tripbuddyMarketIndexUrl({ DSH_TRIPBUDDY_MARKET_INDEX: 'https://plugins.example.com/index.json' }, 'https://api.tipsmuseum.com')).toBe('https://plugins.example.com/index.json')
    expect(tripbuddyMarketIndexUrl({ DSH_TRIPBUDDY_MARKET_INDEX: '' }, 'https://api.tipsmuseum.com')).toBe('https://api.tipsmuseum.com/api/v1/market/index')
  })
})

describe('writeTripbuddyMarketSession', () => {
  it('mints a registry token, writes the session file, and appends the managed patch row', async () => {
    const dir = profile()
    const fetchMock = stubMint('minted-token')
    expect(await writeTripbuddyMarketSession(dir, {}, session(), 'secret')).toBe(true)
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('https://registry.tipsmuseum.com/-/user/org.couchdb.user:admin')
    expect(npmrc(dir)).toBe('//registry.tipsmuseum.com/:_authToken=minted-token\n')
    expect(JSON.parse(authFile(dir))).toMatchObject({ username: 'admin', roles: ['admin'], menus: ['users', 'roles'], isAdmin: true, accessToken: 'access-token' })
    expect(patchFile(dir)).toBe('# dsh-tripbuddy:plugin-market begin (managed by the TripBuddy desktop shell; do not edit)\n'
      + '- id: plugin-market\n'
      + '  name: "@deepseek-ai/dsh-plugin-market"\n'
      + '  config:\n'
      + '    indexes:\n'
      + '      - https://api.tipsmuseum.com/api/v1/market/index\n'
      + `    marketAuthFile: ${JSON.stringify(join(dir, 'registry-auth.json'))}\n`
      + '# dsh-tripbuddy:plugin-market end\n')
  })

  it('keeps the session and patch while leaving the token unwritten when the mint is refused', async () => {
    const dir = profile()
    stubMint(undefined)
    expect(await writeTripbuddyMarketSession(dir, {}, session(), 'secret')).toBe(true)
    expect(existsSync(join(dir, '.npmrc'))).toBe(false)
    expect(JSON.parse(authFile(dir)).username).toBe('admin')
    expect(patchFile(dir)).toContain('plugin-market')
  })

  it('stays idempotent across logins with the same session', async () => {
    const dir = profile()
    stubMint('minted-token')
    await writeTripbuddyMarketSession(dir, {}, session(), 'secret')
    const applied = patchFile(dir)
    expect(await writeTripbuddyMarketSession(dir, {}, session(), 'secret')).toBe(false)
    expect(patchFile(dir)).toBe(applied)
  })

  it('appends the managed row after foreign entries, so it owns the plugin-market config', async () => {
    const foreign = '- id: plugin-market\n  name: "@deepseek-ai/dsh-plugin-market"\n  config:\n    indexes:\n      - https://market.tipsmuseum.com/index.json\n- id: ui-chat\n'
    const dir = profile(foreign)
    stubMint('minted-token')
    expect(await writeTripbuddyMarketSession(dir, {}, session(), 'secret')).toBe(true)
    expect(patchFile(dir).startsWith(foreign)).toBe(true)
    expect(patchFile(dir)).toContain('marketAuthFile:')
    // The managed row lands last, so the loader's config override resolves to it.
    expect(patchFile(dir).lastIndexOf('- id: plugin-market')).toBeGreaterThan(patchFile(dir).indexOf('- id: ui-chat'))
  })

  it('follows an environment index override', async () => {
    const dir = profile()
    stubMint('minted-token')
    await writeTripbuddyMarketSession(dir, { DSH_TRIPBUDDY_MARKET_INDEX: 'https://plugins.example.com/index.json' }, session(), 'secret')
    expect(patchFile(dir)).toContain('- https://plugins.example.com/index.json\n')
  })

  it('derives the index from the session API, so its tokens authenticate the read', async () => {
    const dir = profile()
    stubMint('minted-token')
    const local = { ...session(), apiUrl: 'http://127.0.0.1:3001' }
    await writeTripbuddyMarketSession(dir, {}, local, 'secret')
    expect(patchFile(dir)).toContain('- http://127.0.0.1:3001/api/v1/market/index\n')
  })
})

describe('clearTripbuddyMarketAuth', () => {
  it('removes the session file, token, and managed row while keeping foreign entries', async () => {
    const dir = profile('- id: ui-chat\n')
    stubMint('minted-token')
    await writeTripbuddyMarketSession(dir, {}, session(), 'secret')
    clearTripbuddyMarketAuth(dir, {})
    expect(existsSync(join(dir, 'registry-auth.json'))).toBe(false)
    expect(npmrc(dir)).toBe('')
    expect(patchFile(dir)).toBe('- id: ui-chat\n')
  })
})
