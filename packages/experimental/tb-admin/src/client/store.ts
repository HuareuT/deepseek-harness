/**
 * Client store for the TripBuddy admin panel: one snapshot of the session and
 * an `ensure` that loads it once per mount.
 */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type {} from '@tripbuddy/tb-admin/remote'
import type { TbAdminSession } from '../types.ts'

/** The panel's loaded state. */
export interface TbAdminState {
  /** Panel data states: before first load, while loading, and after a failed load. */
  readonly status: 'idle' | 'loading' | 'ready' | 'error'
  readonly error: string | undefined
  readonly session: TbAdminSession | undefined
}

const INITIAL: TbAdminState = Object.freeze({ status: 'idle', error: undefined, session: undefined })

/** Unwrap one Remote answer into a value or its refusal message. */
function unwrap<T>(answer: RemoteResult<T>): { readonly value: T | undefined; readonly error: string | undefined } {
  return answer.ok ? { value: answer.value, error: undefined } : { value: undefined, error: answer.error.message }
}

/**
 * The admin panel's state holder. `ensure` loads the session once per mount;
 * `refresh` reloads it on demand; a connection reset returns the panel to its
 * unloaded state.
 */
export class TbAdminStore {
  /** The snapshot source the panel subscribes to; `INITIAL` before the first load. */
  readonly store = createSnapshotStore(INITIAL)
  private generation = 0
  private inFlight: Promise<void> | undefined

  constructor(private readonly ctx: Context) {
    ctx.effect(() => ctx.on('connection/reset', () => {
      this.generation++
      this.inFlight = undefined
      this.store.set(INITIAL)
    }), 'tb-admin: connection reset')
  }

  /** Load the session when not loaded yet. */
  ensure(): void {
    if (this.store.getSnapshot().status === 'idle') void this.load()
  }

  /** Reload the session now. */
  refresh(): void {
    void this.load()
  }

  private async load(): Promise<void> {
    if (this.inFlight !== undefined) await this.inFlight
    const generation = ++this.generation
    const previous = this.store.getSnapshot()
    this.store.set({ ...previous, status: previous.status === 'ready' ? 'ready' : 'loading' })
    const run = (async () => {
      const answer = unwrap(await this.ctx.remote.tbAdmin.session())
      if (generation !== this.generation) return
      if (answer.value === undefined) {
        this.store.set({ ...INITIAL, status: 'error', error: answer.error })
        return
      }
      this.store.set({ status: 'ready', error: undefined, session: answer.value })
    })().finally(() => { if (this.generation === generation) this.inFlight = undefined })
    this.inFlight = run
    await run
  }
}
