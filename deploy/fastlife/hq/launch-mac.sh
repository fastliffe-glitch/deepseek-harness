#!/bin/bash
project=$(cd "$(dirname "$0")" && pwd)
set -euo pipefail
umask 077
fail() { printf '\nFASTLIFE — %s\n' "$*" >&2; exit 1; }
[[ "$(uname -s)" == Darwin ]] || fail "Ce lanceur est réservé à macOS."
export PATH="/opt/homebrew/bin:/opt/homebrew/opt/node@24/bin:/usr/local/bin:/Applications/Ollama.app/Contents/Resources:$PATH"
export NO_PROXY=localhost,127.0.0.1 no_proxy=localhost,127.0.0.1
unset OPENAI_API_KEY DEEPSEEK_API_KEY GEMINI_API_KEY GOOGLE_API_KEY ANTHROPIC_API_KEY
root="$HOME/FASTLIFE/QG-v1"

mkdir -p "$root"
cd "$root"
echo "1/4 · Vérification du Mac"
command -v ollama >/dev/null || fail "Installez Ollama depuis https://ollama.com/download/mac puis relancez."
export OLLAMA_HOST=127.0.0.1:11434 OLLAMA_NO_CLOUD=1 OLLAMA_CONTEXT_LENGTH=8192 OLLAMA_NUM_PARALLEL=1
ready() { curl --noproxy '*' -fsS --max-time 2 http://127.0.0.1:11434/api/tags >/dev/null 2>&1; }
if ! ready; then
  ollama serve >"$root/ollama.log" 2>&1 &
  server=$!
  trap 'kill "$server" 2>/dev/null || true' EXIT
  for i in {1..30}; do ready && break; sleep 1; done
  ready || fail "Ollama indisponible. Consultez $root/ollama.log"
fi
echo "2/4 · Préparation des outils dans $root"
export PATH="$root/tools/bin:$root/node/bin:$PATH"
if ! node -e 'const [a,b,c]=process.versions.node.split(".").map(Number);process.exit(a===24&&(b>22||b===22&&c>=3)?0:1)' 2>/dev/null; then
  case "$(uname -m)" in arm64) arch=arm64;; x86_64) arch=x64;; *) fail "Architecture inconnue";; esac
  url=https://nodejs.org/dist/latest-v24.x
  curl -fsSL --retry 2 "$url/SHASUMS256.txt" -o hashes
  archive=$(awk -v suffix="-darwin-$arch.tar.gz" 'index($2,suffix){print $2; exit}' hashes)
  [[ "$archive" =~ ^node-v24\.[0-9]+\.[0-9]+-darwin-(arm64|x64)\.tar\.gz$ ]] || fail "Archive Node 24 introuvable"
  curl -fsSL --retry 2 "$url/$archive" -o "$archive"
  awk -v file="$archive" '$2==file' hashes | shasum -a 256 -c -
  mkdir -p node
  tar -xzf "$archive" -C node --strip-components=1
  hash -r
fi
export FASTLIFE_MODEL="${FASTLIFE_MODEL:-qwen2.5-coder:3b}"
echo "3/4 · Vérification du modèle local $FASTLIFE_MODEL"
ollama show "$FASTLIFE_MODEL" >/dev/null 2>&1 || fail "Le modèle $FASTLIFE_MODEL n’est pas installé. Installez-le volontairement puis relancez."

cd "$project"
echo "4/4 · Démarrage du QG local"
node --test test.mjs
node server.mjs
