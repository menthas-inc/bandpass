# 001 The scaffold, impl spec

## Surfaces and tracks

- **Host page**: `entrypoints/bandcamp.content.ts`, the content script. Runs on `https://*.bandcamp.com/*` at `document_idle`. Detects the feed through the adapter, mounts the badge when on and detected, listens for storage changes.
- **Popup**: `entrypoints/popup/`, React. The switch and the status line.
- **Background**: none in 001. No `background` key in the manifest.
- **Server**: none.

## Toolchain

WXT 0.21 with `@wxt-dev/module-react`, TypeScript strict, React 18. Vitest with `happy-dom` and WXT's `fakeBrowser` for `chrome.*`. ESLint flat config with typescript-eslint, `react/no-danger`, and a `no-restricted-syntax` ban on `innerHTML` / `outerHTML` assignment and `insertAdjacentHTML`; the design-system adherence rules from `_adherence.oxlintrc.json` are loaded as warnings for `src/**` and `entrypoints/**`, never for the kit itself. pnpm with a committed lockfile; `.npmrc` sets `ignore-scripts=true` and the one needed script, `wxt prepare`, is our own `postinstall` invoked explicitly by `pnpm prepare` in CI and documented in `docs/local-dev.md`.

The kit is compiled from `.claude/skills/bandpass-design/kit/` through a Vite alias `@kit`; `esbuild.jsxInject` supplies `React` for the kit's `.jsx`, and TypeScript resolves the sibling `.d.ts` contracts through the same alias (`allowJs` off, so the `.jsx` is never type-checked, only its declarations). Nothing under `src/` copies a kit file or a token value.

## Host page dependencies

| Field | Value |
| --- | --- |
| Pages | Content script on `https://*.bandcamp.com/*`. Mounts only on the fan feed. |
| Feed detection | `location.hostname === "bandcamp.com"` and `location.pathname` matches `^/[^/]+/feed/?$` (adapter `isFeedUrl`). Readability: `ol#story-list` present (adapter `findStoryList`). |
| Selectors | `ol#story-list` (the list Bandcamp's own JS empties and refills), `:scope > li.story` (count), `#dash-container` (the rail's anchor and the 975 px block). All owned by `src/host/feed.ts`. Fixture: `src/host/__fixtures__/feed.html`, cut from `research/feed/feed-snapshot.html` by `scripts/make-fixture.mjs` (keeps `#dash-container` and its subtree, drops the declarative shadow DOM, styles and images). |
| Endpoints | None. A test asserts `fetch` and `XMLHttpRequest` are never called by Bandpass code during mount. |
| Page data | None in 001. |
| Rate | Zero requests. |
| When it breaks | List absent on a feed URL: no mount, popup says "Feed · can't read this page". List present but items renamed: count reads 0; the fixture test is what catches the rename first (BP-4). Bandcamp refilling the list (`#story-list.empty()` then append) is handled by observing the list itself with a `MutationObserver` on `childList`, so the count follows. |
| Foreign nodes | Bandcamp Enhancement Suite's `.bes-drawer`, `button.findmusic-floating-button` and any `bes-` class are never matched. The badge assumes other fixed elements exist; its `z-index` is 2147482000, below the player bar's reserved 2147483000. |

## Data and sync

Local only. `chrome.storage.local` key `settings` holding `{ enabled: boolean }`, validated with zod on read; a missing or malformed value reads as `{ enabled: true }`. Never `storage.sync`. Nothing from the page is stored: no count, no name, no URL. No server.

## Permissions

`permissions: ["storage"]` for the switch. `host_permissions: ["https://*.bandcamp.com/*"]` so the content script runs on the fan pages and on artist pages; the content script makes every Bandcamp request from inside the page, and the worker makes none (the `tabs.query` use this once also served is gone, 2026-09-09). `web_accessible_resources`: the three font files, `matches` the same pattern, `use_dynamic_url: true` so a page cannot probe a stable extension URL to detect the install. `icons`: the brand mark at 16, 32, 48 and 128 from `design/bandpass-brand/png/`, the pixel-tuned sizes; not a permission, listed so the manifest lock stays exact. Nothing else. `https` only: a plain-http Bandcamp URL never gets the script.

## Interfaces

