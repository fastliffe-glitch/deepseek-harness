#!/bin/sh
# FASTLIFE CODE container entrypoint. Runs the original `dsh web` on loopback
# behind deploy/fastlife/proxy.mjs (the only public listener).
set -eu

# GitHub: sign the gh CLI in once, then remove the token from the environment.
# DSH strips *TOKEN* variables before running gh anyway, so gh must use its own store.
if [ -n "${GH_TOKEN:-}" ]; then
  t="$GH_TOKEN"; unset GH_TOKEN GITHUB_TOKEN
  if printf %s "$t" | gh auth login --hostname github.com --with-token; then
    gh auth setup-git || true
    echo "[fastlife] gh signed in"
  else
    echo "[fastlife] WARNING: gh auth login failed" >&2
  fi
  unset t
fi
unset GITHUB_TOKEN 2>/dev/null || true

: "${DSH_HOME:=/data/dsh}"
: "${FASTLIFE_WORKSPACES:=/data/workspaces}"
# A platform volume mounted on /data may be root-owned: fall back to the home
# directory (ephemeral) instead of crashing, and say so in the logs.
if ! mkdir -p "$DSH_HOME" "$FASTLIFE_WORKSPACES" 2>/dev/null || [ ! -w "$DSH_HOME" ] || [ ! -w "$FASTLIFE_WORKSPACES" ]; then
  echo "[fastlife] WARNING: $DSH_HOME or $FASTLIFE_WORKSPACES not writable by uid $(id -u); using $HOME/data (lost on restart)" >&2
  DSH_HOME="$HOME/data/dsh"; FASTLIFE_WORKSPACES="$HOME/data/workspaces"
  mkdir -p "$DSH_HOME" "$FASTLIFE_WORKSPACES"
fi
export DSH_HOME FASTLIFE_WORKSPACES
# Seed editable video workflow profiles on first boot; never overwrite user edits.
mkdir -p "$FASTLIFE_WORKSPACES/video-workflows"
if [ ! -f "$FASTLIFE_WORKSPACES/video-workflows/manifest.json" ]; then
  cp /app/deploy/fastlife/video_mcp/video-workflows.example.json "$FASTLIFE_WORKSPACES/video-workflows/manifest.json"
  echo "[fastlife] video workflow profile manifest seeded (ComfyUI graphs still need to be exported and mapped)"
fi
if [ -f "$DSH_HOME/.fastlife-first-boot" ]; then echo "[fastlife] storage: existing data found in $DSH_HOME (persisted)"; else date -u +%FT%TZ > "$DSH_HOME/.fastlife-first-boot"; echo "[fastlife] storage: fresh $DSH_HOME (first boot on this disk)"; fi

# Sandbox probe (informational): DSH runs agent commands through bwrap, then
# Landlock, and refuses with SANDBOX_UNAVAILABLE rather than running unconfined.
if command -v bwrap >/dev/null 2>&1 && bwrap --ro-bind / / --dev /dev --unshare-pid --proc /proc --die-with-parent -- true 2>/dev/null; then
  echo "[fastlife] sandbox probe: bwrap usable"
else
  echo "[fastlife] sandbox probe: bwrap NOT usable on this host (kernel $(uname -r)); DSH will try Landlock, else refuse agent shell commands"
fi
# Same functional probe DSH itself runs for its Landlock rung (engine code, unchanged).
ll=$(cd /app/packages/sandbox/sandbox-local 2>/dev/null && node -e "import('@deepseek-ai/node-addon-system/landlock-run').then(m=>console.log(m.probe(undefined,{timeoutMs:5000})),()=>console.log('module-missing'))" 2>/dev/null || echo module-missing)
echo "[fastlife] sandbox probe: landlock ${ll}"
[ -n "${DEEPSEEK_API_KEY:-}" ] && echo "[fastlife] DEEPSEEK_API_KEY is set" || echo "[fastlife] WARNING: DEEPSEEK_API_KEY is not set: the agent cannot reach DeepSeek" >&2

# Public address. Northflank injects NF_HOSTS (all public domains of the
# service, comma separated); Render injects RENDER_EXTERNAL_*. An explicit
# FASTLIFE_PUBLIC_URL wins. Every browser-facing authority must be a DSH
# --trusted-host (repeatable), or each API call is refused with 403.
HOST_RE='^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$'
valid_hosts() { { tr ', ' '\n\n'; echo; } | sed '/^$/d' | while read -r h; do
  if printf %s "$h" | grep -Eq "$HOST_RE"; then echo "$h"; else echo "[fastlife] ignoring invalid host '$h'" >&2; fi
done; }
nf_hosts=$(printf %s "${NF_HOSTS:-}" | valid_hosts)
first_nf=$(printf %s "$nf_hosts" | head -1)
if [ -n "${FASTLIFE_PUBLIC_URL:-}" ]; then public="$FASTLIFE_PUBLIC_URL"
elif [ -n "$first_nf" ]; then public="https://$first_nf"
elif [ -n "${RENDER_EXTERNAL_URL:-}" ]; then public="$RENDER_EXTERNAL_URL"
else public="http://localhost:${PORT:-10000}"; fi
# The URL ends up in a shell command line: accept only scheme://host[:port][/path].
if ! printf %s "$public" | grep -Eq '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?(/[A-Za-z0-9._~/-]*)?$'; then
  echo "[fastlife] ERROR: invalid public URL '$public'" >&2; exit 1
fi
public_host=$(printf %s "$public" | sed -E 's#^[a-z]+://##; s#[/:].*$##')
hosts=$(printf '%s\n%s\n%s\n' "$nf_hosts" "${RENDER_EXTERNAL_HOSTNAME:-}" "$public_host" | valid_hosts 2>/dev/null | sort -u)
trusted=""
for h in $hosts; do trusted="$trusted --trusted-host $h"; done
case "$public" in https://*) export FASTLIFE_ASSUME_HTTPS=1;; esac
if [ "$public_host" = localhost ]; then
  echo "[fastlife] WARNING: no public domain found (NF_HOSTS empty). Add a public HTTP port 10000 to the service, then restart." >&2
fi
echo "[fastlife] public URL: ${public%/}/  trusted hosts:$(printf ' %s' $hosts)"

export FASTLIFE_DSH_CMD="cd /app && exec pnpm run --silent start:web --patch /app/deploy/fastlife/fastlife.patch.yml --no-open --host 127.0.0.1 --port ${FASTLIFE_DSH_PORT:-3080} --public-url ${public%/}/${trusted}"
cd "$FASTLIFE_WORKSPACES"
exec node /app/deploy/fastlife/proxy.mjs
