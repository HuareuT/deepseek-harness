// Probe the live Desktop Host's inspector: evaluate fetch inside the Host process.
import process from 'node:process'

const targets = await (await fetch('http://127.0.0.1:9230/json')).json() as Array<{ webSocketDebuggerUrl: string }>
const url = targets[0]?.webSocketDebuggerUrl
if (url === undefined) throw new Error('no inspector target')
const ws = new WebSocket(url)
let nextId = 1
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>()

async function call(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
  return await new Promise((resolve, reject) => {
    const id = nextId++
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
  })
}

ws.addEventListener('message', (event) => {
  const payload = JSON.parse(String(event.data)) as { id?: number; result?: unknown; error?: unknown }
  if (payload.id !== undefined) {
    const entry = pending.get(payload.id)
    if (entry !== undefined) {
      pending.delete(payload.id)
      if (payload.error !== undefined) entry.reject(new Error(JSON.stringify(payload.error)))
      else entry.resolve(payload.result)
    }
  }
})

await new Promise<void>((resolve, reject) => {
  ws.addEventListener('open', () => resolve())
  ws.addEventListener('error', e => reject(new Error(`ws error: ${String(e)}`)))
})

const expr = `
(async () => {
  const facts = {
    version: process.version,
    useEnvProxy: process.env.NODE_USE_ENV_PROXY,
    httpProxy: process.env.HTTP_PROXY,
    httpsProxy: process.env.HTTPS_PROXY,
    noProxy: process.env.no_proxy ?? process.env.NO_PROXY,
    globalDispatcherKind: 'unknown',
  }
  try {
    const { getGlobalDispatcher } = await import('undici')
    const d = getGlobalDispatcher()
    facts.globalDispatcherKind = d?.constructor?.name ?? String(d)
  } catch (e) { facts.globalDispatcherKind = 'undici-import-failed: ' + String(e) }
  try {
    const res = await fetch('http://127.0.0.1:3001/api/v1/market/index', { headers: { authorization: 'Bearer ping' } })
    facts.fetchStatus = res.status
    facts.fetchBodyHead = (await res.text()).slice(0, 120)
  } catch (e) {
    facts.fetchError = String(e)
    facts.fetchErrorName = e && e.name
    facts.fetchErrorCode = String(e && e.code)
    facts.fetchErrorCause = String(e && e.cause)
  }
  return JSON.stringify(facts)
})()
`

const result = await call('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }) as {
  result?: { value?: unknown }
  exceptionDetails?: unknown
}
console.log('eval result:', JSON.stringify(result, null, 2).slice(0, 3000))
ws.close()
process.exit(0)
