#!/usr/bin/env bash
# PreToolUse hook for Bash. If the command is a `git commit`, run the project's
# test, lint and typecheck gate and block the commit (exit 2) on failure. QUAL-1.
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
payload="$(cat)"
if command -v python3 >/dev/null 2>&1; then
  cmd="$(printf '%s' "$payload" | python3 "$here/_extract.py" command 2>/dev/null || true)"
else
  cmd="$(printf '%s' "$payload" | grep -oE '"command"\s*:\s*"[^"]*"' | head -1 || true)"
fi

case "$cmd" in
  *"git commit"*)
    cd "${CLAUDE_PROJECT_DIR:-.}"

    # The manifest is the permission boundary (BP-5). A staged manifest change is
    # allowed, but it is announced so it never lands unnoticed.
    if git diff --cached --name-only 2>/dev/null | grep -qE '(^|/)manifest\.(json|ts)$|wxt\.config\.(ts|js)$'; then
      echo "pre-commit gate: the manifest is in this commit. Make sure the spec's Permissions section justifies it (BP-5)." >&2
      if git diff --cached 2>/dev/null | grep -qE '^\+.*<all_urls>'; then
        echo "BLOCKED by pre-commit gate: <all_urls> added to the manifest (BP-5)." >&2
        exit 2
      fi
    fi

    # Set these once the toolchain exists (see docs/tech/stack.md). Skips gracefully while absent.
    TEST_CMD="${PROJECT_TEST_CMD:-}"
    LINT_CMD="${PROJECT_LINT_CMD:-}"
    TYPECHECK_CMD="${PROJECT_TYPECHECK_CMD:-}"
    # Only fall back to the package scripts once the dependencies are actually there,
    # otherwise a fresh clone cannot make its first commit.
    if [ -d node_modules ] && [ -f package.json ]; then
      if [ -z "$TEST_CMD" ] && grep -q '"test"' package.json; then TEST_CMD="pnpm test"; fi
      if [ -z "$LINT_CMD" ] && grep -q '"lint"' package.json; then LINT_CMD="pnpm lint"; fi
      if [ -z "$TYPECHECK_CMD" ] && grep -q '"typecheck"' package.json; then TYPECHECK_CMD="pnpm typecheck"; fi
    fi
    if [ -n "$TEST_CMD" ]; then
      echo "pre-commit gate: running $TEST_CMD" >&2
      if ! eval "$TEST_CMD" >&2; then
        echo "BLOCKED by pre-commit gate: tests failed (QUAL-1). Fix before committing." >&2
        exit 2
      fi
    fi
    if [ -n "$LINT_CMD" ]; then
      if ! eval "$LINT_CMD" >&2; then
        echo "BLOCKED by pre-commit gate: lint failed." >&2
        exit 2
      fi
    fi
    if [ -n "$TYPECHECK_CMD" ]; then
      if ! eval "$TYPECHECK_CMD" >&2; then
        echo "BLOCKED by pre-commit gate: typecheck failed." >&2
        exit 2
      fi
    fi
    # The Android app (spec 018) has its own toolchain; run it only when the commit touches it.
    if git diff --cached --name-only 2>/dev/null | grep -q '^android/'; then
      echo "pre-commit gate: running the Android unit tests and lint" >&2
      if ! (cd android && JAVA_HOME="${ANDROID_JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}" ./gradlew --console=plain -q testDebugUnitTest lintDebug) >&2; then
        echo "BLOCKED by pre-commit gate: Android tests or lint failed (QUAL-1)." >&2
        exit 2
      fi
    fi
    ;;
esac
exit 0
