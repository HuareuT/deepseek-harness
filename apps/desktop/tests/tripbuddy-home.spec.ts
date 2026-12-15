/** TripBuddy isolation defaults: product-private data roots. */
import { describe, expect, it } from 'vitest'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { applyTripbuddyIsolation, defaultTripbuddyHome } from '../src/tripbuddy-home.ts'

describe('applyTripbuddyIsolation', () => {
  it('defaults both roots under ~/.tripbuddy when unset', () => {
    const env: NodeJS.ProcessEnv = {}
    applyTripbuddyIsolation(env)
    expect(env.DSH_HOME).toBe(join(homedir(), '.tripbuddy'))
    expect(env.DSH_AGENTS_HOME).toBe(join(homedir(), '.tripbuddy', '.agents'))
  })

  it('ignores a machine-published DSH_HOME naming the other product', () => {
    const env: NodeJS.ProcessEnv = { DSH_HOME: 'C:\\Users\\someone\\.dsh', DSH_AGENTS_HOME: 'C:\\Users\\someone\\.agents' }
    applyTripbuddyIsolation(env)
    expect(env.DSH_HOME).toBe(defaultTripbuddyHome())
    expect(env.DSH_AGENTS_HOME).toBe(join(defaultTripbuddyHome(), '.agents'))
  })

  it('relocates through the TripBuddy-owned DSH_TRIPBUDDY_HOME', () => {
    const env: NodeJS.ProcessEnv = { DSH_TRIPBUDDY_HOME: 'D:\\tb-data', DSH_HOME: 'C:\\other\\.dsh' }
    applyTripbuddyIsolation(env)
    expect(env.DSH_HOME).toBe('D:\\tb-data')
    expect(env.DSH_AGENTS_HOME).toBe(join('D:\\tb-data', '.agents'))
  })

  it('treats a blank DSH_TRIPBUDDY_HOME as unset', () => {
    const env: NodeJS.ProcessEnv = { DSH_TRIPBUDDY_HOME: '   ' }
    applyTripbuddyIsolation(env)
    expect(env.DSH_HOME).toBe(defaultTripbuddyHome())
  })

  it('keeps an explicit TripBuddy agents root beside a relocated home', () => {
    const env: NodeJS.ProcessEnv = { DSH_TRIPBUDDY_HOME: 'D:\\tb-data', DSH_TRIPBUDDY_AGENTS_HOME: 'E:\\agents' }
    applyTripbuddyIsolation(env)
    expect(env.DSH_HOME).toBe('D:\\tb-data')
    expect(env.DSH_AGENTS_HOME).toBe('E:\\agents')
  })
})
