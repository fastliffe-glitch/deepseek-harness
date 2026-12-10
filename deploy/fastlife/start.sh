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
export DSH_HOME
mkdir -p "$DSH_HOME" "$FASTLIFE_WORKSPACES"

# Sandbox probe (informational): DSH runs agent commands through bwrap, then
# Landlock, and refuses with SANDBOX_UNAVAILABLE rather than running unconfined.
if command -v bwrap >/dev/null 2>&1 && bwrap --ro-bind / / --dev /dev --unshare-pid --proc /proc --die-with-parent -- true 2>/dev/null; then
  echo "[fastlife] sandbox probe: bwrap usable"
else
  echo "[fastlife] sandbox probe: bwrap NOT usable on this host (kernel $(uname -r)); DSH will try Landlock, else refuse agent shell commands"
fi
[ -n "${DEEPSEEK_API_KEY:-}" ] && echo "[fastlife] DEEPSEEK_API_KEY is set" || echo "[fastlife] WARNING: DEEPSEEK_API_KEY is not set: the agent cannot reach DeepSeek" >&2

public="${FASTLIFE_PUBLIC_URL:-${RENDER_EXTERNAL_URL:-http://localhost:${PORT:-10000}}}"
host="${RENDER_EXTERNAL_HOSTNAME:-localhost}"

export FASTLIFE_DSH_CMD="cd /app && exec pnpm run --silent start:web --no-open --host 127.0.0.1 --port ${FASTLIFE_DSH_PORT:-3080} --public-url ${public%/}/ --trusted-host ${host}"
cd "$FASTLIFE_WORKSPACES"
exec node /app/deploy/fastlife/proxy.mjs
