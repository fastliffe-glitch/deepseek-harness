#!/bin/sh
# Offline contract tests for the Gemini headless launcher.
set -eu

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
RUNNER="$ROOT/deploy/fastlife/gemini-headless.sh"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT HUP INT TERM
mkdir -p "$TMP/bin"

cat > "$TMP/bin/dsh" <<'STUB'
#!/bin/sh
: "${FASTLIFE_TEST_CAPTURE:?}"
printf '%s\n' "$@" > "$FASTLIFE_TEST_CAPTURE"
exit "${FASTLIFE_TEST_EXIT:-0}"
STUB
chmod +x "$TMP/bin/dsh"

# Required configuration fails closed before invoking DSH.
if env -u GEMINI_API_KEY FASTLIFE_GEMINI_MODEL=gemini-test PATH="$TMP/bin:$PATH" sh "$RUNNER" "hello" >/dev/null 2>&1; then
  echo "expected missing key to fail" >&2; exit 1
fi
if env GEMINI_API_KEY=dummy -u FASTLIFE_GEMINI_MODEL PATH="$TMP/bin:$PATH" sh "$RUNNER" "hello" >/dev/null 2>&1; then
  echo "expected missing model to fail" >&2; exit 1
fi
if env GEMINI_API_KEY=dummy FASTLIFE_GEMINI_MODEL='../bad' PATH="$TMP/bin:$PATH" sh "$RUNNER" "hello" >/dev/null 2>&1; then
  echo "expected invalid model to fail" >&2; exit 1
fi

# The launcher passes options/task as distinct arguments and preserves DSH's exit code.
CAPTURE="$TMP/args"
set +e
env GEMINI_API_KEY=dummy FASTLIFE_GEMINI_MODEL=gemini-test \
  FASTLIFE_TEST_CAPTURE="$CAPTURE" FASTLIFE_TEST_EXIT=17 PATH="$TMP/bin:$PATH" \
  sh "$RUNNER" --json --session-id "session test" "build the app"
STATUS=$?
set -e
[ "$STATUS" -eq 17 ] || { echo "expected DSH exit 17, got $STATUS" >&2; exit 1; }

EXPECTED="$TMP/expected"
printf '%s\n' --profile headless --patch "$ROOT/deploy/fastlife/gemini-v2.patch.yml" \
  --json --session-id "session test" "build the app" > "$EXPECTED"
cmp "$EXPECTED" "$CAPTURE"
echo "Gemini headless launcher contract: PASS"
