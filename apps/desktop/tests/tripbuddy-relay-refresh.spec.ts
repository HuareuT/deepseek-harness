/** Companion relay-grant refresh: periodic apply, overlap skipping, and stop semantics. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { startTripbuddyRelayRefresh, TRIPBUDDY_RELAY_REFRESH_INTERVAL_MS } from '../src/tripbuddy-relay-refresh.ts'

afterEach(() => { vi.useRealTimers() })

/** Options recording every apply call; `token` undefined models a dead session. */
function options(overrides: Partial<{
  token: string | undefined
  applyMs: number
  applyResult: boolean
  applyError: Error | undefined
}> = {}): { accessToken: ReturnType<typeof vi.fn>; apply: ReturnType<typeof vi.fn> } {
  const token = 'token' in overrides ? overrides.token : 'token'
  return {
    accessToken: vi.fn(async () => token),
    apply: vi.fn(async () => {
      if (overrides.applyMs !== undefined) await new Promise(resolve => setTimeout(resolve, overrides.applyMs))
      if (overrides.applyError !== undefined) throw overrides.applyError
      return overrides.applyResult ?? false
    }),
  }
}

describe('startTripbuddyRelayRefresh', () => {
  it('exposes a fifteen-minute default interval', () => {
    expect(TRIPBUDDY_RELAY_REFRESH_INTERVAL_MS).toBe(15 * 60_000)
  })

  it('applies the grant on each interval tick', async () => {
    vi.useFakeTimers()
    const opts = options()
    const stop = startTripbuddyRelayRefresh({ intervalMs: 1_000, ...opts })
    await vi.advanceTimersByTimeAsync(1_000)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(opts.accessToken).toHaveBeenCalledTimes(2)
    expect(opts.apply).toHaveBeenNthCalledWith(1, 'token')
    expect(opts.apply).toHaveBeenNthCalledWith(2, 'token')
    stop()
  })

  it('skips a tick that would overlap a still-running apply', async () => {
    vi.useFakeTimers()
    const opts = options({ applyMs: 3_000 })
    const stop = startTripbuddyRelayRefresh({ intervalMs: 1_000, ...opts })
    await vi.advanceTimersByTimeAsync(2_000)
    expect(opts.apply).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(4_000)
    expect(opts.apply).toHaveBeenCalledTimes(2)
    stop()
  })

  it('skips applying when the session stops validating', async () => {
    vi.useFakeTimers()
    const opts = options({ token: undefined })
    const stop = startTripbuddyRelayRefresh({ intervalMs: 1_000, ...opts })
    await vi.advanceTimersByTimeAsync(1_000)
    expect(opts.apply).not.toHaveBeenCalled()
    stop()
  })

  it('keeps ticking after an apply failure', async () => {
    vi.useFakeTimers()
    const opts = options({ applyError: new Error('backend down') })
    const stop = startTripbuddyRelayRefresh({ intervalMs: 1_000, ...opts })
    await vi.advanceTimersByTimeAsync(1_000)
    await vi.advanceTimersByTimeAsync(1_000)
    expect(opts.apply).toHaveBeenCalledTimes(2)
    stop()
  })

  it('stops ticking and is safe to stop twice', async () => {
    vi.useFakeTimers()
    const opts = options()
    const stop = startTripbuddyRelayRefresh({ intervalMs: 1_000, ...opts })
    stop()
    stop()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(opts.apply).not.toHaveBeenCalled()
  })
})
