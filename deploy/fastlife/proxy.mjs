// FASTLIFE CODE — gateway in front of the original DeepSeek Harness Web UI.
// Why: `dsh web` deliberately refuses wildcard binds (0.0.0.0), but Render
// requires 0.0.0.0:$PORT. DSH stays on 127.0.0.1 unchanged; this gateway is
// the only public listener. It adds a password gate, then hands the browser
// the DSH launch-token entry so DSH signs its own 30-day session cookie.
// Zero dependencies (node:http, node:net, node:crypto, node:child_process).
import http from 'node:http'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const PORT = Number(process.env.PORT || 10000)
const DSH_PORT = Number(process.env.FASTLIFE_DSH_PORT || 3080)
const PASSWORD = process.env.FASTLIFE_ACCESS_PASSWORD || ''
const COOKIE = 'fastlife_gate'
const MAX_AGE = 60 * 60 * 24 * 30
const SECRET = process.env.FASTLIFE_GATE_SECRET || randomBytes(32).toString('hex')
const DSH_CMD = process.env.FASTLIFE_DSH_CMD // e.g. "node apps/cli/lib/bin.js web"

if (PASSWORD.length < 12) {
  console.error('[fastlife] FASTLIFE_ACCESS_PASSWORD must be set (>= 12 chars). Refusing to start.')
  process.exit(1)
}

let launchToken = null
let dshReady = false

// ---- start the original DSH engine as a child process ----------------------
function startDsh() {
  if (!DSH_CMD) { console.error('[fastlife] FASTLIFE_DSH_CMD missing'); process.exit(1) }
  const child = spawn('/bin/sh', ['-c', DSH_CMD], { stdio: ['ignore', 'pipe', 'pipe'], env: process.env })
  const scan = (buf, out) => {
    for (const line of buf.toString().split('\n')) {
      const m = line.match(/https?:\/\/\S*[?&]token=([^&\s]+)/)
      if (m) { launchToken = decodeURIComponent(m[1]); dshReady = true; out.write('[fastlife] DSH ready (launch token captured, not printed)\n'); continue }
      if (line) out.write(line + '\n')
    }
  }
  child.stdout.on('data', b => scan(b, process.stdout))
  child.stderr.on('data', b => scan(b, process.stderr))
  child.on('exit', code => { console.error(`[fastlife] DSH exited with code ${code}`); process.exit(code ?? 1) })
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { child.kill(s); setTimeout(() => process.exit(0), 5000).unref() })
}

// ---- gate cookie -----------------------------------------------------------
const sign = v => createHmac('sha256', SECRET).update(v).digest('base64url')
function makeGate() { const exp = String(Math.floor(Date.now() / 1000) + MAX_AGE); return `${exp}.${sign(exp)}` }
function gateOk(req) {
  const raw = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='))
  if (!raw) return false
  const [exp, sig] = raw.slice(COOKIE.length + 1).split('.')
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false
  const a = Buffer.from(sig), b = Buffer.from(sign(exp))
  return a.length === b.length && timingSafeEqual(a, b)
}
function pwOk(given) {
  const a = createHmac('sha256', SECRET).update(String(given)).digest()
  const b = createHmac('sha256', SECRET).update(PASSWORD).digest()
  return timingSafeEqual(a, b)
}

// naive per-IP rate limit on login attempts
const attempts = new Map()
function limited(ip) {
  const now = Date.now(), e = attempts.get(ip) || { n: 0, t: now }
  if (now - e.t > 15 * 60e3) { e.n = 0; e.t = now }
  e.n++; attempts.set(ip, e); return e.n > 10
}

