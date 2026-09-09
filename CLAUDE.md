# CLAUDE.md

> Keep this file lean. If removing a line would not cause a mistake, remove it.
> This file is *passive context*. Enforced rules live in `docs/constitution/principles.md`.

## Project

**Bandpass** is a Chrome extension (Manifest V3) that sits on top of bandcamp.com for a logged-in fan. It adds controls the site lacks, reflows pages so more of the app is usable in one view, calls Bandcamp's own fan endpoints as the user, and keeps extra state locally plus on our own server for features Bandcamp does not have.

Three surfaces: **the host page** (content script drawing into bandcamp.com), **the side panel** (persistent, beside the page), **the popup** (quick toggles). Plus **the server** for sync and cross-device features.

The host is not ours. Bandcamp's terms forbid bulk automation, the markup can change any week, and the person's session must never leave their browser. Those three facts shape everything, see BP-1 and BP-3 to BP-5, and the background-work defaults in `docs/tech/decisions.md`.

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

## The design system is checked in

`.claude/skills/bandpass-design/` is the whole design system, mirrored from the Claude Design project **Bandpass Design System**: `styles.css` tokens (`--bp-*` ours, `--host-*` Bandcamp's measured values, `--mark-*` the injection convention), seven kit components with `.d.ts` prop contracts, the marker convention, the feed reference, the direction study, and `docs/IMPLEMENTATION.md`, which is the handoff. It loads as a project skill, so ask for Bandpass design guidance and it reads the real tokens rather than working from memory. `/sync-design` moves changes in both directions.

**Direction 1A was chosen: Bandpass stays in the margins and Bandcamp's 975 px block never moves.** `FilterRail` in the left gutter, `PlayerBar` fixed at the bottom with the queue and album drawers opening upward, `FeedReceipt` above the story list, `StoryBadge` and `TrackCount` chips on the art. `kit/overview.html` shows all of it on the real feed geometry.

**Before building any visible piece, read its component whole**, `.d.ts`, `.jsx` and `card.html`, under `kit/<Component>/`. The `.jsx` is the reference implementation to port, not a sketch. Grepping it for the one line you expect finds everything except the thing that is about to diverge.

- `design/bandpass-brand/` is the identity source: mark, lockups, colour, type roles. `BRAND.md` is the spec.
- `design/feed-canvas/` is the early sketching canvas, superseded by the kit.

Things that bite most often:
- Consume tokens, never retype a value. A hex in a component is a bug.
- Ochre marks what Bandpass owns and nothing else; Bandcamp's controls keep their blue. Three tiers: ochre top edge on a block we own, ochre left edge on a row on a host surface, a bare ink chip on host content. Never a radius, a shadow or a second accent.
- Kit components style themselves inline and ship no class names and no stylesheet, so the host's CSS cannot reach them. Keep it that way, and mount them in shadow roots anyway.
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
- **A reload leaves an orphaned content script in every open tab.** The old script keeps running on a dead extension context and the new one is not injected until the tab reloads. It tears itself down on `bandpass:handover` and on a dead context, but to *see* a change you still reload the tab; a build stamp that survives the dev build is still missing (`__BANDPASS_BUILD__` is not defined in dev).
- **A microtask is not "after this event".** Browsers run microtasks between event listeners, so a flag set in a capture listener and cleared in a microtask is already gone when the target's handler runs. happy-dom dispatches synchronously and hides this; the trusted-click gate on the wishlist cards shipped broken for an hour because of it. Clear per-event state in a bubble-phase listener.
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

## Contributing as an agent

- **Read before you touch:** this file, `docs/constitution/principles.md`, the spec folder of the feature you are on, and for anything on the host page the matching `research/<page>/*_REFERENCE.md`. For a visible piece, the kit component whole (`.d.ts`, `.jsx`, `card.html`).
- **Red before green, always.** Write the failing test, run it, see it fail, then write the code. The pre-commit hook runs `pnpm test`, `pnpm lint` and `pnpm typecheck` before every commit; never bypass it with `--no-verify`.
- **Edit and commit in separate tool calls.** The hook runs before the whole shell command, so an edit in the same command as `git commit` is not tested.
- **Worktrees:** the hook resolves `$CLAUDE_PROJECT_DIR` to the main checkout, so a commit from an agent worktree tests main's tree, not yours. Agents in worktrees leave their changes uncommitted and report; the lead applies the diff on main (`git diff --cached` in the worktree, `git apply -3` on main) and commits there.
- **Shared state lives on main only:** `docs/constitution/`, `docs/tech/`, `design/`, `research/`. Never edit them from a worktree.
- **Every Bandcamp selector and endpoint goes in `src/host/`** with a fixture test. Feature code never queries the page and never builds a Bandcamp URL.
- **Nothing that identifies the person goes into a fixture or a capture.** `src/host/__fixtures__/fixtures.test.ts` scans both; extend its patterns when you add a capture.
- **A change with a visual result** gets one entry in `design/decisions.md` with the **Design system impact** field. A technical decision goes in `docs/tech/decisions.md`. Update the feature's `tasks.md` as you go.
- **Live checks through Claude in Chrome have limits:** the tab reports itself hidden, so IntersectionObserver-driven mounts appear only after a screenshot fronts it; a synthetic click reaches our shadow roots but not every Bandcamp control (use a real click through the `computer` tool); a real cart add is a real cart add.
- **Subagents:** use them for research or for a well-fenced module with a written contract; for ordinary work, do it yourself. The person finds the overhead slower than the work.

## Status

Version 1.5 (2026-09-09): specs 001 (scaffold), 002 (feed data), 003 (rail and marks), 004 (the player), 005 (the wishlist and collection grids) and 007 (the discover page, `docs/specs/007-discover/`) shipped. 1.1 trimmed the first-run cost; 1.2 added discover, the queue as a list with a cursor, the three-second seen rule, and removed the grids' toolbar row; 1.3 was the first Chrome Web Store submission build, 1.4 the second, 1.5 the one to upload (no em-dash anywhere public, the rail's five filters in one switch block with counts): the name "Bandpass on Bandcamp", the summary "A better way to dig on Bandcamp", no em-dash in anything public (`docs/store/`), with 008 (the following page, `docs/specs/008-following/`) planned, reviewed and parked unbuilt at the person's request. Next: 006 account and sync (`docs/specs/README.md`). (A side-panel ranked list briefly held 007 and was dropped after review.) `pnpm dev` watches and rebuilds; the person loads `dist/chrome-mv3-dev` unpacked and reloads the tab (the extension too, after a worker change). The open technical calls are at the bottom of `docs/tech/decisions.md`.
