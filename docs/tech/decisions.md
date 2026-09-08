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
- ✅ **Calls happen from the page context with the person's session, in response to their actions.** The content script or the adapters call same-origin; the worker calls Bandcamp only when a host permission makes cookies flow and only for the same person-driven reasons (BP-2, BP-3).
- ✅ **Selectors and endpoints live in `src/host/` with fixture tests.** Fixtures are the captured snapshots in `research/`. Re-capture with `/capture-page` when a test breaks, then decide whether the adapter or the fixture moves (BP-4).
- ✅ **Custom artist domains are opt-in per site.** They cannot be matched by a bandcamp.com pattern; the extension asks for the origin when the person first uses Bandpass there (BP-5).
- ✅ **The menubar is off limits.** It is a Vue app in shadow DOM. Bandpass draws beside it, never inside it.
- ✅ **Coexist with Bandcamp Enhancement Suite.** It is installed in the dev profile and in some users' browsers. Never match `bes-` selectors, never assume a card holds only Bandcamp's nodes and ours.

## Extension

- 🔶 **WXT, TypeScript, Vitest, Playwright.** See `stack.md`. Confirm in the scaffold spec.
- ✅ **Shadow DOM roots for injected UI, brand tokens as custom properties on the root.**
- ✅ **Typed message bus, one schema per message, the worker as the only server client.**
- ✅ **Local first: write to extension storage, sync later, show pending.** (BP-7)
- ✅ **Nothing important in worker memory; alarms for timers.** (BP-8)
- ✅ **Direction 1A, in the margins (2026-09-08).** The design settled on Bandpass staying outside Bandcamp's 975 px block: `FilterRail` in the left gutter (216 px, fixed, hides below about 1250 px), `PlayerBar` fixed at the bottom (104 px, with `QueueDrawer` and `AlbumDrawer` opening upward), `FeedReceipt` above the story list, and `StoryBadge` / `TrackCount` chips on the art. The Chrome side panel is not part of this design; the surfaces card stays as reference. *Rejected: 1B, toolbar over the feed plus a player docked in the sidebar, which pushes Bandcamp's own modules down; 1C, a Bandpass route beside the feed, which needs its own empty, loading and pagination states.* The record is `explorations/feed-directions.html` in the design system.
- ✅ **The kit is React 18 with inline styles and no stylesheet (2026-09-08).** Seven components under `.claude/skills/bandpass-design/kit/`, each with a `.d.ts` contract. That settles the injected runtime question in favour of React; Preact through `preact/compat` stays an option if the content-script bundle measures badly, since nothing in the kit needs more than hooks and fragments.
- 🔶 **Kit components mount into shadow roots anyway.** The kit avoids class names so Bandcamp's CSS cannot reach it, but a shadow root at each mount point costs nothing and also stops inherited properties (`font`, `color`, `line-height`) from leaking in. Keep both.
- ⚠️ **Playback continuity across navigation.** The design draws the player *in the page*, and every Bandcamp click is a full page load, so a bar that owns its own `<audio>` stops the music on navigation, exactly like Bandcamp's player. The design's queue and "up next" assume it does not. Three ways out: (a) audio plays in an **offscreen document** owned by the worker, the queue and position live in storage, and the in-page bar is a stateless view that re-mounts on every load and re-attaches; (b) the Chrome side panel hosts audio and a copy of the bar; (c) accept that navigation stops playback. **Recommendation: (a).** It keeps the design as drawn and gives it the one thing Bandcamp cannot. Cost: an offscreen document, a media-session shim, and the bar becoming a pure projection of worker state. Blocks the player spec.
- ⚠️ **What marks a story seen.** Scrolled past, played, or explicit dismissal. Scrolled past is the least work for the person and the easiest to get wrong. Blocks `New only`.
- ⚠️ **Resetting the seen baseline.** `New only` degrades without a "Mark all as seen" action. The rail footer, beside Reset, is the natural home; not drawn yet.
- ⚠️ **Where the ranking window ends.** "Fans you follow" is only meaningful over a range that has actually been fetched, 20 stories per call, on explicit action (BP-2). The receipt has to say when the range exceeds what is loaded.
- ⚠️ **Album track counts.** Not in the feed payload. A per-release cache filled when a release page is visited, or drop `TrackCount` on stories whose release has not been seen.

## Server

- ⚠️ **Language, host, datastore, auth.** Open until the account and sync spec. Fixed constraints: no Bandcamp credentials ever (BP-3), Bandpass data keyed to our own account (SEC-2), the extension works without it (BP-7), content never in logs or analytics (BP-6).

## Open, in the order they block work

1. Playback continuity across navigation (blocks the player spec; recommendation above).
2. What marks a story seen, and the reset action (blocks `New only`).
3. Where the ranking window ends (blocks the reorder spec's receipt copy).
4. Server stack and auth (blocks sync and every cross-device feature; nothing in direction 1A needs it yet).
5. Album track counts (blocks `TrackCount` only).
