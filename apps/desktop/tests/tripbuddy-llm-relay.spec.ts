/** TripBuddy relay wiring: grant fetch, credential line, and the managed provider row. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  applyTripbuddyRelaySession, clearTripbuddyRelay, clearTripbuddyRelayCredential, fetchTripbuddyRelayGrant,
  syncTripbuddyRelayPatch, TRIPBUDDY_RELAY_CREDENTIAL_REF, writeTripbuddyRelayCredential, type TripbuddyRelayGrant,
} from '../src/tripbuddy-llm-relay.ts'

afterEach(() => { vi.unstubAllGlobals() })

/** A fresh profile directory with optional patch content. */
function profile(patch?: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-tripbuddy-llm-relay-'))
  if (patch !== undefined) writeFileSync(join(dir, 'cordis.patch.yml'), patch)
  return dir
}

/** A fresh harness home with optional credentials content. */
function home(credentials?: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-tripbuddy-relay-home-'))
  if (credentials !== undefined) writeFileSync(join(dir, '.credentials.yaml'), credentials)
  return dir
}

/** One relay grant as the backend returns it. */
function grant(): TripbuddyRelayGrant {
  return {
    baseUrl: 'https://relay.tipsmuseum.com/v1',
    token: 'sk-relay-key',
    models: [
      { id: 'deepseek-v4.1-flash-1017', contextWindow: 131072, maxTokens: 65536 },
      { id: 'glm-5.3', contextWindow: 131072, maxTokens: 32768 },
    ],
  }
}

/** Stub the backend relay-key read; `data` undefined makes the call fail. */
function stubRelayKey(data: { baseUrl: string; token: string; models: unknown[] } | undefined): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async () => ({
    ok: data !== undefined,
    json: async () => (data === undefined ? { code: 500 } : { code: 0, data }),
  }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const patchFile = (dir: string): string => readFileSync(join(dir, 'cordis.patch.yml'), 'utf8')
const credentialsFile = (dir: string): string => readFileSync(join(dir, '.credentials.yaml'), 'utf8')

describe('fetchTripbuddyRelayGrant', () => {
  it('reads the backend grant and keeps capability hints', async () => {
    const fetchMock = stubRelayKey({ baseUrl: 'https://relay.tipsmuseum.com/v1', token: 'sk-key', models: [{ id: 'glm-5.3', contextWindow: 131072, maxTokens: 32768 }] })
    const loaded = await fetchTripbuddyRelayGrant('https://api.tipsmuseum.com', 'access-token')
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('https://api.tipsmuseum.com/api/v1/relay/key')
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ headers: { Authorization: 'Bearer access-token' } })
    expect(loaded).toEqual({ baseUrl: 'https://relay.tipsmuseum.com/v1', token: 'sk-key', models: [{ id: 'glm-5.3', contextWindow: 131072, maxTokens: 32768 }] })
  })

  it('returns undefined when the backend refuses, is unreachable, or lists no models', async () => {
    stubRelayKey(undefined)
    expect(await fetchTripbuddyRelayGrant('https://api.tipsmuseum.com', 'access-token')).toBeUndefined()
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down') }))
    expect(await fetchTripbuddyRelayGrant('https://api.tipsmuseum.com', 'access-token')).toBeUndefined()
    stubRelayKey({ baseUrl: 'https://relay.tipsmuseum.com/v1', token: 'sk-key', models: [] })
    expect(await fetchTripbuddyRelayGrant('https://api.tipsmuseum.com', 'access-token')).toBeUndefined()
  })

  it('defaults a malformed capability hint instead of dropping the model', async () => {
    stubRelayKey({ baseUrl: 'https://relay.tipsmuseum.com/v1', token: 'sk-key', models: [{ id: 'qwen4-max' }] })
    expect(await fetchTripbuddyRelayGrant('https://api.tipsmuseum.com', 'access-token')).toEqual({
      baseUrl: 'https://relay.tipsmuseum.com/v1', token: 'sk-key',
      models: [{ id: 'qwen4-max', contextWindow: 131072, maxTokens: 32768 }],
    })
  })
})

describe('writeTripbuddyRelayCredential', () => {
  it('creates the version-1 document when none exists', () => {
    const dir = home()
    writeTripbuddyRelayCredential(dir, 'sk-relay-key')
    expect(credentialsFile(dir)).toBe(`version: 1\nrefs:\n  ${TRIPBUDDY_RELAY_CREDENTIAL_REF}: "sk-relay-key"\n`)
  })

  it('inserts the reference under refs without touching other entries', () => {
    const dir = home('version: 1\nrefs:\n  DEEPSEEK_API_KEY: sk-old\nrecords:\n  deepseek/account: { kind: api-key }\n')
    writeTripbuddyRelayCredential(dir, 'sk-relay-key')
    expect(credentialsFile(dir)).toBe('version: 1\nrefs:\n'
      + `  ${TRIPBUDDY_RELAY_CREDENTIAL_REF}: "sk-relay-key"\n`
      + '  DEEPSEEK_API_KEY: sk-old\nrecords:\n  deepseek/account: { kind: api-key }\n')
  })

  it('replaces the stored key in place on rotation', () => {
    const dir = home('version: 1\nrefs:\n  DEEPSEEK_API_KEY: sk-old\n  TRIPBUDDY_RELAY_API_KEY: "sk-first"\n')
    writeTripbuddyRelayCredential(dir, 'sk-second')
    expect(credentialsFile(dir)).toBe('version: 1\nrefs:\n  DEEPSEEK_API_KEY: sk-old\n  TRIPBUDDY_RELAY_API_KEY: "sk-second"\n')
  })

  it('leaves a document without a refs section untouched', () => {
    const dir = home('version: 1\nrecords: {}\n')
    writeTripbuddyRelayCredential(dir, 'sk-relay-key')
    expect(credentialsFile(dir)).toBe('version: 1\nrecords: {}\n')
  })
})

