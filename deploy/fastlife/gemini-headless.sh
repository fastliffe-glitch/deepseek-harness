#!/bin/sh
# Run one task through DSH's native headless profile using its existing pi-ai
# Google/Gemini provider. No second CLI/runtime is started.
set -eu

: "${GEMINI_API_KEY:?Set GEMINI_API_KEY in the server environment (never in this file)}"
: "${FASTLIFE_GEMINI_MODEL:?Set FASTLIFE_GEMINI_MODEL to a model id present in the installed pi-ai catalog}"

case "$FASTLIFE_GEMINI_MODEL" in
  *[!A-Za-z0-9._:-]*)
    echo "[fastlife-gemini] invalid model id; use only letters, digits, dot, underscore, colon or hyphen" >&2
    exit 2
    ;;
esac

for arg in "$@"; do
  case "$arg" in
    --permission-mode|--permission-mode=*|--approval-policy|--approval-policy=*)
      echo "[fastlife-gemini] permission flags are fixed to workspace-write + approval ask" >&2
      exit 2
      ;;
  esac
done

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PATCH_FILE="$SCRIPT_DIR/gemini-v2.patch.yml"
USAGE_LOGGER="$SCRIPT_DIR/usage-log.mjs"

if [ ! -r "$PATCH_FILE" ] || [ ! -r "$USAGE_LOGGER" ]; then
  echo "[fastlife-gemini] missing Gemini profile or usage logger" >&2
  exit 2
fi

if ! command -v dsh >/dev/null 2>&1; then
  echo "[fastlife-gemini] dsh executable not found in PATH" >&2
  exit 127
fi
if ! command -v node >/dev/null 2>&1; then
  echo "[fastlife-gemini] node executable not found in PATH" >&2
  exit 127
fi

# JSONL is required because DSH exposes provider-reported token usage on
# status/step_end. The logger passes every event through unchanged.
HAS_JSON=0
for arg in "$@"; do
  if [ "$arg" = "--json" ]; then HAS_JSON=1; fi
done
if [ "$HAS_JSON" -eq 1 ]; then
  exec node "$USAGE_LOGGER" --profile headless --patch "$PATCH_FILE" --permission-mode workspace-write --approval-policy ask "$@"
fi
exec node "$USAGE_LOGGER" --profile headless --patch "$PATCH_FILE" --permission-mode workspace-write --approval-policy ask --json "$@"
