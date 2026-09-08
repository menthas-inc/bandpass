# Planning decisions

> Per-area decisions made during planning. Deliberately not exhaustive. The overall shape lives in `stack.md` and `architecture.md`.
>
> Status: ✅ decided · 🔶 recommended default, open to revisit · ⚠️ open, needs a call before it is built · ⛔ superseded, kept for the reasoning.
>
> Design decisions live in `design/decisions.md`. Anything with a visual result goes there. Anything technical goes here.

## Provenance

Bandpass starts from offload's harness, not its stack: the spec cycle, the reviewer panel, the constitution gate, the hooks and the worktree discipline carried over almost unchanged, because they were about how one person and an agent work rather than about what was being built. The principles were rewritten, because an extension on someone else's site has different failure modes from a product that owns its data.

## Host page

- ✅ **Bandcamp's fan endpoints are the data source, observed not documented (2026-09-07).** The feed's calls and their response shapes are in `research/feed/FEED_REFERENCE.md`. They are internal, cookie-authenticated and can change without notice. *The official API is OAuth for labels and merch partners and does not cover a fan's own collection.*
- ✅ **Calls happen from the page context with the person's session, in response to their actions.** The content script or the adapters call same-origin; the worker calls Bandcamp when a host permission makes cookies flow, for the person's actions and for the background scheduler's tasks (BP-3).
- ✅ **Selectors and endpoints live in `src/host/` with fixture tests.** Fixtures are the captured snapshots in `research/`. Re-capture with `/capture-page` when a test breaks, then decide whether the adapter or the fixture moves (BP-4).
- ✅ **Custom artist domains are opt-in per site.** They cannot be matched by a bandcamp.com pattern; the extension asks for the origin when the person first uses Bandpass there (BP-5).
- ✅ **The menubar is off limits.** It is a Vue app in shadow DOM. Bandpass draws beside it, never inside it.
- ✅ **Coexist with Bandcamp Enhancement Suite.** It is installed in the dev profile and in some users' browsers. Never match `bes-` selectors, never assume a card holds only Bandcamp's nodes and ours.

## Extension

- ✅ **WXT, TypeScript, React 18 with the kit as-is, Vitest, Playwright (2026-09-08).** The content-script bundle is measured on every production build (AC-15). **Measured 2026-09-08 at the end of 001: 160.8 KB minified**, under the 200 KB line, after moving the schemas to `zod/mini` (the full zod build alone was 50 KB). `preact/compat` stays the fallback if a later spec crosses the line; React and ReactDOM are about 135 KB of the total, so the next real saving is there.
- ✅ **Shadow DOM roots for injected UI, brand tokens as custom properties on the root.**
- ✅ **Typed message bus, one schema per message, the worker as the only server client.**
- ✅ **Local first: write to extension storage, sync later, show pending.** (BP-7)
- ✅ **Nothing important in worker memory; alarms for timers.** (BP-8)
- ✅ **Direction 1A, in the margins (2026-09-08).** The design settled on Bandpass staying outside Bandcamp's 975 px block: `FilterRail` in the left gutter (216 px, fixed; it fits only from 1423 px up, see `design/decisions.md`), `PlayerBar` fixed at the bottom (104 px, with `QueueDrawer` and `AlbumDrawer` opening upward), `FeedReceipt` above the story list, and `StoryBadge` / `TrackCount` chips on the art. The Chrome side panel is not part of this design; the surfaces card stays as reference. *Rejected: 1B, toolbar over the feed plus a player docked in the sidebar, which pushes Bandcamp's own modules down; 1C, a Bandpass route beside the feed, which needs its own empty, loading and pagination states.* The record is `explorations/feed-directions.html` in the design system.
- ✅ **The kit is React 18 with inline styles and no stylesheet (2026-09-08).** Seven components under `.claude/skills/bandpass-design/kit/`, each with a `.d.ts` contract. That settles the injected runtime question in favour of React; Preact through `preact/compat` stays an option if the content-script bundle measures badly, since nothing in the kit needs more than hooks and fragments.
- ✅ **The kit compiles from `.claude/skills/bandpass-design/kit/` directly (2026-09-08).** A Vite alias, not a copy, so a token value exists once. `.jsx` is never type-checked; the sibling `.d.ts` files are the contract.
- ✅ **Fonts are bundled (2026-09-08).** Inter Tight, Inter and IBM Plex Mono ship as woff2 in the extension and are registered with the FontFace API into each document; nothing loads from Google Fonts at runtime (BP-5), and no stylesheet enters the light DOM.
- ✅ **No service worker until a spec needs one (2026-09-08).** 001 has none: the popup asks the content script for page state directly and the switch propagates through `storage.onChanged`.
- 🔶 **Kit components mount into shadow roots anyway.** The kit avoids class names so Bandcamp's CSS cannot reach it, but a shadow root at each mount point costs nothing and also stops inherited properties (`font`, `color`, `line-height`) from leaking in. Keep both.
- ✅ **Playback lives in an offscreen document (2026-09-08).** The worker owns an offscreen page holding the `<audio>` element; the queue, current track and position live in `chrome.storage`; the in-page `PlayerBar` is a stateless projection that re-mounts on every page load and re-attaches to whatever is playing. Music survives Bandcamp's full-page navigations, which is the one thing Bandcamp's own player cannot do. *Rejected: hosting audio in the side panel (a second surface the person must keep open) and in-page audio that stops on navigation.* Cost accepted: an offscreen document, a media-session shim, and a message protocol between bar, worker and offscreen page.
- ✅ **A story is seen once its track has played for at least 10 seconds (2026-09-08).** Nothing else marks it: not scrolling past, not opening the drawer, not a visit timestamp. Keyed by `tralbum_type + tralbum_id`, written by the playback side when the threshold passes. *Rejected: scrolled-past (hides things nobody looked at) and last-visit baseline (confusing in long sessions).*
- ⚠️ **Resetting the seen baseline.** `New only` degrades without a "Mark all as seen" action. The rail footer, beside Reset, is the natural home; not drawn yet.
- ✅ **Reordering fetches exactly the chosen range, on explicit action (2026-09-08).** Picking a range and pressing Rebuild walks `fan_dash_feed_updates` back 20 stories at a time until the range is covered, shows progress, and stops. The walk is a user action, not a background task, so it runs outside the scheduler's budget. The receipt states what was loaded; if the walk is cut short (429, network), it says so and ranks what it has. *Rejected: reordering only what is already on the page (incomplete ranges) and a fixed story cap (over- or under-fetches by range).*
- ⚠️ **Album track counts.** Not in the feed payload. A per-release cache filled when a release page is visited, or drop `TrackCount` on stories whose release has not been seen.

