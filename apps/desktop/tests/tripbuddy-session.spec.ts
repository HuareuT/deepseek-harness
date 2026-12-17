/** TripBuddy session store: the identity one application run remembers between login and sign-out. */
import { describe, expect, it } from 'vitest'
import { createTripbuddySessionStore } from '../src/tripbuddy-session.ts'

const ADMIN = { username: 'zhangsan', roles: [{ code: 'admin', name: '管理员' }], menus: ['users', 'roles'], isAdmin: true }
const TESTER = { username: 'lisi', roles: [{ code: 'tester', name: '测试' }], menus: [], isAdmin: false }

describe('createTripbuddySessionStore', () => {
  it('reports no identity before any login', () => {
    expect(createTripbuddySessionStore().get()).toBeUndefined()
  })

  it('remembers the identity an accepted login reported', () => {
    const store = createTripbuddySessionStore()
    store.remember(ADMIN)
    expect(store.get()).toEqual(ADMIN)
  })

  it('keeps the last accepted login when another one follows', () => {
    const store = createTripbuddySessionStore()
    store.remember({ username: 'zhangsan', roles: [], menus: [], isAdmin: false })
    store.remember(TESTER)
    expect(store.get()).toEqual(TESTER)
  })

  it('clears the identity on sign-out and accepts a later login again', () => {
    const store = createTripbuddySessionStore()
    store.remember(ADMIN)
    store.clear()
    expect(store.get()).toBeUndefined()
    store.remember(TESTER)
    expect(store.get()).toEqual(TESTER)
  })

  it('isolates concurrent application runs', () => {
    const first = createTripbuddySessionStore()
    const second = createTripbuddySessionStore()
    first.remember(ADMIN)
    expect(second.get()).toBeUndefined()
  })
})
