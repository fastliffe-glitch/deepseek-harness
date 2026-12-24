#!/bin/sh
# Offline contract tests for the Gemini headless launcher and usage logger.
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
printf '%s\n' '{"type":"session","sessionId":"session-test"}'
printf '%s\n' '{"type":"status","phase":"step_end","usage":{"inputTokens":7,"outputTokens":3,"cacheReadTokens":2}}'
exit "${FASTLIFE_TEST_EXIT:-0}"
STUB
chmod +x "$TMP/bin/dsh"

# Required configuration fails closed before invoking DSH.
if env -u GEMINI_API_KEY FASTLIFE_GEMINI_MODEL=gemini-test PATH="$TMP/bin:$PATH" sh "$RUNNER" "hello" >/dev/null 2>&1; then
  echo "expected missing key to fail" >&2; exit 1
fi
if env -u FASTLIFE_GEMINI_MODEL GEMINI_API_KEY=dummy PATH="$TMP/bin:$PATH" sh "$RUNNER" "hello" >/dev/null 2>&1; then
  echo "expected missing model to fail" >&2; exit 1
fi
if env GEMINI_API_KEY=dummy FASTLIFE_GEMINI_MODEL='../bad' PATH="$TMP/bin:$PATH" sh "$RUNNER" "hello" >/dev/null 2>&1; then
  echo "expected invalid model to fail" >&2; exit 1
fi
if env GEMINI_API_KEY=dummy FASTLIFE_GEMINI_MODEL=gemini-test PATH="$TMP/bin:$PATH" sh "$RUNNER" --approval-policy never "hello" >/dev/null 2>&1; then
  echo "expected unsafe approval override to fail" >&2; exit 1
fi

# The launcher passes options/task as distinct arguments and preserves DSH's exit code.
CAPTURE="$TMP/args"
OUT="$TMP/stdout"
USAGE="$TMP/usage.jsonl"
set +e
env GEMINI_API_KEY=dummy FASTLIFE_GEMINI_MODEL=gemini-test \
  FASTLIFE_TEST_CAPTURE="$CAPTURE" FASTLIFE_TEST_EXIT=17 FASTLIFE_USAGE_LOG="$USAGE" \
  PATH="$TMP/bin:$PATH" sh "$RUNNER" --session-id "session test" "build the app" > "$OUT" 2>"$TMP/stderr"
STATUS=$?
set -e
[ "$STATUS" -eq 17 ] || { echo "expected DSH exit 17, got $STATUS" >&2; exit 1; }

EXPECTED="$TMP/expected"
printf '%s\n' --profile headless --patch "$ROOT/deploy/fastlife/gemini-v2.patch.yml" \
  --permission-mode workspace-write --approval-policy ask --json --session-id "session test" "build the app" > "$EXPECTED"
cmp "$EXPECTED" "$CAPTURE"
printf '%s\n' '{"type":"session","sessionId":"session-test"}' '{"type":"status","phase":"step_end","usage":{"inputTokens":7,"outputTokens":3,"cacheReadTokens":2}}' > "$EXPECTED"
cmp "$EXPECTED" "$OUT"
grep -q '"type":"usage_step"' "$USAGE"
grep -q '"inputTokens":7' "$USAGE"
grep -q 'provider-reported tokens: input=7 output=3 cache_read=2' "$TMP/stderr"
echo "Gemini headless launcher + usage contract: PASS"