describe('clearTripbuddyRelayCredential', () => {
  it('removes the reference line and keeps the rest', () => {
    const dir = home('version: 1\nrefs:\n  DEEPSEEK_API_KEY: sk-old\n  TRIPBUDDY_RELAY_API_KEY: "sk-relay-key"\n')
    clearTripbuddyRelayCredential(dir)
    expect(credentialsFile(dir)).toBe('version: 1\nrefs:\n  DEEPSEEK_API_KEY: sk-old\n')
  })

  it('is a no-op without the document', () => {
    const dir = home()
    clearTripbuddyRelayCredential(dir)
    expect(existsSync(join(dir, '.credentials.yaml'))).toBe(false)
  })
})

describe('syncTripbuddyRelayPatch', () => {
  it('appends the managed provider row with the grant models', () => {
    const dir = profile()
    expect(syncTripbuddyRelayPatch(dir, grant())).toBe(true)
    expect(patchFile(dir)).toBe('# dsh-tripbuddy:llm-relay begin (managed by the TripBuddy desktop shell; do not edit)\n'
      + '- insert:\n'
      + '    - id: llm-pi-ai-tripbuddy-relay\n'
      + '      name: "@deepseek-ai/dsh-llm-pi-ai/provider"\n'
      + '      config:\n'
      + '        provider: tripbuddy-relay\n'
      + '        displayName: TripBuddy\n'
      + '        apiKeyEnv: TRIPBUDDY_RELAY_API_KEY\n'
      + '        api: openai-completions\n'
      + '        baseURL: "https://relay.tipsmuseum.com/v1"\n'
      + '        compat:\n'
      + '          thinkingFormat: deepseek\n'
      + '        models:\n'
      + '          - id: "deepseek-v4.1-flash-1017"\n'
      + '            contextWindow: 131072\n'
      + '            maxTokens: 65536\n'
      + '          - id: "glm-5.3"\n'
      + '            contextWindow: 131072\n'
      + '            maxTokens: 32768\n'
      + '# dsh-tripbuddy:llm-relay end\n')
  })

  it('is idempotent for the same grant and rewrites a changed one', () => {
    const dir = profile()
    syncTripbuddyRelayPatch(dir, grant())
    const applied = patchFile(dir)
    expect(syncTripbuddyRelayPatch(dir, grant())).toBe(false)
    expect(patchFile(dir)).toBe(applied)
    const rotated: TripbuddyRelayGrant = { ...grant(), models: [{ id: 'kimi-k3.1-pro', contextWindow: 262144, maxTokens: 32768 }] }
    expect(syncTripbuddyRelayPatch(dir, rotated)).toBe(true)
    expect(patchFile(dir)).toContain('kimi-k3.1-pro')
    expect(patchFile(dir)).not.toContain('glm-5.3')
  })

  it('appends after foreign entries and clears back to them', () => {
    const foreign = '- insert:\n    - id: ui-chat\n'
    const dir = profile(foreign)
    expect(syncTripbuddyRelayPatch(dir, grant())).toBe(true)
    expect(patchFile(dir).startsWith(foreign)).toBe(true)
    clearTripbuddyRelay(dir, {})
    expect(patchFile(dir)).toBe(foreign)
  })

  it('leaves a non-entry-list patch untouched', () => {
    const dir = profile('enabled: true\n')
    expect(syncTripbuddyRelayPatch(dir, grant())).toBe(false)
    expect(patchFile(dir)).toBe('enabled: true\n')
  })
})

describe('applyTripbuddyRelaySession', () => {
  it('stores the credential and the patch row, reporting the patch change', async () => {
    const dir = profile()
    const relayHome = home()
    stubRelayKey({ baseUrl: 'https://relay.tipsmuseum.com/v1', token: 'sk-relay-key', models: [{ id: 'glm-5.3', contextWindow: 131072, maxTokens: 32768 }] })
    expect(await applyTripbuddyRelaySession(dir, { DSH_TRIPBUDDY_HOME: relayHome }, 'https://api.tipsmuseum.com', 'access-token')).toBe(true)
    expect(credentialsFile(relayHome)).toContain('"sk-relay-key"')
    expect(patchFile(dir)).toContain('llm-pi-ai-tripbuddy-relay')
  })

  it('changes nothing when the grant is unavailable', async () => {
    const dir = profile()
    const relayHome = home()
    stubRelayKey(undefined)
    expect(await applyTripbuddyRelaySession(dir, { DSH_TRIPBUDDY_HOME: relayHome }, 'https://api.tipsmuseum.com', 'access-token')).toBe(false)
    expect(existsSync(join(relayHome, '.credentials.yaml'))).toBe(false)
    expect(existsSync(join(dir, 'cordis.patch.yml'))).toBe(false)
  })
})

describe('clearTripbuddyRelay', () => {
  it('removes the credential and the managed row', async () => {
    const dir = profile()
    const relayHome = home()
    stubRelayKey({ baseUrl: 'https://relay.tipsmuseum.com/v1', token: 'sk-relay-key', models: [{ id: 'glm-5.3', contextWindow: 131072, maxTokens: 32768 }] })
    await applyTripbuddyRelaySession(dir, { DSH_TRIPBUDDY_HOME: relayHome }, 'https://api.tipsmuseum.com', 'access-token')
    clearTripbuddyRelay(dir, { DSH_TRIPBUDDY_HOME: relayHome })
    expect(credentialsFile(relayHome)).toBe('version: 1\nrefs:\n')
    expect(patchFile(dir)).toBe('')
  })
})
