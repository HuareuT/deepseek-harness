// Login through the welcome window via CDP, then drive the workspace UI.
import process from 'node:process'

async function pageWs(substring: string): Promise<string> {
  const pages = await (await fetch('http://127.0.0.1:9222/json')).json() as Array<{ type: string; url: string; webSocketDebuggerUrl: string }>
  const page = pages.find(p => p.type === 'page' && p.url.includes(substring))
  if (page === undefined) throw new Error(`no page matching ${substring}`)
  return page.webSocketDebuggerUrl
}

async function evalOn(wsUrl: string, expression: string): Promise<unknown> {
  const ws = new WebSocket(wsUrl)
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve())
    ws.addEventListener('error', e => reject(new Error(`ws error: ${String(e)}`)))
  })
  const result = await new Promise<unknown>((resolve, reject) => {
    ws.addEventListener('message', (event) => {
      const payload = JSON.parse(String(event.data)) as {
        id?: number
        result?: { result?: { value?: unknown }; exceptionDetails?: unknown }
        error?: unknown
      }
      if (payload.id !== 1) return
      if (payload.error !== undefined) reject(new Error(JSON.stringify(payload.error)))
      else if (payload.result?.exceptionDetails !== undefined) reject(new Error(JSON.stringify(payload.result.exceptionDetails)))
      else resolve(payload.result?.result?.value)
    })
    ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }))
  })
  ws.close()
  return result
}

const command = process.argv[2] ?? 'login'
const username = process.argv[3] ?? 'admin'
const password = process.argv[4]
if (password === undefined) throw new Error('usage: probe-desktop-ui.ts <login|eval> <username> <password> [expr] [target]')

if (command === 'login') {
  const wsUrl = await pageWs('welcome.html')
  const expr = `
(() => {
  const user = document.querySelector('#credentials-username')
  const pass = document.querySelector('#credentials-password')
  if (!(user instanceof HTMLInputElement) || !(pass instanceof HTMLInputElement)) return 'inputs-not-found'
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
  setter?.call(user, ${JSON.stringify(username)})
  user.dispatchEvent(new Event('input', { bubbles: true }))
  setter?.call(pass, ${JSON.stringify(password)})
  pass.dispatchEvent(new Event('input', { bubbles: true }))
  const button = document.querySelector('#sign-in')
  if (!(button instanceof HTMLButtonElement)) return 'button-not-found'
  button.click()
  return 'submitted'
})()
`
  console.log(await evalOn(wsUrl, expr))
  await new Promise(resolve => setTimeout(resolve, 4000))
  const pages = await (await fetch('http://127.0.0.1:9222/json')).json() as Array<{ type: string; url: string; title: string }>
  console.log(JSON.stringify(pages.filter(p => p.type === 'page').map(p => ({ title: p.title, url: p.url.slice(0, 60) }))))
}
else if (command === 'eval') {
  const target = process.argv[5] ?? 'app/'
  const wsUrl = await pageWs(target)
  console.log(JSON.stringify(await evalOn(wsUrl, process.argv[3] ?? 'document.title')))
}
