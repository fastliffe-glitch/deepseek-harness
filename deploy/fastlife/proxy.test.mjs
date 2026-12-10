// FASTLIFE CODE gateway tests: node --test deploy/fastlife/proxy.test.mjs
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
let gw, logs = ''

const fake = `import http from 'node:http'
const s=http.createServer((q,r)=>{const u=new URL(q.url,'http://x')
 if(u.pathname==='/'&&u.searchParams.get('token')==='${TOKEN}'){r.writeHead(303,{location:'./','set-cookie':'dsh_s=ok; Path=/; HttpOnly'});return r.end()}
 r.writeHead(200,{'content-type':'text/plain'});r.end(JSON.stringify({path:q.url,host:q.headers.host,cookie:q.headers.cookie||''}))})
s.on('upgrade',(q,sock)=>{sock.write('HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\n\\r\\n');sock.on('data',d=>sock.write('ECHO:'+d))})
s.listen(${DSH_PORT},'127.0.0.1',()=>console.log('Web UI: http://127.0.0.1:${DSH_PORT}/?token=${TOKEN}'))`

before(async () => {
  const dir = mkdtempSync(join(tmpdir(), 'fl-'))
  writeFileSync(join(dir, 'fake.mjs'), fake)
  gw = spawn(process.execPath, [join(here, 'proxy.mjs')], {
    env: { ...process.env, PORT: String(PORT), FASTLIFE_DSH_PORT: String(DSH_PORT), FASTLIFE_ACCESS_PASSWORD: PW, FASTLIFE_DSH_CMD: `node ${join(dir, 'fake.mjs')}` },
  })
  gw.stdout.on('data', d => logs += d); gw.stderr.on('data', d => logs += d)
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(B + '/__fastlife/health')).status === 200) return } catch {}
    await new Promise(r => setTimeout(r, 100))
  }
  throw new Error('gateway did not become healthy: ' + logs)
})
after(() => gw?.kill('SIGTERM'))

const login = pw => fetch(B + '/__fastlife/login', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=' + encodeURIComponent(pw) })
async function gate() { const r = await login(PW); return r.headers.get('set-cookie').match(/fastlife_gate=[^;]+/)[0] }

test('unauthenticated page redirects to login', async () => {
  const r = await fetch(B + '/', { redirect: 'manual' })
  assert.equal(r.status, 302); assert.equal(r.headers.get('location'), '/__fastlife/login')
})
test('unauthenticated API is refused', async () => { assert.equal((await fetch(B + '/api/x')).status, 401) })
test('wrong password is refused', async () => { assert.equal((await login('nope')).status, 401) })
test('right password hands over to the DSH launch-token entry', async () => {
  const r = await login(PW)
  assert.equal(r.status, 303)
  assert.equal(r.headers.get('location'), '/?token=' + TOKEN)
  assert.match(r.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Lax/)
})
test('DSH cookie gets Secure, Host is preserved, gate cookie is not forwarded', async () => {
  const g = await gate()
  const ex = await fetch(B + '/?token=' + TOKEN, { redirect: 'manual', headers: { cookie: g } })
  assert.equal(ex.status, 303); assert.match(ex.headers.get('set-cookie'), /dsh_s=ok;.*Secure/)
  const body = await new Promise((res, rej) => http.get({ host: '127.0.0.1', port: PORT, path: '/api/thing', headers: { cookie: g + '; dsh_s=ok', host: 'fastlife.example' } }, r => { let d = ''; r.on('data', c => d += c); r.on('end', () => res(JSON.parse(d))) }).on('error', rej))
  assert.equal(body.host, 'fastlife.example'); assert.equal(body.cookie, 'dsh_s=ok'); assert.equal(body.path, '/api/thing')
})
test('forged gate cookie is refused', async () => {
  assert.equal((await fetch(B + '/api/x', { headers: { cookie: 'fastlife_gate=9999999999.forged' } })).status, 401)
})
const ws = cookie => new Promise(res => {
  const s = net.connect(PORT, '127.0.0.1', () => { s.write(`GET /api/remote.mux HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n${cookie ? 'Cookie: ' + cookie + '\r\n' : ''}\r\n`); setTimeout(() => s.write('ping'), 200) })
  let d = ''; s.on('data', c => { d += c; if (d.includes('ECHO:ping') || d.includes('401')) { s.destroy(); res(d) } }); setTimeout(() => { s.destroy(); res(d) }, 2000)
})
test('WebSocket upgrade is forwarded when signed in', async () => { const d = await ws(await gate()); assert.match(d, /101 Switching/); assert.match(d, /ECHO:ping/) })
test('WebSocket upgrade is refused when not signed in', async () => { assert.match(await ws(), /401/) })
test('launch token never appears in gateway logs', () => { assert.ok(!logs.includes(TOKEN)); assert.match(logs, /launch token captured/) })
test('refuses to start with a short password', async () => {
  const p = spawn(process.execPath, [join(here, 'proxy.mjs')], { env: { ...process.env, PORT: String(PORT + 2), FASTLIFE_ACCESS_PASSWORD: 'short', FASTLIFE_DSH_CMD: 'true' } })
  assert.equal(await new Promise(r => p.on('exit', r)), 1)
})
