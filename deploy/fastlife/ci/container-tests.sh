#!/usr/bin/env bash
# Live tests against the real FASTLIFE CODE container (gateway + original DSH).
# Requests imitate a TLS edge (Northflank/Render): public Host header,
# X-Forwarded-Proto: https, X-Forwarded-For appended by the edge.
set -u
B=http://127.0.0.1:10000
# WebSocket handshake keys are nonces, not fixed credentials.
WS_KEY="$(openssl rand -base64 16 | tr -d '\n')"
H="${HOSTNAME_PUBLIC:-p01--fastlife-code--ci0000000000.code.run}"
FAILS=0
PASSED=0
PASSLIST=""
# GitHub keeps only 10 notices per step: PASS lines are printed in the log and
# grouped into one final annotation so every result is readable from the API.
ok()   { echo "PASS: $1"; PASSED=$((PASSED+1)); PASSLIST="$PASSLIST | $1"; }
ko()   { echo "::error title=FAIL::$1"; FAILS=$((FAILS+1)); }
chk()  { if [ "$2" = "$3" ]; then ok "$1 ($2)"; else ko "$1: expected $3, got $2"; fi; }
c()    { curl -s -H "Host: $H" -H 'X-Forwarded-Proto: https' "$@"; }
code() { c -o /dev/null -w '%{http_code}' "$@"; }

wait_healthy() {
  for i in $(seq 1 120); do
    [ "$(curl -s -o /dev/null -w '%{http_code}' $B/__fastlife/health)" = 200 ] && { echo "healthy after ${i}x2s"; return 0; }
    sleep 2
  done; return 1
}
login() { # sets G (gate cookie) and LOC
  c -D h.txt -o /dev/null -d "password=$PW" $B/__fastlife/login
  G=$(grep -i '^set-cookie: fastlife_gate' h.txt | sed 's/^[^:]*: \(fastlife_gate=[^;]*\).*/\1/' | tr -d '\r')
  LOC=$(grep -i '^location' h.txt | tr -d '\r' | cut -d' ' -f2)
}

# 1. start
wait_healthy && ok "container starts and health check is 200" || { ko "container never became healthy"; docker logs fl 2>&1 | tail -80; exit 1; }

chk "liveness probe /__fastlife/live" "$(curl -s -o /dev/null -w '%{http_code}' $B/__fastlife/live)" 200
docker logs fl 2>&1 | grep -qF "public URL: https://$H/" && ok "public URL derived from NF_HOSTS (https://$H/)" || ko "public URL not derived from NF_HOSTS"
docker logs fl 2>&1 | grep -qF "derived from the access password" && ok "no FASTLIFE_GATE_SECRET needed (key derived from password)" || ko "gate secret derivation not reported"

# 2. access without password
chk "no password: page redirects to login" "$(code $B/)" 302
chk "no password: API refused" "$(code $B/api/remote.mux)" 401
chk "no password: WebSocket refused" "$(code --http1.1 --max-time 5 -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H "Sec-WebSocket-Key: $WS_KEY" $B/api/remote.mux)" 401
chk "wrong password refused" "$(code -d 'password=wrong-password-123' $B/__fastlife/login)" 401
chk "forged gate cookie refused" "$(code -H 'Cookie: fastlife_gate=9999999999.forged' $B/api/x)" 401

# 3. mobile / security headers on the login page
c -D lh.txt -o login.html $B/__fastlife/login
grep -q 'width=device-width' login.html && grep -q 'apple-mobile-web-app-title" content="FASTLIFE CODE' login.html && ok "login page: iPhone viewport + PWA meta" || ko "login page mobile meta missing"
grep -qi "frame-ancestors 'none'" lh.txt && grep -qi 'strict-transport-security' lh.txt && ok "login page: CSP + HSTS headers" || ko "login page security headers missing"

# 4. password sign-in and DSH session
login
chk "correct password accepted (303)" "$(head -1 h.txt | cut -d' ' -f2)" 303
grep -i '^set-cookie: fastlife_gate' h.txt | grep -qi 'secure' && grep -i '^set-cookie: fastlife_gate' h.txt | grep -qi 'httponly' && ok "gate cookie is HttpOnly + Secure behind HTTPS" || ko "gate cookie flags"
c -D x.txt -o /dev/null -H "Cookie: $G" "$B$LOC"
chk "original DSH launch-token exchange (303)" "$(head -1 x.txt | cut -d' ' -f2)" 303
D=$(grep -i '^set-cookie' x.txt | grep -vi fastlife_ | head -1 | sed 's/^[^:]*: \([^;]*\).*/\1/' | tr -d '\r')
[ -n "$D" ] && ok "DSH minted its own session cookie" || ko "DSH session cookie missing"
CK="$G; $D"

