// FASTLIFE CODE gateway tests: node --test deploy/fastlife/proxy.test.mjs
// A fake DSH (same launch-token print format, token exchange, HTML, WebSocket)
// stands in for the engine; the real engine is exercised by the Docker job in CI.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import net from 'node:net'
import http from 'node:http'

const here = dirname(fileURLToPath(import.meta.url))
const PORT = 10600 + Math.floor(Math.random() * 300)
const DSH_PORT = PORT + 1000
const PW = 'correct-horse-battery-staple'
const TOKEN = 'launchTOKEN123'
const B = `http://127.0.0.1:${PORT}`
const HTTPS = { 'x-forwarded-proto': 'https' }
let gw, logs = ''

const fake = `import http from 'node:http'
const s=http.createServer((q,r)=>{const u=new URL(q.url,'http://x')
 if(u.pathname==='/'&&u.searchParams.get('token')==='${TOKEN}'){r.writeHead(303,{location:'./','set-cookie':'dsh_s=ok; Path=/; HttpOnly'});return r.end()}
 if(u.pathname==='/'&&!(q.headers.cookie||'').includes('dsh_s=ok')){r.writeHead(401);return r.end('unauthorized')}
 if(u.pathname==='/'){r.writeHead(200,{'content-type':'text/html','content-length':'87'});return r.end('<!doctype html><html><head><title>DSH Local Build</title></head><body>app</body></html>')}
 r.writeHead(200,{'content-type':'text/plain'});r.end(JSON.stringify({path:q.url,host:q.headers.host,cookie:q.headers.cookie||''}))})
s.on('upgrade',(q,sock)=>{sock.write('HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\nX-Seen-Cookie: '+(q.headers.cookie||'-')+'\\r\\n\\r\\n');sock.on('data',d=>sock.write('ECHO:'+d))})
s.listen(${DSH_PORT},'127.0.0.1',()=>console.log('Web UI: http://127.0.0.1:${DSH_PORT}/?token=${TOKEN}'))`

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fl-'))
  writeFileSync(join(dir, 'fake.mjs'), fake)
  gw = spawn(process.execPath, [join(here, 'proxy.mjs')], {
    env: { ...process.env, PORT: String(PORT), FASTLIFE_DSH_PORT: String(DSH_PORT), FASTLIFE_ACCESS_PASSWORD: PW, FASTLIFE_GATE_SECRET: 'test-secret', FASTLIFE_DSH_CMD: `node ${join(dir, 'fake.mjs')}` },
  })
  gw.stdout.on('data', d => logs += d); gw.stderr.on('data', d => logs += d)
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(B + '/__fastlife/health')).status === 200) return } catch {}
    await new Promise(r => setTimeout(r, 100))
  }
  throw new Error('gateway did not become healthy: ' + logs)
})
after(() => gw?.kill('SIGTERM'))

const login = (pw, headers = {}) => fetch(B + '/__fastlife/login', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: 'password=' + encodeURIComponent(pw) })
async function gate() { const r = await login(PW); return r.headers.get('set-cookie').match(/fastlife_gate=[^;]+/)[0] }
const raw = (path, headers) => new Promise((res, rej) => http.get({ host: '127.0.0.1', port: PORT, path, headers }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res({ status: r.statusCode, headers: r.headers, body: d })) }).on('error', rej))

// --- access control
test('unauthenticated page redirects to login', async () => {
  const r = await fetch(B + '/', { redirect: 'manual' })
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/__fastlife/login')
})
test('unauthenticated API is refused', async () => { assert.equal((await fetch(B + '/api/x')).status, 401) })
test('wrong password is refused', async () => { assert.equal((await login('nope', { 'cf-connecting-ip': '1.1.1.1' })).status, 401) })
test('empty password is refused', async () => { assert.equal((await login('', { 'cf-connecting-ip': '1.1.1.2' })).status, 401) })
test('forged gate cookie is refused', async () => {
  assert.equal((await fetch(B + '/api/x', { headers: { cookie: 'fastlife_gate=9999999999.forged' } })).status, 401)
})
test('expired gate cookie is refused even with a valid-looking signature format', async () => {
  assert.equal((await fetch(B + '/api/x', { headers: { cookie: 'fastlife_gate=1.abc' } })).status, 401)
})
test('right password hands over to the DSH launch-token entry', async () => {
  const r = await login(PW)
  assert.equal(r.status, 303)
  assert.equal(r.headers.get('location'), '/?token=' + TOKEN)
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/)
})

