/** TripBuddy private plugin registry: profile pnpm configuration. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  clearTripbuddyRegistryToken, syncTripbuddyPluginRegistry, tripbuddyPluginRegistry, writeTripbuddyRegistryToken,
} from '../src/tripbuddy-plugin-registry.ts'

afterEach(() => { vi.unstubAllGlobals() })

/** A fresh profile directory with optional `.npmrc` content. */
function profile(content?: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-tripbuddy-plugin-registry-'))
  if (content !== undefined) writeFileSync(join(dir, '.npmrc'), content)
  return dir
}

const npmrc = (dir: string): string => readFileSync(join(dir, '.npmrc'), 'utf8')

describe('tripbuddyPluginRegistry', () => {
  it('defaults to the TripBuddy registry and takes an environment override', () => {
    expect(tripbuddyPluginRegistry({})).toBe('https://registry.tipsmuseum.com/')
    expect(tripbuddyPluginRegistry({ DSH_TRIPBUDDY_PLUGIN_REGISTRY: 'https://plugins.example.com/' })).toBe('https://plugins.example.com/')
    expect(tripbuddyPluginRegistry({ DSH_TRIPBUDDY_PLUGIN_REGISTRY: '' })).toBe('https://registry.tipsmuseum.com/')
    expect(tripbuddyPluginRegistry({ DSH_TRIPBUDDY_PLUGIN_REGISTRY: '  ' })).toBe('https://registry.tipsmuseum.com/')
  })
})

describe('syncTripbuddyPluginRegistry', () => {
  it('creates the .npmrc for a profile without one', () => {
    const dir = profile()
    expect(syncTripbuddyPluginRegistry(dir, {})).toBe(true)
    expect(npmrc(dir)).toBe('registry=https://registry.tipsmuseum.com/\n')
  })

  it('replaces a configured registry line and keeps other lines', () => {
    const dir = profile('registry=https://registry.npmjs.org/\nalways-auth=true\n')
    expect(syncTripbuddyPluginRegistry(dir, {})).toBe(true)
    expect(npmrc(dir)).toBe('registry=https://registry.tipsmuseum.com/\nalways-auth=true\n')
  })

  it('drops duplicate registry lines from earlier writes', () => {
    const dir = profile('registry=https://registry.npmjs.org/\nregistry=https://registry.tipsmuseum.com/\n')
    expect(syncTripbuddyPluginRegistry(dir, {})).toBe(true)
    expect(npmrc(dir)).toBe('registry=https://registry.tipsmuseum.com/\n')
  })

  it('is idempotent while the managed line is present', () => {
    const dir = profile()
    syncTripbuddyPluginRegistry(dir, {})
    const applied = npmrc(dir)
    expect(syncTripbuddyPluginRegistry(dir, {})).toBe(false)
    expect(npmrc(dir)).toBe(applied)
  })

  it('follows an environment override', () => {
    const dir = profile()
    expect(syncTripbuddyPluginRegistry(dir, { DSH_TRIPBUDDY_PLUGIN_REGISTRY: 'https://plugins.example.com/' })).toBe(true)
    expect(npmrc(dir)).toBe('registry=https://plugins.example.com/\n')
  })

  it('normalizes CRLF content while rewriting', () => {
    const dir = profile('registry=https://registry.npmjs.org/\r\nalways-auth=true\r\n')
    expect(syncTripbuddyPluginRegistry(dir, {})).toBe(true)
    expect(npmrc(dir)).toBe('registry=https://registry.tipsmuseum.com/\nalways-auth=true\n')
  })
})

describe('writeTripbuddyRegistryToken', () => {
  it('creates the token row for a profile without .npmrc', () => {
    const dir = profile()
    expect(writeTripbuddyRegistryToken(dir, {}, 'npm-token')).toBe(true)
    expect(npmrc(dir)).toBe('//registry.tipsmuseum.com/:_authToken=npm-token\n')
  })

  it('replaces an earlier token for the same registry and keeps other lines', () => {
    const dir = profile('registry=https://registry.tipsmuseum.com/\n//registry.tipsmuseum.com/:_authToken=stale\nalways-auth=true\n')
    expect(writeTripbuddyRegistryToken(dir, {}, 'npm-token')).toBe(true)
    expect(npmrc(dir)).toBe('registry=https://registry.tipsmuseum.com/\nalways-auth=true\n//registry.tipsmuseum.com/:_authToken=npm-token\n')
  })

  it('follows an environment override', () => {
    const dir = profile()
    writeTripbuddyRegistryToken(dir, { DSH_TRIPBUDDY_PLUGIN_REGISTRY: 'https://plugins.example.com/' }, 'npm-token')
    expect(npmrc(dir)).toBe('//plugins.example.com/:_authToken=npm-token\n')
  })

  it('does not touch the file when the registry is not a parsable URL', () => {
    const dir = profile('registry=https://registry.tipsmuseum.com/\n')
    expect(writeTripbuddyRegistryToken(dir, { DSH_TRIPBUDDY_PLUGIN_REGISTRY: 'not a url' }, 'npm-token')).toBe(false)
    expect(npmrc(dir)).toBe('registry=https://registry.tipsmuseum.com/\n')
  })

  it('removes the managed row through clearTripbuddyRegistryToken', () => {
    const dir = profile()
    writeTripbuddyRegistryToken(dir, {}, 'npm-token')
    expect(clearTripbuddyRegistryToken(dir, {})).toBe(true)
    expect(npmrc(dir)).toBe('')
    expect(clearTripbuddyRegistryToken(dir, {})).toBe(false)
  })
})
