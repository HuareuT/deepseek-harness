import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authorizationOf, readMarketAuth, refreshMarketAuth } from '../src/market-auth.ts'

const API = 'https://api.example'
const SESSION = {
  apiUrl: API, registry: 'https://registry.example', username: 'ada',
  roles: ['auditor'], menus: ['users'], isAdmin: false,
  accessToken: 'T1', refreshToken: 'R1',
}

let dir: string
let path: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'market-auth-'))
  path = join(dir, 'registry-auth.json')
  await writeFile(path, `${JSON.stringify(SESSION)}\n`, 'utf8')
})

afterEach(async () => {
  vi.unstubAllGlobals()
  try {
    await rm(dir, { recursive: true, force: true })
  } catch {
    // The platform may already have removed the directory; nothing to clean up.
  }
})

describe('readMarketAuth', () => {
  it('reads a stored session for an index URL on the session API origin', async () => {
    await expect(readMarketAuth(path, `${API}/index.json`)).resolves.toEqual(SESSION)
  })

  it('leaves foreign origins anonymous', async () => {
    await expect(readMarketAuth(path, 'https://market.example/index.json')).resolves.toBeUndefined()
  })

  it('leaves a missing, unreadable, or malformed session file anonymous', async () => {
    await expect(readMarketAuth(join(dir, 'absent.json'), `${API}/index.json`)).resolves.toBeUndefined()
    await writeFile(path, 'not json', 'utf8')
    await expect(readMarketAuth(path, `${API}/index.json`)).resolves.toBeUndefined()
    await writeFile(path, JSON.stringify({ apiUrl: '', registry: 'r', username: 'u', accessToken: 'a', refreshToken: 'r' }), 'utf8')
    await expect(readMarketAuth(path, `${API}/index.json`)).resolves.toBeUndefined()
  })

  it('accepts a session without list fields and rejects non-string lists', async () => {
    await writeFile(path, JSON.stringify({ apiUrl: API, registry: 'r', username: 'u', accessToken: 'a', refreshToken: 'r' }), 'utf8')
    await expect(readMarketAuth(path, `${API}/index.json`)).resolves.toMatchObject({ username: 'u', roles: [], menus: [], isAdmin: false })
    await writeFile(path, JSON.stringify({ ...SESSION, menus: 'users' }), 'utf8')
    await expect(readMarketAuth(path, `${API}/index.json`)).resolves.toBeUndefined()
  })
})

describe('authorizationOf', () => {
  it('carries the access token, or nothing when anonymous', () => {
    expect(authorizationOf(SESSION)).toEqual({ authorization: 'Bearer T1' })
    expect(authorizationOf(undefined)).toEqual({})
  })
})

describe('refreshMarketAuth', () => {
  it('exchanges the refresh token, updates the identity lists, and rewrites the session file', async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response(JSON.stringify({
      code: 0, data: {
        accessToken: 'T2', refreshToken: 'R2',
        user: { roles: ['admin'], menus: ['users', 'roles'], isAdmin: true },
      },
    }), { headers: { 'content-type': 'application/json' } })))
    vi.stubGlobal('fetch', fetch)
    const next = await refreshMarketAuth(path, SESSION, AbortSignal.timeout(5000))
    expect(next).toMatchObject({ accessToken: 'T2', refreshToken: 'R2', roles: ['admin'], menus: ['users', 'roles'], isAdmin: true, username: 'ada' })
    expect(fetch).toHaveBeenCalledWith(new URL('/api/auth/refresh', API), expect.objectContaining({ method: 'POST' }))
    expect(JSON.parse(await readFile(path, 'utf8'))).toMatchObject({ accessToken: 'T2', refreshToken: 'R2' })
  })

  it('keeps the stored lists when the response omits them', async () => {
    const fetch = vi.fn(() => Promise.resolve(new Response(JSON.stringify({
      code: 0, data: { accessToken: 'T2', refreshToken: 'R2' },
    }), { headers: { 'content-type': 'application/json' } })))
    vi.stubGlobal('fetch', fetch)
    const next = await refreshMarketAuth(path, SESSION, AbortSignal.timeout(5000))
    expect(next).toMatchObject({ roles: ['auditor'], menus: ['users'], isAdmin: false })
  })

  it('rejects a refused refresh, a network failure, and an unchanged pair', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response('no', { status: 401 }))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: 0, data: { accessToken: 'T1', refreshToken: 'R1' } }))))
    const signal = AbortSignal.timeout(5000)
    await expect(refreshMarketAuth(path, SESSION, signal)).resolves.toBeUndefined()
    await expect(refreshMarketAuth(path, SESSION, signal)).resolves.toBeUndefined()
    await expect(refreshMarketAuth(path, SESSION, signal)).resolves.toBeUndefined()
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(SESSION)
  })
})
