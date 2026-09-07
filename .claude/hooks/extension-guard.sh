#!/usr/bin/env bash
# PostToolUse hook for Write|Edit|MultiEdit. Warns, never blocks (exit 0).
#
# The extension footguns a linter does not see yet. Each maps to a principle in
# docs/constitution/principles.md. Tune the patterns as the codebase grows;
# noise here is worse than a miss.
set -uo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
payload="$(cat)"

command -v python3 >/dev/null 2>&1 || exit 0
path="$(printf '%s' "$payload" | python3 "$here/_extract.py" path)"
content="$(printf '%s' "$payload" | python3 "$here/_extract.py" content)"

[ -n "$content" ] || exit 0

# Docs, research captures, design files and the hooks themselves are exempt: they
# describe these patterns on purpose.
case "$path" in
  */docs/*|*/research/*|*/design/*|*/.claude/*|*.md) exit 0 ;;
esac

warn() { echo "extension-guard: $1" >&2; }

# SEC-1: fetched data becoming markup.
if printf '%s' "$content" | grep -qE '(innerHTML|outerHTML)[[:space:]]*(\+)?=|insertAdjacentHTML\(|dangerouslySetInnerHTML'; then
  warn "markup assigned from a string. Anything from Bandcamp or our server reaches the DOM as text or through an escaping renderer (SEC-1)."
fi

# BP-3: the session stays in the browser.
if printf '%s' "$content" | grep -qE 'document\.cookie|chrome\.cookies\.'; then
  warn "cookie access. Nothing that authenticates as the person leaves the page context (BP-3)."
fi

# BP-5: permissions and remote code.
if printf '%s' "$content" | grep -qE '<all_urls>|\*://\*/\*'; then
  warn "a wildcard host pattern. host_permissions name bandcamp.com and our API origin only (BP-5)."
fi
if printf '%s' "$content" | grep -qE 'https?://(cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh)'; then
  warn "a CDN URL. Nothing executable loads at runtime; bundle it (BP-5)."
fi
if printf '%s' "$content" | grep -qE '\beval\(|new Function\('; then
  warn "eval. Not in an extension (BP-5)."
fi

# BP-4: selectors and Bandcamp URLs live in the adapters.
case "$path" in
  */src/host/*|*test*|*spec*|*fixture*) ;;
  */src/*)
    if printf '%s' "$content" | grep -qE 'querySelector(All)?\(|getElementById\(|getElementsByClassName\('; then
      warn "a DOM query outside src/host/. Selectors live in the adapters with a fixture test (BP-4)."
    fi
    if printf '%s' "$content" | grep -qE 'bandcamp\.com/(api/|fan_|collect_item|uncollect_item)'; then
      warn "a Bandcamp endpoint outside src/host/. Endpoints live in the adapters (BP-4, BP-2)."
    fi
    ;;
esac

# BP-8: the worker is not long-lived.
case "$path" in
  */background*|*/service-worker*|*/worker/*)
    if printf '%s' "$content" | grep -qE 'setInterval\(|setTimeout\([^,]+,[[:space:]]*[0-9]{5,}'; then
      warn "a long timer in the service worker. It is terminated after about thirty seconds idle; use chrome.alarms (BP-8)."
    fi
    if printf '%s' "$content" | grep -qE '^(let|var)[[:space:]]+[a-zA-Z_]+[[:space:]]*=[[:space:]]*(new Map|new Set|\[\]|\{\})'; then
      warn "module-level mutable state in the service worker. If it must survive, it goes to chrome.storage (BP-8)."
    fi
    ;;
esac

# BP-9: tokens, not literals, in UI code.
case "$path" in
  */src/*.tsx|*/src/*.css|*/src/*.jsx|*/src/ui/*|*/src/sidepanel/*|*/src/popup/*|*/src/content/*)
    if printf '%s' "$content" | grep -qE '#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?\b'; then
      warn "a literal hex colour in UI code. Reference the brand token (BP-9)."
    fi
    if printf '%s' "$content" | grep -qE '(#629aa0|#0cacd7|#1da0c3|#0687f5)'; then
      warn "Bandcamp's cyan or link blue on something of ours. Never (BP-9)."
    fi
    if printf '%s' "$content" | grep -qE '[^-]height:[[:space:]]*[0-9]'; then
      warn "a fixed height. Rows and bars take min-height, because text scales (BP-9)."
    fi
    ;;
esac

exit 0
