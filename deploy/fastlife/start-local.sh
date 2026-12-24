#!/bin/sh
# Native Mac launcher. Keep local sessions separate from hosted profiles.
set -eu
cd "$(dirname "$0")/../.."
unset OPENAI_API_KEY DEEPSEEK_API_KEY GEMINI_API_KEY GOOGLE_API_KEY ANTHROPIC_API_KEY
export DSH_HOME="$HOME/.fastlife-local"
export FASTLIFE_LOCAL_PLACEHOLDER=ollama
export FASTLIFE_TOKEN_SAVIOR_ENABLED=0
export FASTLIFE_WORKSPACES="$DSH_HOME/workspaces"
umask 077
mkdir -p "$FASTLIFE_WORKSPACES"
node --input-type=module <<'JS'
try {
  const response = await fetch('http://127.0.0.1:11434/api/tags', {
    redirect: 'error', signal: AbortSignal.timeout(5000)
  })
  if (!response.ok) throw new Error('HTTP ' + response.status)
  const data = await response.json()
  if (!data.models?.some(m => m.name === 'qwen3:4b' && !m.remote_host && !m.remote_model)) {
    console.error('Modèle local absent. Lancez ollama pull qwen3:4b puis réessayez.')
    process.exit(1)
  }
} catch (error) {
  console.error('Ollama local indisponible. Démarrez Ollama sur le Mac.', error.message)
  process.exit(1)
}
JS
mkdir -p "$FASTLIFE_WORKSPACES/.agents/skills"
for skill in "$PWD"/deploy/fastlife/skills/fastlife-*; do
  [ -f "$skill/SKILL.md" ] || continue
  target="$FASTLIFE_WORKSPACES/.agents/skills/${skill##*/}"
  if [ ! -e "$target" ] && [ ! -L "$target" ]; then ln -s "$skill" "$target"; fi
done
exec pnpm run --silent start:web --patch deploy/fastlife/fastlife.patch.yml \
  --patch deploy/fastlife/ollama.patch.yml --host 127.0.0.1 --port 3080 --no-open