// --- session + cookies
test('cookies get Secure only behind HTTPS', async () => {
  assert.doesNotMatch((await login(PW)).headers.get('set-cookie'), /Secure/)
  assert.match((await login(PW, HTTPS)).headers.get('set-cookie'), /Secure/)
  const g = await gate()
  const ex = await fetch(B + '/?token=' + TOKEN, { redirect: 'manual', headers: { cookie: g, ...HTTPS } })
  assert.equal(ex.status, 303); assert.match(ex.headers.get('set-cookie'), /dsh_s=ok;.*Secure/)
  assert.match(ex.headers.get('strict-transport-security'), /max-age/)
})
test('Host is preserved and the gate cookie is not forwarded to DSH', async () => {
  const g = await gate()
  const r = await raw('/api/thing', { cookie: g + '; dsh_s=ok', host: 'fastlife.example' })
  const body = JSON.parse(r.body)
  assert.equal(body.host, 'fastlife.example'); assert.equal(body.cookie, 'dsh_s=ok'); assert.equal(body.path, '/api/thing')
})
test('session endpoint reports sign-in state', async () => {
  assert.equal((await fetch(B + '/__fastlife/session')).status, 401)
  const r = await fetch(B + '/__fastlife/session', { headers: { cookie: await gate() } })
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { signedIn: true, engineReady: true })
})
test('logout clears the gate cookie', async () => {
  const r = await fetch(B + '/__fastlife/logout', { redirect: 'manual' })
  assert.equal(r.status, 303); assert.match(r.headers.get('set-cookie'), /fastlife_gate=; .*Max-Age=0/)
})

// --- security
test('login is rate limited per client after 10 failures, even for the right password', async () => {
  const ip = { 'cf-connecting-ip': '9.9.9.9' }
  for (let i = 0; i < 10; i++) assert.equal((await login('bad' + i, ip)).status, 401)
  const r = await login(PW, ip)
  assert.equal(r.status, 429); assert.equal(r.headers.get('retry-after'), '900')
  assert.equal((await login(PW, { 'cf-connecting-ip': '8.8.8.8' })).status, 303)
})
test('oversized login body is rejected with 413', async () => {
  const r = await fetch(B + '/__fastlife/login', { method: 'POST', body: 'password=' + 'x'.repeat(10000), headers: { 'content-type': 'application/x-www-form-urlencoded' } })
  assert.equal(r.status, 413)
})
test('login page has strict security headers and escapes nothing user-controlled', async () => {
  const r = await fetch(B + '/__fastlife/login?msg=<script>alert(1)</script>')
  assert.match(r.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  assert.equal(r.headers.get('x-frame-options'), 'DENY')
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff')
  assert.doesNotMatch(await r.text(), /alert\(1\)/)
})
test('unknown gateway paths are 404, not proxied', async () => { assert.equal((await fetch(B + '/__fastlife/../etc/passwd', { redirect: 'manual' })).status, 302); assert.equal((await fetch(B + '/__fastlife/nope')).status, 404) })
test('launch token never appears in gateway logs', () => { assert.ok(!logs.includes(TOKEN)); assert.match(logs, /launch token captured/) })
test('refuses to start with a short password', async () => {
  const p = spawn(process.execPath, [join(here, 'proxy.mjs')], { env: { ...process.env, PORT: String(PORT + 2), FASTLIFE_ACCESS_PASSWORD: 'short', FASTLIFE_DSH_CMD: 'true' } })
  assert.equal(await new Promise(r => p.on('exit', r)), 1)
})

// --- identity
test('DSH HTML gets the FASTLIFE CODE identity injected', async () => {
  const r = await raw('/', { cookie: (await gate()) + '; dsh_s=ok', accept: 'text/html', 'accept-encoding': 'gzip' })
  assert.equal(r.status, 200)
  assert.match(r.body, /<title>FASTLIFE CODE<\/title>/)
  assert.match(r.body, /\/__fastlife\/brand\.css/); assert.match(r.body, /\/__fastlife\/brand\.js/)
  assert.match(r.body, /apple-mobile-web-app-title" content="FASTLIFE CODE"/)
  assert.equal(r.headers['content-length'], undefined)
})
test('expired DSH session with a valid gate replays the launch-token entry (restart recovery)', async () => {
  const r = await raw('/', { cookie: await gate(), accept: 'text/html' })
  assert.equal(r.status, 303); assert.equal(r.headers.location, '/?token=' + TOKEN)
  const api = await raw('/api/x', { cookie: await gate() })
  assert.equal(api.status, 200)
  // loop guard: a second 401 within 30 s is shown, not replayed again
  const again = await raw('/', { cookie: (await gate()) + '; fastlife_replay=1', accept: 'text/html' })
  assert.equal(again.status, 401)
})
test('brand assets and manifest are served', async () => {
  assert.equal((await fetch(B + '/__fastlife/brand.css')).status, 200)
  assert.equal((await fetch(B + '/__fastlife/brand.js')).status, 200)
  assert.equal((await (await fetch(B + '/manifest.webmanifest')).json()).name, 'FASTLIFE CODE')
})

// --- WebSocket
const ws = cookie => new Promise(res => {
  const s = net.connect(PORT, '127.0.0.1', () => { s.write(`GET /api/remote.mux HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n${cookie ? 'Cookie: ' + cookie + '\r\n' : ''}\r\n`); setTimeout(() => s.write('ping'), 200) })
  let d = ''; s.on('data', c => { d += c; if (d.includes('ECHO:ping') || d.includes('401')) { s.destroy(); res(d) } }); setTimeout(() => { s.destroy(); res(d) }, 2000)
})
test('WebSocket upgrade is forwarded when signed in, without the gate cookie', async () => {
  const d = await ws((await gate()) + '; dsh_s=ok')
  assert.match(d, /101 Switching/); assert.match(d, /ECHO:ping/)
  assert.match(d, /X-Seen-Cookie: dsh_s=ok\r\n/)
})
test('WebSocket upgrade is refused when not signed in', async () => { assert.match(await ws(), /401/) })