**Storage** (`src/storage/settings.ts`): `getSettings(): Promise<Settings>`, `setEnabled(on: boolean): Promise<void>`, `onSettingsChanged(cb: (s: Settings) => void): () => void` wrapping `chrome.storage.onChanged` for area `local`, key `settings`.

**Message** (`src/messages.ts`), one request from popup to content script, validated with zod on both ends, and `sender.id === chrome.runtime.id` checked by the receiver:

```
PageStateRequest  { type: "bandpass/page-state" }
PageState         { kind: "feed", stories: number, mounted: boolean }
                | { kind: "feed-unreadable" }
                | { kind: "bandcamp" }
```

The popup sends it with `chrome.tabs.sendMessage(tabId, …)` after `chrome.tabs.query({ active: true, currentWindow: true })`; a rejected promise (no receiver) is "Not Bandcamp". `stories` is coerced to a non-negative integer before rendering. The response carries no name, id or URL.

**Adapter** (`src/host/feed.ts`): `isFeedUrl(loc: Location | URL): boolean`, `findStoryList(root: ParentNode): HTMLOListElement | null`, `countStories(list: HTMLOListElement): number`, `observeStories(list, cb): () => void`.

**Mount** (`src/badge/mount.ts`): `mountBadge(doc, getCount): () => void` creates `<div data-bandpass="badge">` with an open shadow root, renders `Badge` (React) into it, positions the host from the adapter's `hostContainerTop`, mounts only when `matchMedia("(min-width: 1423px)")` matches and unmounts when it stops matching, registers the fonts on attach and removes them on detach, and returns an unmount that removes the host. `mountBadge` first removes any existing `[data-bandpass="badge"]`. Every entry point is wrapped so an exception logs (dev only) and never propagates.

**Badge** (`src/badge/Badge.tsx`): composes `IconMark` and the wordmark exactly as `FilterRail`'s header does, with the count in `BP.ink` and mono, `aria-label="N stories loaded"`, `role="status"` on the host content, `user-select: none`, no focusable children.

**Fonts** (`src/fonts.ts`): registers Inter Tight 600, Inter 400 and 500, IBM Plex Mono 400 from `chrome.runtime.getURL("fonts/…woff2")` with `new FontFace(...)` into `document.fonts`, once per document, idempotent.

## Failure modes

- Extension reloaded during dev: the old content script's listeners throw "Extension context invalidated". Every listener checks `chrome.runtime?.id` first and, when it is gone, runs the controller's cleanup and stops; the new script removes the stale host on mount (AC-4).
- `tabs.sendMessage` to a tab without the script rejects: caught, rendered as "Not Bandcamp".
- Storage read fails or is malformed: treated as enabled, logged in dev.
- Fonts fail to load: text falls back to the stack in `theme.js`; nothing else changes.
- Kit import fails to compile: the build fails; there is no runtime fallback by design.

## Edge cases

- Zero stories with a present list: "0 stories" (truthful, AC-2). List absent: no badge (AC-5).
- Two feed tabs open: both react to the switch through storage (AC-7).
- Viewport resized across 1423 px: badge mounts or unmounts on the media query change without a reload.
- `#dash-container` missing while the list exists: top falls back to 166 px, the value measured on the capture.

## Constitution check

- DEV-1: one block, one switch, one message, no worker. Compliant.
- DEV-2: this document is what is built; deviations update it in the same change.
- QUAL-1, QUAL-3: every AC has a named test in `tasks.md`, written first.
- QUAL-4: `docs/usability/001-scaffold.md`, four scenarios plus the narrow-viewport pass.
- SEC-1: the count renders as a React text child; lint bans markup-from-strings; the page's DOM is treated as untrusted input to the adapter (attacker-authored artist subdomains never reach mount because only `bandcamp.com` is the feed host).
- SEC-2: not applicable, no server.
- DATA-1: storage shape above.
- BP-1: try/catch at every entry, idle when off, no Bandcamp node altered, the host on `body`.
- BP-3, BP-6: nothing leaves the browser; no logging of names, ids or URLs; dev-only logs.
- BP-4: selectors in `src/host/feed.ts` with a fixture test.
- BP-5: manifest gated against `manifest.expected.json`, https only, no remote code, CSP set.
- BP-7: local storage is the store; there is no server to be unreachable.
- BP-8: no worker in 001; nothing to keep alive.
- BP-9: the kit compiles from its one source; the badge is the rail header; logged in `design/decisions.md`.

`GATE: PASS`
