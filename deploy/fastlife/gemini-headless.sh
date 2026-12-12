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

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
PATCH_FILE="$SCRIPT_DIR/gemini-v2.patch.yml"

if [ ! -r "$PATCH_FILE" ]; then
  echo "[fastlife-gemini] missing profile patch: $PATCH_FILE" >&2
  exit 2
fi

if ! command -v dsh >/dev/null 2>&1; then
  echo "[fastlife-gemini] dsh executable not found in PATH" >&2
  exit 127
fi

# All caller arguments are passed as distinct argv entries. With no task
# argument, DSH reads the task from stdin. Exit status is DSH's real status.
exec dsh --profile headless --patch "$PATCH_FILE" "$@"
