/** Reproduce the plugin-market host index fetch against the local backend. */
import { authorizationOf, readMarketAuth } from '../../../packages/boot/plugin-market/src/market-auth.ts'

const path = 'C:\\Users\\Admin\\.tripbuddy\\profiles\\desktop\\registry-auth.json'
const url = 'http://127.0.0.1:3001/api/v1/market/index'
const auth = await readMarketAuth(path, url)
console.log('auth:', auth === undefined ? 'NONE' : `${auth.username}/${auth.roles.join(',')} token=${auth.accessToken.slice(0, 12)}...`)
try {
  const response = await fetch(url, { redirect: 'error', headers: { accept: 'application/json', ...authorizationOf(auth) } })
  console.log('status:', response.status, 'type:', response.headers.get('content-type'), 'length:', response.headers.get('content-length'))
  const body = await response.arrayBuffer()
  console.log('bytes:', body.byteLength)
  const text = new TextDecoder().decode(body)
  console.log('format:', JSON.parse(text).format, 'plugins:', JSON.parse(text).plugins.length)
} catch (error) {
  console.log('fetch threw:', error)
}