## Server

- ⚠️ **Language, host, datastore, auth.** Open until the account and sync spec. Fixed constraints: no Bandcamp credentials ever (BP-3), Bandpass data keyed to our own account (SEC-2), the extension works without it (BP-7), content never in logs or analytics (BP-6).

- ✅ **"Mark all as seen" lives in the rail footer beside Reset (2026-09-08).** One click marks every loaded story as seen, with an undo window so a misclick is recoverable. Logged for the designer in `design/decisions.md`.
- ⛔ **Superseded 2026-09-08: BP-2, every Bandcamp request user-driven.** Retired the same day it was first amended. Bandpass will run many background tasks (track counts first, then other per-item enrichment, and whatever the later features need), so a MUST that forbids background fetching would either block the product or accumulate exceptions until it meant nothing. *Kept because the reason it existed is still true: Bandcamp's terms forbid automated collection and the site returns 429. That concern now lives in the default below and in the host-page reviewer's checks, not in a gate.*
- ✅ **Background work runs through one scheduler, and this is how it behaves (2026-09-08).** A single queue in the worker owns every Bandcamp request that a person did not directly trigger: enrichment (album track counts first, more later), refreshes, whatever comes next. Defaults, revisable per task in its spec (preset chosen 2026-09-08, "moderate"): priorities, one request in flight, at least 5 seconds between requests, at most 120 per rolling hour, pause with exponential backoff on any 429 or network error, prefer items currently on screen, runs only while a bandcamp.com tab is open and visible, and a global off switch in the popup. Each task states its rate and its worst case in its spec's Host page dependencies section, and the `host-page-reviewer` checks it. Results are cached, so a request is never repeated for the same item within its freshness window.
- ✅ **Album track counts come from the background queue (2026-09-08).** The first enrichment task: for each album on the page without a cached count, fetch `GET /api/mobile/24/tralbum_details` through the scheduler and cache per release (the same call returns the track list and stream URLs the album drawer needs in 004). `TrackCount` renders nothing until the count is known. *Rejected: fetching only when a release page is visited (chips almost never appear) and fetching on drawer open (leaves cards bare).*
- ✅ **Server after the player (2026-09-08).** Seen state, filters and the queue are local-first in `chrome.storage` through the rail and player specs. Accounts and sync arrive as spec 005 with a migration of local state. Nothing in direction 1A needs the server.

## Open, in the order they block work

1. Server stack and auth, when spec 005 starts. Constraints already fixed: never a Bandcamp credential (BP-3), Bandpass data keyed to our own account (SEC-2), the extension works without it (BP-7), content never in logs or analytics (BP-6).
