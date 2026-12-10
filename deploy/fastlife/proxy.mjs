// FASTLIFE CODE — gateway in front of the original DeepSeek Harness Web UI.
// Why: `dsh web` deliberately refuses wildcard binds (0.0.0.0), but Render
// requires 0.0.0.0:$PORT (Northflank: the EXPOSEd port). DSH stays on 127.0.0.1 unchanged; this gateway is
// the only public listener. It adds a password gate, then hands the browser
// the DSH launch-token entry so DSH signs its own session cookie.
// It also injects the FASTLIFE CODE identity (title, PWA meta, stylesheet,
// connection indicator) into DSH HTML documents without touching DSH sources.
// Zero dependencies (node:http, node:net, node:crypto, node:child_process).
import http from 'node:http'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const PORT = Number(process.env.PORT || 10000)
const DSH_PORT = Number(process.env.FASTLIFE_DSH_PORT || 3080)
const PASSWORD = process.env.FASTLIFE_ACCESS_PASSWORD || ''
const COOKIE = 'fastlife_gate'
const MAX_AGE = Number(process.env.FASTLIFE_SESSION_MAX_AGE || 60 * 60 * 24 * 30)
// Cookie-signing key. FASTLIFE_GATE_SECRET wins; otherwise it is derived from the
// access password, so sign-ins survive restarts without a second secret to type,
// and changing the password signs every browser out.
const SECRET = process.env.FASTLIFE_GATE_SECRET ||
  (PASSWORD ? createHmac('sha256', 'fastlife-gate-secret-v1').update(PASSWORD).digest('hex') : randomBytes(32).toString('hex'))
// Behind a TLS-terminating edge (Northflank, Render) the public URL is https:
// cookies are then always Secure, even if the edge omits X-Forwarded-Proto.
const ASSUME_HTTPS = process.env.FASTLIFE_ASSUME_HTTPS === '1'
// Header carrying the real client IP, set by the platform edge. Default: the
// right-most X-Forwarded-For entry (appended by the edge, not spoofable by the client).
const IP_HEADER = String(process.env.FASTLIFE_CLIENT_IP_HEADER || '').toLowerCase()
const DSH_CMD = process.env.FASTLIFE_DSH_CMD
const MAX_FAILS_PER_IP = 10
const MAX_FAILS_GLOBAL = 200
const WINDOW_MS = 15 * 60e3

if (PASSWORD.length < 12) {
  console.error('[fastlife] FASTLIFE_ACCESS_PASSWORD must be set (>= 12 chars). Refusing to start.')
  process.exit(1)
}
if (!process.env.FASTLIFE_GATE_SECRET) console.log('[fastlife] FASTLIFE_GATE_SECRET not set: signing key derived from the access password (sign-ins survive restarts).')

const asset = name => readFileSync(new URL(`./public/${name}`, import.meta.url))
const BRAND_CSS = asset('brand.css')
const BRAND_JS = asset('brand.js')
const MANIFEST = JSON.stringify({
  name: 'FASTLIFE CODE', short_name: 'FASTLIFE', start_url: '/', scope: '/', display: 'standalone',
  background_color: '#0b0d12', theme_color: '#0b0d12',
})
const HEAD_INJECT = '<meta name="theme-color" content="#0b0d12">' +
  '<meta name="apple-mobile-web-app-capable" content="yes">' +
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">' +
  '<meta name="apple-mobile-web-app-title" content="FASTLIFE CODE">' +
  '<link rel="stylesheet" href="/__fastlife/brand.css">' +
  '<script src="/__fastlife/brand.js" defer></script>'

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
      if (line) out.write(line.replace(/token=[^&\s]+/g, 'token=<redacted>') + '\n')
    }
  }
  child.stdout.on('data', b => scan(b, process.stdout))
  child.stderr.on('data', b => scan(b, process.stderr))
  child.on('exit', code => { console.error(`[fastlife] DSH exited with code ${code}`); process.exit(code ?? 1) })
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { child.kill(s); setTimeout(() => process.exit(0), 5000).unref() })
}

