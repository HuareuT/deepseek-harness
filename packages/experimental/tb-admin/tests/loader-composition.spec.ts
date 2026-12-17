/** Loader-composition spec for the `tbAdmin` host service: YAML-configured boot against the session file. */
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import * as TbAdmin from '../src/index.ts'

interface Setup {
  /** Row config handed to the plugin's `Config`. */
  readonly config?: Record<string, unknown>
  /** Provide a profile context with this directory before booting. */
  readonly profileDir?: string
  /** Raw session document to store; omitted runs leave no session. */
  readonly session?: Record<string, unknown>
}

describe('tb-admin host composition', () => {
  let context: Context | undefined
  let root: string | undefined

  beforeEach(() => {
    context = undefined
    root = undefined
  })

  afterEach(async () => {
    await context?.fiber.dispose()
    context = undefined
    if (root !== undefined) await rm(root, { recursive: true, force: true })
    root = undefined
  }, 30_000)

  /** Boot the plugin through the real Loader from a YAML row, as the profile does. */
  async function boot(setup: Setup = {}): Promise<Context> {
    root ??= await realpath(await mkdtemp(join(tmpdir(), 'dsh-tb-admin-')))
    if (setup.session !== undefined) {
      await writeFile(join(root, 'registry-auth.json'), `${JSON.stringify(setup.session, null, 2)}\n`, 'utf8')
    }
    const config = { sessionFile: join(root, 'registry-auth.json'), ...setup.config }
    const configPath = join(root, 'cordis.yml')
    await writeFile(configPath, [
      "- name: 'cordis:@tripbuddy/tb-admin'",
      '  config:',
      `    ${JSON.stringify(config)}`,
    ].join('\n') + '\n', 'utf8')
    context = new Context()
    context.baseUrl = pathToFileURL(root).href + '/'
    if (setup.profileDir !== undefined) context.provide('profileContext', { dir: setup.profileDir })
    await context.plugin(Loader)
    context.loader.builtins.include = Include
    context.loader.builtins['@tripbuddy/tb-admin'] = TbAdmin
    await context.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
    await context.loader.await()
    return context
  }

  const session: Record<string, unknown> = {
    apiUrl: 'http://127.0.0.1:3001/', username: 'admin', roles: ['admin'], menus: ['users', 'roles'], isAdmin: true,
    accessToken: 'token-a', refreshToken: 'refresh-a', registry: 'https://registry.tipsmuseum.com/',
  }

  it('reports signed out when no session is stored', async () => {
    const ctx = await boot()
    expect(await ctx.tbAdmin.session()).toEqual({ signedIn: false })
  })

  it('reports signed out for an unreadable session document', async () => {
    root ??= await realpath(await mkdtemp(join(tmpdir(), 'dsh-tb-admin-')))
    await writeFile(join(root, 'registry-auth.json'), '{not json', 'utf8')
    const ctx = await boot()
    expect(await ctx.tbAdmin.session()).toEqual({ signedIn: false })
  })

  it('answers the account and the default embed URL', async () => {
    const ctx = await boot({ session })
    expect(await ctx.tbAdmin.session()).toEqual({
      signedIn: true, username: 'admin', embedUrl: 'http://localhost:5173/',
    })
  })

  it('answers the configured embed URL', async () => {
    const ctx = await boot({ session, config: { embedUrl: 'https://admin.example.com/' } })
    expect(await ctx.tbAdmin.session()).toEqual({
      signedIn: true, username: 'admin', embedUrl: 'https://admin.example.com/',
    })
  })

  it('resolves a relative session file against the profile directory', async () => {
    const profileDir = await realpath(await mkdtemp(join(tmpdir(), 'dsh-tb-profile-')))
    try {
      root = profileDir
      await writeFile(join(profileDir, 'registry-auth.json'), `${JSON.stringify(session)}\n`, 'utf8')
      const ctx = await boot({ profileDir, config: { sessionFile: 'registry-auth.json' } })
      expect(await ctx.tbAdmin.session()).toEqual({
        signedIn: true, username: 'admin', embedUrl: 'http://localhost:5173/',
      })
      expect(await readFile(join(profileDir, 'registry-auth.json'), 'utf8')).toContain('"username":"admin"')
    } finally {
      await rm(profileDir, { recursive: true, force: true })
    }
  }, 30_000)

  it('reads a v1 session file without identity lists as signed in', async () => {
    const ctx = await boot({ session: {
      apiUrl: 'http://127.0.0.1:9', username: 'legacy', accessToken: 'legacy', refreshToken: 'legacy',
    } })
    expect(await ctx.tbAdmin.session()).toEqual({
      signedIn: true, username: 'legacy', embedUrl: 'http://localhost:5173/',
    })
  })
})
