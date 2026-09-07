# Tech stack

> Recommended defaults for the scaffold spec to confirm or overturn. Status marks as in `decisions.md`. Nothing here is built yet.

## Surfaces

- **Extension** (Chrome, Manifest V3): content scripts on `*://*.bandcamp.com/*`, a background service worker, a side panel, an action popup, an offscreen document if we ever own audio playback.
- **Server**: our API for accounts, sync and features Bandcamp does not have. ⚠️ Language, host and datastore are open, see `decisions.md`.

## Extension

- 🔶 **TypeScript, strict.**
- 🔶 **WXT** as the build and dev harness (Vite underneath, MV3-aware, handles the manifest, HMR for the side panel and popup, and produces the unpacked build the usability tester loads). *Alternative: CRXJS. Plain Vite plus a hand-written manifest is the fallback if either misbehaves.*
- 🔶 **Preact or plain DOM for injected UI**, React for the side panel and popup. Injected nodes must be cheap and must not drag a framework runtime into every Bandcamp page. Decide in the scaffold spec after measuring the injected bundle.
- 🔶 **Shadow DOM for every injected Bandpass root**, so Bandcamp's global CSS cannot restyle us and ours cannot leak. Brand tokens are set as custom properties on the root.
- ✅ **One adapter folder**, `src/host/`, owning selectors, page-data reads and Bandcamp endpoint calls (BP-4). Fixtures come from `research/`.
- ✅ **Storage**: `chrome.storage.local` for settings and small state, IndexedDB (via `idb`) for anything list-shaped. `chrome.storage.session` for per-session caches. Never the worker's memory (BP-8).
- ✅ **Messaging**: one typed message bus between content scripts, side panel, popup and worker, with a schema per message (zod). The worker is the only place that talks to our server.

## Testing

- 🔶 **Vitest** for unit and adapter contract tests, with `happy-dom` loading the captured snapshots from `research/<page>/` as fixtures.
- 🔶 **Playwright** with a persistent Chromium context and the unpacked extension for end-to-end runs against a local static copy of the captured pages, so CI never talks to bandcamp.com.
- ✅ **Live usability** is a separate step, run by the `usability-tester` agent through Claude in Chrome against the real site (QUAL-4). It is not part of CI.

## Repo and tooling

- 🔶 **pnpm**, Node 22, ESLint with typescript-eslint, Prettier. Same as offload, so the muscle memory carries over.
- ✅ **Design tokens are generated**, from `design/bandpass-brand/` into a CSS custom-property file the extension imports. Never retyped.
- ✅ **CI**: lint, typecheck, unit and adapter tests, Playwright against fixtures, then a production build whose manifest is diffed against the committed one so a permission cannot slip in unnoticed (BP-5).

## Server

- ⚠️ Open. The first server spec decides. Constraints already fixed: it never receives a Bandcamp credential (BP-3), it stores Bandpass data keyed to our own account (SEC-2), and the extension works without it (BP-7).