// ---- helpers ---------------------------------------------------------------
const isHttps = req => ASSUME_HTTPS || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https'
const sign = v => createHmac('sha256', SECRET).update(v).digest('base64url')
function makeGate() { const exp = String(Math.floor(Date.now() / 1000) + MAX_AGE); return `${exp}.${sign(exp)}` }
function gateCookie(req, value, maxAge) {
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${isHttps(req) ? '; Secure' : ''}`
}
function gateOk(req) {
  const raw = (req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='))
  if (!raw) return false
  const [exp, sig] = raw.slice(COOKIE.length + 1).split('.')
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now() / 1000) return false
  const a = Buffer.from(sig), b = Buffer.from(sign(exp))
  return a.length === b.length && timingSafeEqual(a, b)
}
function pwOk(given) {
  const a = createHmac('sha256', SECRET).update(String(given)).digest()
  const b = createHmac('sha256', SECRET).update(PASSWORD).digest()
  return timingSafeEqual(a, b)
}
// Client IP for the failed-login limiter. Client-supplied headers are never
// trusted blindly: an explicit platform header (FASTLIFE_CLIENT_IP_HEADER), else
// the last X-Forwarded-For hop (added by the edge), else the socket address.
function clientIp(req) {
  const h = req.headers
  let ip = IP_HEADER ? String(h[IP_HEADER] || '') : ''
  if (!ip && h['x-forwarded-for']) ip = String(h['x-forwarded-for']).split(',').map(x => x.trim()).filter(Boolean).pop() || ''
  return String(ip || req.socket.remoteAddress || 'unknown').trim().slice(0, 64)
}

// Failed-login limiter: per IP and global, sliding 15-minute window.
const fails = new Map()
let globalFails = { n: 0, t: Date.now() }
function blocked(ip) {
  const now = Date.now()
  if (now - globalFails.t > WINDOW_MS) globalFails = { n: 0, t: now }
  const e = fails.get(ip)
  if (e && now - e.t > WINDOW_MS) fails.delete(ip)
  return (fails.get(ip)?.n || 0) >= MAX_FAILS_PER_IP || globalFails.n >= MAX_FAILS_GLOBAL
}
function recordFail(ip) {
  if (fails.size > 10000) fails.clear()
  const e = fails.get(ip) || { n: 0, t: Date.now() }
  e.n++; fails.set(ip, e); globalFails.n++
}

const GATE_HEADERS = {
  'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'same-origin',
  'x-frame-options': 'DENY',
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
}
const LOGIN_HTML = (msg = '') => `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="theme-color" content="#0b0d12">
<meta name="apple-mobile-web-app-title" content="FASTLIFE CODE"><link rel="manifest" href="/manifest.webmanifest">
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
<button type="submit">Entrer</button><div class="err" role="alert">${msg}</div></form></body></html>`

function send(req, res, code, body, headers = {}) {
  const h = { 'content-type': 'text/html; charset=utf-8', ...GATE_HEADERS, ...headers }
  if (isHttps(req)) h['strict-transport-security'] = 'max-age=31536000'
  res.writeHead(code, h); res.end(body)
}
function readBody(req, limit = 4096) {
  return new Promise(r => {
    let d = '', over = false
    req.on('data', c => { if (over) return; d += c; if (d.length > limit) { over = true; r(null) } })
    req.on('end', () => { if (!over) r(d) })
  })
}
const wantsHtml = (req, path) => req.method === 'GET' && /text\/html/.test(req.headers.accept || '') &&
  !path.startsWith('/api') && !path.startsWith('/plugins') && !path.startsWith('/__fastlife')

// ---- HTTP ------------------------------------------------------------------
const server = http.createServer(async (req, res) => {
  let url
  try { url = new URL(req.url, 'http://x') } catch { return send(req, res, 400, 'bad request', { 'content-type': 'text/plain' }) }
  const p = url.pathname

  // public, secret-free endpoints
  if (p === '/__fastlife/live') return send(req, res, 200, 'alive', { 'content-type': 'text/plain' })
  if (p === '/__fastlife/health') return send(req, res, dshReady ? 200 : 503, dshReady ? 'ok' : 'starting', { 'content-type': 'text/plain' })
  if (p === '/__fastlife/brand.css') return send(req, res, 200, BRAND_CSS, { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'public, max-age=300' })
  if (p === '/__fastlife/brand.js') return send(req, res, 200, BRAND_JS, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=300' })
  if (p === '/manifest.webmanifest') return send(req, res, 200, MANIFEST, { 'content-type': 'application/manifest+json' })
  if (p === '/__fastlife/session') return send(req, res, gateOk(req) ? 200 : 401, JSON.stringify({ signedIn: gateOk(req), engineReady: dshReady }), { 'content-type': 'application/json' })
  if (p === '/__fastlife/logout') return send(req, res, 303, '', { location: '/__fastlife/login', 'set-cookie': gateCookie(req, '', 0) })
  if (p === '/__fastlife/login') {
    if (req.method !== 'POST') return send(req, res, 200, LOGIN_HTML())
    const ip = clientIp(req)
    if (blocked(ip)) return send(req, res, 429, LOGIN_HTML('Trop de tentatives. Réessayez dans 15 minutes.'), { 'retry-after': '900' })
    const body = await readBody(req)
    if (body === null) return send(req, res, 413, LOGIN_HTML('Requête trop volumineuse.'))
    const pw = new URLSearchParams(body).get('password') || ''
    if (!pwOk(pw)) { recordFail(ip); console.warn(`[fastlife] failed sign-in from ${ip}`); return send(req, res, 401, LOGIN_HTML('Mot de passe incorrect.')) }
    if (!dshReady) return send(req, res, 503, LOGIN_HTML('Le moteur démarre, réessayez dans quelques secondes.'))
    fails.delete(ip)
    // Hand over to DSH's own launch-token exchange (303 + DSH-signed cookie).
    return send(req, res, 303, '', { location: '/?token=' + encodeURIComponent(launchToken), 'set-cookie': gateCookie(req, makeGate(), MAX_AGE) })
  }
  if (p.startsWith('/__fastlife/')) return send(req, res, 404, 'not found', { 'content-type': 'text/plain' })

  if (!gateOk(req)) {
    if (p.startsWith('/api')) return send(req, res, 401, 'unauthorized', { 'content-type': 'text/plain' })
    return send(req, res, 302, '', { location: '/__fastlife/login' })
  }
  if (!dshReady) return send(req, res, 503, LOGIN_HTML('Le moteur démarre…'))

  const fwd = { ...req.headers }
  const cookie = (fwd.cookie || '').split(/;\s*/).filter(c => c && !c.startsWith(COOKIE + '=') && !c.startsWith('fastlife_replay=')).join('; ')
  if (cookie) fwd.cookie = cookie; else delete fwd.cookie
  const inject = wantsHtml(req, p)
  if (inject) delete fwd['accept-encoding']

  const up = http.request({ host: '127.0.0.1', port: DSH_PORT, method: req.method, path: req.url, headers: fwd }, r => {
    const h = { ...r.headers }
    if (h['set-cookie'] && isHttps(req)) h['set-cookie'] = h['set-cookie'].map(c => /;\s*secure/i.test(c) ? c : c + '; Secure')
    if (isHttps(req)) h['strict-transport-security'] = 'max-age=31536000'
    if (!h['x-frame-options'] && !/frame-ancestors/.test(h['content-security-policy'] || '')) h['x-frame-options'] = 'SAMEORIGIN'
    if (!h['referrer-policy']) h['referrer-policy'] = 'same-origin'
    // Gate already proved the password but the DSH cookie is gone (engine restart,
    // new launch token): replay DSH's own launch-token entry instead of a dead 401.
    // A 30-second marker cookie stops a redirect loop if DSH ever rejects its own fresh cookie.
    const replayed = /(?:^|;\s*)fastlife_replay=1/.test(req.headers.cookie || '')
    if (inject && r.statusCode === 401 && launchToken && !url.searchParams.has('token') && p === '/' && !replayed) {
      r.resume()
      return send(req, res, 303, '', {
        location: '/?token=' + encodeURIComponent(launchToken),
        'set-cookie': `fastlife_replay=1; Path=/; Max-Age=30; HttpOnly; SameSite=Lax${isHttps(req) ? '; Secure' : ''}`,
      })
    }
    const html = inject && r.statusCode === 200 && /text\/html/.test(h['content-type'] || '') && !h['content-encoding']
    if (!html) { res.writeHead(r.statusCode, h); return r.pipe(res) }
    const chunks = []; let size = 0
    r.on('data', c => { size += c.length; if (size <= 2e6) chunks.push(c) })
    r.on('end', () => {
      let doc = Buffer.concat(chunks).toString('utf8')
      if (size <= 2e6 && doc.includes('</head>')) {
        doc = doc.replace(/<title>[^<]*<\/title>/i, '<title>FASTLIFE CODE</title>').replace('</head>', HEAD_INJECT + '</head>')
      }
      delete h['content-length']; delete h.etag
      res.writeHead(r.statusCode, h); res.end(doc)
    })
  })
  up.on('error', () => { if (!res.headersSent) send(req, res, 502, LOGIN_HTML('Moteur injoignable.')) })
  req.pipe(up)
})

// WebSocket / upgrade forwarding, Host header preserved, gate cookie stripped.
server.on('upgrade', (req, sock, head) => {
  if (!gateOk(req)) { sock.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n'); return }
  const up = net.connect(DSH_PORT, '127.0.0.1', () => {
    let raw = `${req.method} ${req.url} HTTP/1.1\r\n`
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      let [k, v] = [req.rawHeaders[i], req.rawHeaders[i + 1]]
      if (k.toLowerCase() === 'cookie') { v = v.split(/;\s*/).filter(c => c && !c.startsWith(COOKIE + '=') && !c.startsWith('fastlife_replay=')).join('; '); if (!v) continue }
      raw += `${k}: ${v}\r\n`
    }
    up.write(raw + '\r\n'); if (head?.length) up.write(head)
    up.pipe(sock); sock.pipe(up)
  })
  up.on('error', () => sock.destroy()); sock.on('error', () => up.destroy())
})

server.headersTimeout = 30e3
server.requestTimeout = 0 // long-lived streams (SSE) must not be cut
startDsh()
server.listen(PORT, '0.0.0.0', () => console.log(`[fastlife] gateway listening on 0.0.0.0:${PORT} -> 127.0.0.1:${DSH_PORT}`))