const LOGIN_HTML = (msg = '') => `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="theme-color" content="#0b0d12">
<title>FASTLIFE CODE</title><style>
*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;background:radial-gradient(1200px 600px at 50% -10%,#1d2340,#0b0d12);color:#e8eaf2;font:16px -apple-system,BlinkMacSystemFont,"SF Pro Text",Inter,sans-serif;padding:env(safe-area-inset-top) 20px env(safe-area-inset-bottom)}
.c{width:100%;max-width:380px}.logo{font-weight:800;letter-spacing:.14em;font-size:26px;text-align:center;margin-bottom:6px}
.logo span{background:linear-gradient(90deg,#7c8cff,#22d3ee);-webkit-background-clip:text;color:transparent}
.sub{text-align:center;color:#8b90a5;margin-bottom:28px;font-size:14px}
input,button{width:100%;font-size:17px;border-radius:14px;padding:16px;border:1px solid #2a2f45;background:#141826;color:#fff}
button{margin-top:12px;border:0;background:linear-gradient(90deg,#5b6cff,#14b8d6);font-weight:700;min-height:52px}
.err{color:#ff7a90;text-align:center;margin-top:12px;min-height:20px;font-size:14px}</style></head>
<body><form class="c" method="post" action="/__fastlife/login"><div class="logo">FASTLIFE <span>CODE</span></div>
<div class="sub">Propulsé par DeepSeek Harness</div>
<input type="password" name="password" autocomplete="current-password" placeholder="Mot de passe d'accès" required autofocus>
<button type="submit">Entrer</button><div class="err">${msg}</div></form></body></html>`

function send(res, code, body, headers = {}) { res.writeHead(code, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...headers }); res.end(body) }

function readBody(req) {
  return new Promise(r => { let d = ''; req.on('data', c => { d += c; if (d.length > 4096) req.destroy() }); req.on('end', () => r(d)) })
}

// ---- proxy -----------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname === '/__fastlife/health') return send(res, dshReady ? 200 : 503, dshReady ? 'ok' : 'starting', { 'content-type': 'text/plain' })
  if (url.pathname === '/__fastlife/login') {
    if (req.method !== 'POST') return send(res, 200, LOGIN_HTML())
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim()
    if (limited(ip)) return send(res, 429, LOGIN_HTML('Trop de tentatives. Réessayez dans 15 minutes.'))
    const pw = new URLSearchParams(await readBody(req)).get('password') || ''
    if (!pwOk(pw)) return send(res, 401, LOGIN_HTML('Mot de passe incorrect.'))
    if (!dshReady) return send(res, 503, LOGIN_HTML('Le moteur démarre, réessayez dans quelques secondes.'))
    // Hand over to DSH's own launch-token exchange (303 + signed cookie).
    return send(res, 303, '', { location: '/?token=' + encodeURIComponent(launchToken),
      'set-cookie': `${COOKIE}=${makeGate()}; Path=/; Max-Age=${MAX_AGE}; HttpOnly; Secure; SameSite=Lax` })
  }
  if (!gateOk(req)) {
    if (url.pathname.startsWith('/api')) return send(res, 401, 'unauthorized', { 'content-type': 'text/plain' })
    return send(res, 302, '', { location: '/__fastlife/login' })
  }
  if (!dshReady) return send(res, 503, LOGIN_HTML('Le moteur démarre…'))
  const fwd = { ...req.headers }
  if (fwd.cookie) fwd.cookie = fwd.cookie.split(/;\s*/).filter(c => !c.startsWith(COOKIE + '=')).join('; ') || undefined
  if (!fwd.cookie) delete fwd.cookie
  const up = http.request({ host: '127.0.0.1', port: DSH_PORT, method: req.method, path: req.url, headers: fwd }, r => {
    // Backend is plain HTTP; the public leg is HTTPS on Render: add Secure to cookies.
    const h = { ...r.headers }
    if (h['set-cookie']) h['set-cookie'] = h['set-cookie'].map(c => /;\s*secure/i.test(c) ? c : c + '; Secure')
    res.writeHead(r.statusCode, h); r.pipe(res)
  })
  up.on('error', () => { if (!res.headersSent) send(res, 502, LOGIN_HTML('Moteur injoignable.')) })
  req.pipe(up)
})

// WebSocket / upgrade forwarding, Host header preserved
server.on('upgrade', (req, sock, head) => {
  if (!gateOk(req)) { sock.end('HTTP/1.1 401 Unauthorized\r\n\r\n'); return }
  const up = net.connect(DSH_PORT, '127.0.0.1', () => {
    let raw = `${req.method} ${req.url} HTTP/1.1\r\n`
    for (let i = 0; i < req.rawHeaders.length; i += 2) raw += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`
    up.write(raw + '\r\n'); if (head?.length) up.write(head)
    up.pipe(sock); sock.pipe(up)
  })
  up.on('error', () => sock.destroy()); sock.on('error', () => up.destroy())
})

startDsh()
server.listen(PORT, '0.0.0.0', () => console.log(`[fastlife] gateway listening on 0.0.0.0:${PORT} -> 127.0.0.1:${DSH_PORT}`))
