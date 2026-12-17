/** Browser-authorization login machine: start, poll, settle, restore, and persistence. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearTripbuddyCredentials, createTripbuddyDesktopLogin, tripbuddyAuthUrl, tripbuddyCredentialsPath, writeTripbuddyCredentials, type TripbuddyLoginSession } from '../src/tripbuddy-desktop-login.ts'

const root = mkdtempSync(join(tmpdir(), 'tripbuddy-login-'))
const credentialsPath = join(root, 'tripbuddy-credentials.json')
const opened: string[] = []
const committed: TripbuddyLoginSession[] = []
const machines: ReturnType<typeof createTripbuddyDesktopLogin>[] = []

const fetchLog: { input: string; init: RequestInit | undefined }[] = []
let responses: { match: (input: string) => boolean; response: () => Response | Promise<Response> }[] = []

function respond(match: (input: string) => boolean, body: unknown, status = 200): void {
  responses.unshift({ match, response: () => Response.json({ code: 0, data: typeof body === 'function' ? (body as () => unknown)() : body }, { status }) })
}
function respondRaw(match: (input: string) => boolean, body: unknown, status: number): void {
  responses.unshift({ match, response: () => Response.json(body, { status }) })
}

const fetchMock = vi.fn(async (input: string | URL, init?: RequestInit) => {
  const url = String(input)
  fetchLog.push({ input: url, init })
  const entry = responses.find(item => item.match(url))
  if (entry === undefined) throw new Error(`unexpected fetch: ${url}`)
  return entry.response()
})

function login() {
  const machine = createTripbuddyDesktopLogin({
    apiUrl: () => 'http://backend.test',
    credentialsPath: () => credentialsPath,
    openExternal: async (url) => { opened.push(url) },
    commit: async (session) => { committed.push(session) },
  })
  machines.push(machine)
  return machine
}

const completedPoll = { status: 'completed', registryToken: 'npm-token', accessToken: 'at-1', refreshToken: 'rt-1',
  user: { id: 7, username: 'admin', displayName: 'Admin', roles: [{ code: 'admin', name: 'Admin' }], menus: ['user-management'], isAdmin: true } }

beforeEach(() => {
  fetchLog.length = 0
  responses = []
  opened.length = 0
  committed.length = 0
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => { vi.unstubAllGlobals() })

afterEach(async () => {
  // Settle leaked poll loops so they cannot consume a later test's responses.
  for (const machine of machines) {
    const attempt = machine.view().attempt
    if (attempt !== null) await machine.cancel(attempt.id)
  }
  machines.length = 0
})

afterAll(() => { rmSync(root, { recursive: true, force: true }) })

describe('tripbuddy desktop login machine', () => {
  it('resolves the backend URL from the environment override', () => {
    expect(tripbuddyAuthUrl({})).toBe('https://api.tipsmuseum.com')
    expect(tripbuddyAuthUrl({ DSH_TRIPBUDDY_AUTH_URL: ' http://127.0.0.1:3001/ ' })).toBe('http://127.0.0.1:3001')
  })

  it('places the credentials file inside the user-data directory', () => {
    expect(tripbuddyCredentialsPath('/user-data')).toBe(join('/user-data', 'tripbuddy-credentials.json'))
  })

  it('starts an attempt, opens the browser, and reports the waiting view', async () => {
    respond(url => url.endsWith('/api/auth/desktop/start'), { requestId: 'req-1', secret: 's3cret' })
    respond(url => url.includes('/api/auth/desktop/poll'), { status: 'waiting' })
    const machine = login()
    const view = await machine.start()
    expect(view.status).toBe('signed-out')
    expect(view.attempt?.phase).toBe('waiting-browser')
    expect(view.attempt?.authorizeUrl).toBe('http://backend.test/api/auth/desktop/authorize?requestId=req-1&secret=s3cret')
    expect(opened).toEqual([view.attempt!.authorizeUrl!])
    expect(fetchLog[0]!.input).toBe('http://backend.test/api/auth/desktop/start')
  })

  it('returns the live attempt unchanged from a repeated start', async () => {
    respond(url => url.endsWith('/api/auth/desktop/start'), { requestId: 'req-1', secret: 's3cret' })
    respond(url => url.includes('/api/auth/desktop/poll'), { status: 'waiting' })
    const machine = login()
    const first = await machine.start()
    const second = await machine.start()
    expect(second.attempt?.id).toBe(first.attempt?.id)
    expect(fetchLog.filter(item => item.input.endsWith('/api/auth/desktop/start'))).toHaveLength(1)
  })

  it('settles failed when the start request is unreachable', async () => {
    responses = []
    const machine = login()
    const view = await machine.start()
    expect(view.attempt?.phase).toBe('failed')
    expect(machine.authorizeUrl(view.attempt!.id)).toBeUndefined()
    expect(opened).toEqual([])
  })

  it('settles failed when the backend rejects the envelope', async () => {
    respondRaw(() => true, { code: 401, data: null }, 401)
    const machine = login()
    const view = await machine.start()
    expect(view.attempt?.phase).toBe('failed')
  })

  it('commits the session and reports credential-stored after completion', { timeout: 10_000 }, async () => {
    respond(url => url.endsWith('/api/auth/desktop/start'), { requestId: 'req-1', secret: 's3cret' })
    let polls = 0
    respond(url => url.includes('/api/auth/desktop/poll'), () => { polls++; return polls === 1 ? { status: 'waiting' } : completedPoll })
    const machine = login()
    const views: string[] = []
    machine.onChange(view => views.push(`${view.status}:${view.attempt === null ? 'null' : view.attempt.phase}`))
    const view = await machine.start()
    await vi.waitFor(() => { expect(committed).toHaveLength(1) }, { timeout: 8_000 })
    expect(committed[0]).toMatchObject({ userId: 7, username: 'admin', isAdmin: true, registryToken: 'npm-token', accessToken: 'at-1', refreshToken: 'rt-1' })
    await vi.waitFor(() => { expect(views).toContain('credential-stored:succeeded') }, { timeout: 8_000 })
    expect(machine.view().status).toBe('credential-stored')
    expect(view.attempt?.phase).toBe('waiting-browser')
  })

  it('settles failed when committing the session throws', { timeout: 10_000 }, async () => {
    respond(url => url.endsWith('/api/auth/desktop/start'), { requestId: 'req-1', secret: 's3cret' })
    respond(url => url.includes('/api/auth/desktop/poll'), completedPoll)
    const machine = createTripbuddyDesktopLogin({
      apiUrl: () => 'http://backend.test',
      credentialsPath: () => credentialsPath,
      openExternal: async () => {},
      commit: async () => { throw new Error('disk full') },
    })
    await machine.start()
    await vi.waitFor(() => { expect(machine.view().attempt?.phase).toBe('failed') }, { timeout: 8_000 })
    expect(machine.view().status).toBe('signed-out')
  })

  it('expires the attempt when the backend reports expiry', { timeout: 10_000 }, async () => {
    respond(url => url.endsWith('/api/auth/desktop/start'), { requestId: 'req-1', secret: 's3cret' })
    respond(url => url.includes('/api/auth/desktop/poll'), { status: 'expired' })
    const machine = login()
    await machine.start()
    await vi.waitFor(() => { expect(machine.view().attempt?.phase).toBe('expired') }, { timeout: 8_000 })
  })

  it('cancels a waiting attempt and clears the view', async () => {
    respond(url => url.endsWith('/api/auth/desktop/start'), { requestId: 'req-1', secret: 's3cret' })
    respond(url => url.includes('/api/auth/desktop/poll'), { status: 'waiting' })
    const machine = login()
    const view = await machine.start()
    const after = await machine.cancel(view.attempt!.id)
    expect(after.attempt).toBeNull()
    expect(machine.view().attempt).toBeNull()
    await machine.cancel('unknown-id')
    expect(machine.view().attempt).toBeNull()
  })

  it('releases the poll subscription on cancel', { timeout: 10_000 }, async () => {
    respond(url => url.endsWith('/api/auth/desktop/start'), { requestId: 'req-1', secret: 's3cret' })
    let polls = 0
    respond(url => url.includes('/api/auth/desktop/poll'), () => { polls++; return { status: 'waiting' } })
    const machine = login()
    const view = await machine.start()
    await vi.waitFor(() => { expect(polls).toBeGreaterThan(0) }, { timeout: 8_000 })
    await machine.cancel(view.attempt!.id)
    const seen = polls
    await new Promise((resolve) => { setTimeout(resolve, 20) })
    expect(polls).toBe(seen)
  })

  it('starts a new attempt after a failed one', async () => {
    respond(url => url.endsWith('/api/auth/desktop/start'), () => { throw new Error('offline') })
    const machine = login()
    expect((await machine.start()).attempt?.phase).toBe('failed')
    respond(url => url.endsWith('/api/auth/desktop/start'), { requestId: 'req-2', secret: 's3cret' })
    respond(url => url.includes('/api/auth/desktop/poll'), { status: 'waiting' })
    const second = await machine.start()
    expect(second.attempt?.phase).toBe('waiting-browser')
    expect(second.attempt?.authorizeUrl).toContain('req-2')
  })
})

describe('tripbuddy credential persistence', () => {
  it('round-trips the stored credentials', async () => {
    await writeTripbuddyCredentials(credentialsPath, {
      apiUrl: 'http://backend.test', userId: 7, username: 'admin', displayName: 'Admin', refreshToken: 'rt-1',
      roles: [{ code: 'admin', name: 'Admin' }], menus: ['user-management'], isAdmin: true,
    })
    expect(JSON.parse(readFileSync(credentialsPath, 'utf8'))).toMatchObject({ userId: 7, username: 'admin', refreshToken: 'rt-1' })
    await clearTripbuddyCredentials(credentialsPath)
    expect(() => readFileSync(credentialsPath, 'utf8')).toThrow()
  })

  it('restores a session from a stored credential after refresh', async () => {
    await writeTripbuddyCredentials(credentialsPath, {
      apiUrl: 'http://backend.test/', userId: 7, username: 'admin', displayName: 'Admin', refreshToken: 'rt-1',
      roles: [{ code: 'admin', name: 'Admin' }], menus: ['user-management'], isAdmin: true,
    })
    respond(url => url.endsWith('/api/auth/refresh'), { accessToken: 'at-2', refreshToken: 'rt-2',
      user: { id: 7, username: 'admin', displayName: 'Admin', roles: [{ code: 'admin', name: 'Admin' }], menus: ['user-management'], isAdmin: true } })
    const machine = login()
    const session = await machine.restore()
    expect(session).toMatchObject({ userId: 7, accessToken: 'at-2', refreshToken: 'rt-2', isAdmin: true, registryToken: undefined })
    expect(fetchLog[0]!.input).toBe('http://backend.test/api/auth/refresh')
    expect(fetchLog[0]!.init?.body).toBe(JSON.stringify({ refreshToken: 'rt-1' }))
  })

  it('returns undefined when no credentials exist or the refresh is rejected', async () => {
    const machine = login()
    await expect(machine.restore()).resolves.toBeUndefined()
    writeFileSync(credentialsPath, 'not json')
    await expect(machine.restore()).resolves.toBeUndefined()
    writeFileSync(credentialsPath, JSON.stringify({ apiUrl: 'http://backend.test', refreshToken: 'rt-1' }))
    respondRaw(url => url.endsWith('/api/auth/refresh'), { code: 401, data: null }, 401)
    await expect(machine.restore()).resolves.toBeUndefined()
  })
})
