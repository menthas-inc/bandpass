# CLAUDE.md

> Keep this file lean. If removing a line would not cause a mistake, remove it.
> This file is *passive context*. Enforced rules live in `docs/constitution/principles.md`.

## Project

**Bandpass** is a Chrome extension (Manifest V3) that sits on top of bandcamp.com for a logged-in fan. It adds controls the site lacks, reflows pages so more of the app is usable in one view, calls Bandcamp's own fan endpoints as the user, and keeps extra state locally plus on our own server for features Bandcamp does not have.

Three surfaces: **the host page** (content script drawing into bandcamp.com), **the side panel** (persistent, beside the page), **the popup** (quick toggles). Plus **the server** for sync and cross-device features.

The host is not ours. Bandcamp's terms forbid bulk automation, the markup can change any week, and the person's session must never leave their browser. Those three facts shape everything, see BP-1 to BP-5.

## How to work with me in this repo

- Be concise and direct. Surface real fork-in-the-road decisions, make the trivial calls yourself. No preamble, no restating the diff.
- **Test first.** Write the failing test for the acceptance criterion, run it and see it fail, then write the code. Red before green (QUAL-3). A test that never failed is not evidence.
- Prefer the smallest change that satisfies the spec. No speculative abstraction.
- Ground non-trivial decisions in `docs/constitution/principles.md` and `docs/tech/`.
- When code and spec disagree, the spec wins. Update the code, or flag the spec as wrong.
- When code and the design disagree, the **code** wins, and the same change logs one entry in `design/decisions.md`.
- Anything visible gets a usability pass on the live page before it closes, not just a code review (QUAL-4).

## Ground truth about the host page is checked in

`research/<page>/` holds what bandcamp.com actually does: a rendered snapshot, screenshots, the page's own CSS and JS, and `*_REFERENCE.md` with the anatomy, styles and internal endpoints with observed response shapes. **Read the reference before touching an adapter, and add a fixture from the snapshot before writing a selector.** `research/feed/FEED_REFERENCE.md` is the first one. New pages are captured with `/capture-page`.

Bandcamp's fan endpoints are undocumented. What is in the reference was observed live on a given date, nothing more. Treat a shape change as expected, not as a surprise.

## The design is checked in

- `design/bandpass-brand/` is the identity: mark, lockups, colour, type roles. `BRAND.md` is the spec.
- `design/design-system/` is the bundle synced to the Claude Design project **Bandpass Design System** (brand, host-page vocabulary, feed reference, extension surfaces). `/sync-design` pushes it.
- `design/feed-canvas/` is the sketching canvas for the feed page.
- Bandpass-owned UI uses the brand tokens. Anything drawn *inside* a Bandcamp card matches the host page's density and type, with the brand accent only on Bandpass controls. The two vocabularies are documented side by side in the design system's Foundations card.

Things that bite most often:
- Consume tokens, never retype a value. A hex in a component is a bug.
- Never Bandcamp's cyan, never Bandcamp's marks in our UI. The product is **Bandpass**; the descriptor form in `BRAND.md` is the only way the two names meet.
- Sentence case. Two UI weights, 400 and 500. No italics. Numerics in the mono face only for audio data.
- 44px hit areas even when the drawn control is smaller; `min-height`, never `height`, on rows.
- Another extension, **Bandcamp Enhancement Suite**, is installed in the dev profile. It uses the `bes-` class prefix, injects a drawer and a floating button, and adds `data-bes-preview` to cards. Never match its selectors and never assume our node is the only foreign one in a card.

## Things that have already gone wrong here

Short list. Add to it when something costs real time.

- **The menubar is shadow DOM.** `<menu-bar>` is a Vue app inside a shadow root with 364 KB of its own CSS. Nothing in the light DOM matches it; draw next to it, not inside it.
- **Every navigation is a full page load.** There is no SPA router to hook. Injected UI re-mounts per page, so cross-page state lives in extension storage or the side panel.
- **Stream URLs expire.** The `mp3-128` URLs in page data are signed. Fetch fresh before play, never cache them.
- **The other extension leaks into snapshots.** A render of the captured feed showed BES's keyboard-shortcut panel until its nodes were removed by balanced-tag walking. A regex that stops at the first `</div>` leaves the contents behind.
- **Capturing a logged-in page needs a hand-off, not a fetch.** Chrome gates page-to-localhost requests behind a permission prompt and the tool output filter strips raw HTML. The working path is in `/capture-page`.

## Where things live

- Product and technical specs: `docs/specs/NNN-feature-slug/` (feature-spec, impl-spec, tasks)
- Usability scenarios and the friction log: `docs/usability/`
- Enforced principles, the gate: `docs/constitution/principles.md`
- Stack, architecture, decisions: `docs/tech/`
- Host page ground truth: `research/`
- Design: `design/` and the design decision log `design/decisions.md`
- Workflows: `/plan-feature`, `/implement`, `/tweak`, `/review`, `/usability-test`, `/capture-page`, `/sync-design`
- Reviewer personas: `.claude/agents/`
- Mechanical gates: `.claude/hooks/` (secrets, pre-commit tests and lint, extension guard)

## Two decision logs, on purpose

- `docs/tech/decisions.md` is technical: stack, storage, sync, host-page strategy.
- `design/decisions.md` is anything with a visual result, one block per decision, newest first, with a **Design system impact** field. `none` is a valid value, a missing field is not.

## Model defaults

- Session model is chosen at launch and switched with `/model`. Opus for cross-cutting and architectural work, Sonnet for routine implementation.
- Subagents are pinned in their own definitions.

## Parallel work

- Unrelated features run in separate git worktrees and separate sessions: `.claude/scripts/new-worktree.sh <slug>`.
- `docs/constitution/`, `docs/tech/`, `design/` and `research/` are SHARED state. Edit them on `main` only.

## Status

Design phase, no extension code yet. The feed page is the first page in scope. The first specs to write are listed at the bottom of `docs/specs/README.md`; the open technical calls are at the bottom of `docs/tech/decisions.md`.
