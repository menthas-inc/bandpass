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
- ⚠️ **Injected UI runtime.** Preact, plain DOM, or a tiny custom renderer. Decide after measuring the content-script bundle in the scaffold.
- ⚠️ **Audio.** Whether Bandpass ever owns playback, or only drives the page's player. Owning it means an offscreen document, expiring stream URLs and a media session; driving the page's player means every navigation stops the music. Blocks the queue feature.

## Server

- ⚠️ **Language, host, datastore, auth.** Open until the account and sync spec. Fixed constraints: no Bandcamp credentials ever (BP-3), Bandpass data keyed to our own account (SEC-2), the extension works without it (BP-7), content never in logs or analytics (BP-6).

## Open, in the order they block work

1. Injected UI runtime (blocks the scaffold's content-script design).
2. Audio ownership (blocks a queue or a persistent player).
3. Server stack and auth (blocks sync and every cross-device feature).
4. Which feed feature ships first (blocks spec 003; comes out of the canvas).