c -o index.html -w '%{http_code}' -H "Cookie: $CK" -H 'Accept: text/html' $B/ > st.txt
chk "signed-in DSH Web UI served" "$(cat st.txt)" 200
grep -q '<title>FASTLIFE CODE</title>' index.html && grep -q '/__fastlife/brand.js' index.html && ok "FASTLIFE CODE identity injected into the real DSH UI" || ko "identity not injected"
ASSET=$(grep -o 'src="[^"]*\.js"' index.html | grep -v __fastlife | head -1 | cut -d'"' -f2)
if [ -n "$ASSET" ]; then chk "DSH frontend asset $ASSET served" "$(code -H "Cookie: $CK" "$B/${ASSET#./}")" 200; else ko "no DSH script asset in index"; fi
chk "session endpoint" "$(code -H "Cookie: $CK" $B/__fastlife/session)" 200
WS=$(c -i --http1.1 --max-time 5 -H "Cookie: $CK" -H "Origin: https://$H" -H 'Connection: Upgrade' -H 'Upgrade: websocket' -H 'Sec-WebSocket-Version: 13' -H "Sec-WebSocket-Key: $WS_KEY" $B/api/remote.mux | head -1 | cut -d' ' -f2)
chk "engine WebSocket (agent/terminal channel) opens with the DSH session" "$WS" 101

# 5. security
chk "untrusted Host is refused by DSH even with valid cookies" "$(curl -s -o /dev/null -w '%{http_code}' -H 'Host: evil.example' -H "Cookie: $CK" -H 'Accept: text/html' $B/ | sed 's/^40[13]$/refused/')" refused
for i in $(seq 1 10); do c -o /dev/null -H "X-Forwarded-For: 198.51.100.$i, 203.0.113.9" -d "password=bad$i-xxxxxxxx" $B/__fastlife/login; done
chk "brute force: 11th attempt rate limited despite forged X-Forwarded-For" "$(code -H 'X-Forwarded-For: forged, 203.0.113.9' -d "password=$PW" $B/__fastlife/login)" 429
chk "oversized login body rejected" "$(code -d "password=$(head -c 9000 /dev/zero | tr '\0' x)" $B/__fastlife/login)" 413
chk "container runs as non-root uid" "$(docker exec fl id -u)" 10001
if docker logs fl 2>&1 | grep -E 'token=[A-Za-z0-9_-]{8,}' | grep -vq redacted; then ko "launch token leaked in logs"; else ok "launch token absent from logs"; fi
if docker logs fl 2>&1 | grep -qF "$PW"; then ko "password leaked in logs"; else ok "password absent from logs"; fi

# 6. engine environment
SK=$(docker exec fl sh -c 'ls /home/fastlife/.agents/skills | grep -c ^fastlife-')
chk "18 FASTLIFE skills installed for DSH" "$SK" 18
for s in fastlife-orchestrator fastlife-ui fastlife-video; do
  if docker exec fl test -f "/home/fastlife/.agents/skills/$s/SKILL.md"; then ok "$s skill installed"; else ko "$s skill missing"; fi
done
VIDEO_MANIFEST=$(docker exec fl sh -c 'test -s /data/workspaces/video-workflows/manifest.json && echo yes || echo no')
chk "video workflow manifest seeded" "$VIDEO_MANIFEST" yes
VIDEO_MCP=$(docker exec fl sh -c '/opt/fastlife-video/.venv/bin/python -c "from mcp.server.fastmcp import FastMCP" >/dev/null 2>&1 && echo yes || echo no')
chk "video MCP runtime importable" "$VIDEO_MCP" yes
TOKEN_SAVIOR=$(docker exec fl sh -c 'test -x /opt/fastlife-token-savior/.venv/bin/token-savior && echo yes || echo no')
chk "Token Savior MCP runtime installed" "$TOKEN_SAVIOR" yes
N8N_MCP=$(docker exec fl sh -c 'command -v n8n-mcp >/dev/null 2>&1 && echo yes || echo no')
chk "n8n-MCP runtime installed" "$N8N_MCP" yes
docker exec fl /opt/fastlife-token-savior/.venv/bin/python /app/deploy/fastlife/ci/mcp-smoke.py && ok "Token Savior and n8n-MCP initialize over real MCP stdio" || ko "optional MCP stdio smoke test failed"
for t in git gh bwrap; do if docker exec fl sh -c "command -v $t" >/dev/null; then ok "$t present in image"; else ko "$t missing"; fi; done
SANDBOX_LINE="$(docker logs fl 2>&1 | grep 'sandbox probe' | head -1)"
echo "INFO: $SANDBOX_LINE"
DS=$(docker exec fl curl -s -o /dev/null -w '%{http_code}' --max-time 15 -X POST https://api.deepseek.com/anthropic/v1/messages -H 'content-type: application/json' -d '{}')
chk "DeepSeek API reachable from the container (401 without key)" "$DS" 401
NOTRUN="Real DeepSeek conversation not tested: no DEEPSEEK_API_KEY in CI (secret stays with the owner)"

MEM="$(docker stats --no-stream --format '{{.MemUsage}}' fl)"
echo "INFO: memory after sign-in: $MEM"

# 7. restart / persistence (same container filesystem, key derived from the same password)
docker restart fl >/dev/null
if wait_healthy; then ok "container healthy again after restart"; else ko "not healthy after restart"; fi
chk "gate sign-in survives restart" "$(code -H "Cookie: $G" $B/__fastlife/session)" 200
R=$(code -H "Cookie: $CK" -H 'Accept: text/html' $B/)
if [ "$R" = 200 ]; then ok "DSH session survives restart (200)"
elif [ "$R" = 303 ]; then ok "DSH session re-established automatically after restart (303 to launch-token entry)"
else ko "after restart, signed-in user gets $R"; fi
docker logs fl 2>&1 | grep -q 'storage: existing data found' && ok "DSH_HOME data kept across a container restart (same disk)" || ko "DSH_HOME data not found after restart"
chk "after restart, gate-only browser goes to DSH entry, not to the login page" "$(code -H "Cookie: $G" -H 'Accept: text/html' $B/)" 303

echo "::notice title=Container tests::passed=$PASSED failures=$FAILS${PASSLIST}"
echo "::notice title=INFO sandbox::$(docker logs fl 2>&1 | grep 'sandbox probe' | tr '\n' ' ')"
echo "::notice title=INFO memory::container memory after sign-in (no limit): ${MEM:-unknown}"
echo "::notice title=NOT RUN::$NOTRUN"
exit $FAILS
