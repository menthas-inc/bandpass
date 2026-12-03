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
- Smallest-change discipline comes from the user-level `ponytail` plugin, always on, subagents included. Don't restate its rules in commands or agents; cite DEV-1 where the gate applies.
- Ground non-trivial decisions in `docs/constitution/principles.md` and `docs/tech/`.
- When code and spec disagree, the spec wins. Update the code, or flag the spec as wrong.
- When code and the design disagree, the **code** wins, and the same change logs one entry in `design/decisions.md`.
- Anything visible gets a usability pass on the live page before it closes, not just a code review (QUAL-4).

## Ground truth about the host page is checked in

`research/<page>/` holds what bandcamp.com actually does: a rendered snapshot, screenshots, the page's own CSS and JS, and `*_REFERENCE.md` with the anatomy, styles and internal endpoints with observed response shapes. **Read the reference before touching an adapter, and add a fixture from the snapshot before writing a selector.** `research/feed/FEED_REFERENCE.md` is the first one. New pages are captured with `/capture-page`.

Bandcamp's fan endpoints are undocumented. What is in the reference was observed live on a given date, nothing more. Treat a shape change as expected, not as a surprise.

## The design system is checked in

`.claude/skills/bandpass-design/` is the whole design system, and its only home (the Claude Design project it was first mirrored from is being retired, 2026-11-19): `styles.css` tokens (`--bp-*` ours, `--host-*` Bandcamp's measured values, `--mark-*` the injection convention), seven kit components with `.d.ts` prop contracts, the marker convention, the feed reference, the direction study, and `docs/IMPLEMENTATION.md`, which is the handoff. It loads as a project skill, so ask for Bandpass design guidance and it reads the real tokens rather than working from memory. Change it here, with an entry in `design/decisions.md`; there is nothing to sync to.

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
- **The dev server's "Reloaded" does not mean the person's Chrome reloaded (2026-11-19).** Two live passes ran against a feed script older than the one on disk: the profile kept its copy until the extension was reloaded by hand at `chrome://extensions`. Before a live pass, prove the build on the page (the console's source line against `dist/`, or a marker); the build stamp below is still missing.
- **A reload leaves an orphaned content script in every open tab.** The old script keeps running on a dead extension context and the new one is not injected until the tab reloads. It tears itself down on `bandpass:handover` and on a dead context, but to *see* a change you still reload the tab; a build stamp that survives the dev build is still missing (`__BANDPASS_BUILD__` is not defined in dev).
- **A microtask is not "after this event".** Browsers run microtasks between event listeners, so a flag set in a capture listener and cleared in a microtask is already gone when the target's handler runs. happy-dom dispatches synchronously and hides this; the trusted-click gate on the wishlist cards shipped broken for an hour because of it. Clear per-event state in a bubble-phase listener.
- **Bandcamp answers scripts with a "Client Challenge" page (2026-10-17).** Any client that is not a browser gets it, from any IP; headers do not help, and we do not script around a bot check. Crawling for research runs in a real Chrome driven by the worker on the Whatbox slot (`ml/crawler/worker/`, spec 024; `ml/README.md`); a challenge pauses the crawl and nothing works around it.
- **The dev build needs `pnpm dev` running.** `dist/chrome-mv3-dev`'s pages (the offscreen audio page among them) load their scripts from `localhost:3000`; with the watcher stopped the player says "Could not start the player" (2026-11-17).
- **Capturing a logged-in page needs a hand-off, not a fetch.** Chrome gates page-to-localhost requests behind a permission prompt and the tool output filter strips raw HTML. The working path is in `/capture-page`.

## Where things live

- Product and technical specs: `docs/specs/NNN-feature-slug/` (feature-spec, impl-spec, tasks)
- ML research log: `ml/research/` (`README.md` the routine, `FINDINGS.md` what we know, one folder a round). Read `FINDINGS.md` and the round's `QUEUE.md` before any ML work.
- Usability scenarios and the friction log: `docs/usability/`
- Enforced principles, the gate: `docs/constitution/principles.md`
- Stack, architecture, decisions: `docs/tech/`
- Host page ground truth: `research/`
- **The crawl's answers live on the server and in the locked bucket, not on the Mac.** `ml/data` is a symlink to `~/bandpass-research-data`. Its `crawl.db`, its snapshot and the November backup clone were deleted on 2026-12-02 at the person's word, after the handover (spec 024), with every answer through 838,824 on the server and sealed in `bandpass-archive`. What is left there (the upload's ledger `upload.db`, `dataset`, `exports`, `policies`, `graph`, `scenes`, `recs`, `logs`) is still not to be deleted, moved or cleaned without asking. A `git clean -x` here removes only the symlink; recreate it with `ln -s ~/bandpass-research-data ml/data`.
- Design: `design/` and the design decision log `design/decisions.md`
- Workflows: `/plan-feature`, `/implement`, `/tweak`, `/review`, `/usability-test`, `/capture-page`, `/research`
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

Live since 2026-12-03: spec 028 (`docs/specs/028-ops-dashboard/`), the operator's page hosted at `/ops` on the Railway server behind one password (its hash in `BANDPASS_OPS_PASSWORD`, the password in `~/.config/bandpass/ops.password`) and a signed cookie: the night's runs, the data, the models, the archive's copy and the crawl with its configuration, read-only but for Pause and Resume. The graph is not on it yet.

Serving since 2026-12-02: spec 024 (`docs/specs/024-crawl-off-the-mac/`), the research crawl off the Mac: the queue, its rate, the planner (`ring1` in Node, `server/planner.mjs`) and the listed fans' read on the Railway server (`server/crawl.mjs`, `BANDPASS_CRAWL=on` from answer 838,824), and a worker on the Whatbox slot (`ml/crawler/worker/`: two rootless podman containers since 2026-12-03, a real logged-out Chrome alone in one and a small program with the one key in the other, cron watchdog). The Mac's `crawl.db` is frozen (`ml/data/HANDED_OVER`), and every launchd job of the crawl on the Mac is stopped and disabled since 2026-12-03 (`com.bandpass.crawl`, the local page; `.tunnel`; `.ring1`; `.nightly`): the page is `/ops` on the server, and `node ml/crawler/server.mjs` by hand brings the local one back for the speed, the levers and the graph. The development extension's research fetcher is removed, and so are the Mac's one-time tools (backlog, handover, trial, let-go, compact, cursor-fill, snapshot; 2026-12-03, in git's history). The dataset build and the Like index include private and hidden items since 2026-12-03 (the jobs redeployed on Modal). Open: the first night on the new code (the night of 2026-12-03 did not run on Modal; the next ask is 08:50 UTC), the day-after checks (B.6), the empty fan frontier (the person's call). Where the paragraphs below speak of the Mac's crawl service holding the queue, the Mac's upload, or the research fetcher in a Chrome profile, 024 has replaced them.

Built 2026-11-27, development build only (the store build has no server): spec 023 (`docs/specs/023-for-you/`): the feed's recommendations tab is one list, **For you**, the server's nightly one, drawn only while the browser is connected; Albums, Labels and Fans, What, Taste and Seed and the learning in the browser are removed in every build; New to me filters the list; plays keep `local@1`. The graph, the collection pass and Like this stay. Open: the live pass, the person cards' dead code (C1), New to me from the night after 022 B13 and C7 (N1), whether the production build may reach the server (P1). Where the paragraphs below speak of Albums, Labels, Fans, Local or the model's score in the popup, 023 has replaced them.

Serving since 2026-12-01: spec 022 (`docs/specs/022-jobs-off-the-server/`), the night and the training as jobs on Modal reading the archive's copy in Cloudflare R2; five equal shadow nights, then `BANDPASS_JOBS=serve` and slice D the same day (the server is Node alone and runs no night; no rollback to it). The paragraph below is the shadow as it ran. Live: the copy in `bandpass-archive` (one file a thousand answers, a 90-day lock on `v1/`; the backlog copied from the Mac, the server sealing each new file a minute after it is whole); the standing check (`server/scrub.mjs`: every file read back once written and again within 30 days, `/ops` says what is wrong; the Mac's daily ledger check ended with the handover); `BANDPASS_JOBS=shadow` (the server asks at 08:50 UTC, both nights run from the same ask at 09:00, the server takes what the job made into `taken/` and compares, serving nothing from it; `recs`, `scenes`, `like` on the volume are links to `*.own`). Modal (`ml/jobs/app.py`): the CLI is signed in on the Mac for 90 days, secrets `bandpass-archive-read` and `bandpass-work`, a $30 usage limit (the Starter credit with a card). Keys: the server's R2 key is in Railway; the Mac's is `bandpass-mac-archive-read` since 2026-12-01 (object read on `bandpass-archive` only, no expiry; the backlog's read-write key lapsed), as `BANDPASS_R2_*` in the repo's git-ignored `.env`, read by name only (its one reader, `ml/crawler/backlog.mjs`, was removed with the Mac's tools on 2026-12-03; the server's scrub is the standing check). Open: seven equal shadow nights (B13), then `serve` (C7, the person's call), the restore drill (A10), the research key (C5), slice D. The Chrome gate (`~/.claude/hooks/browser-gate.py`) refuses the person's Chrome without their word.

Unreleased (2026-11-20), development build and the sideloaded phone only (the store build never contacts the server): spec 006 (`docs/specs/006-server/`): the Bandpass server on Railway (one service, a 50 GB volume): the crawl's answers uploaded from the Mac in batches, the heard record (seen and heard one mark), playlists, Not for me and plays synced between the web and the phone, and a nightly built there (49 min measured: release, lists with words, scenes, the Like index), its report at `GET /night` and on `http://127.0.0.1:8787/nights`; slice E done on the Mac (cursor column filled, the planner on its own state file and the person's own daily pages, the Mac's night only the snapshot), the restore drill and the person's removal of uploaded bodies (not before 2026-12-18) still to come. Spec 020 (`docs/specs/020-like-this-server/`): Like this ranked on the server from the whole archive, on the web and on the phone (••• in the player, or a link shared to the app). Spec 021 (`docs/specs/021-phone-for-you/`): For you and Not for me on the phone. Open: 006 B13 and C9 and 020 S3 to S5 by hand. Unreleased (2026-10-19): spec 014 (`docs/specs/014-research-rankers/`): the offline research's rankers for everyone. Albums is 012 fused with the co-purchase walk (RRF); New to me under Albums is its own walk-ordered list; a recommended album starts on its lead track (most bought on its own, then featured, then track 1); Builds, impressions and one randomised coin per page are logged for later comparison (dev options page). The live usability pass is still to run. Unreleased (2026-10-15): spec 013 (`docs/specs/013-fan-collection/`): every fan's page gets the wishlist treatment (tracks, play, cart, heart), not only the person's own; the collection tab gets a row above the grid (Purchase order, Supporters, Bought by fans you follow, each both ways; the feed's filters, Unheard only, Fans you follow bought it) and Bandpass's own grid of Bandcamp's card in Bandcamp's place while an order or filter is on; the fan's whole collection is read a hundred at a time (on its own under 500, on a press above), kept thirty days in `fancoll:`, its newest hundred to the recommendations with Recommendations on; Bandcamp's `last_token` points at the twentieth item, so every reader pages from the last item's own token (012's own-collection read is fixed by it). Unreleased (2026-10-14): spec 012 (`docs/specs/012-learned-recommendations/`): What reads Albums · Labels · Fans; Albums and Labels ranked by weights learned at every Build (tracks folded into albums, each fan's newest purchases predicted from their older ones, fans split by hash, the person always in training), Fans by 010's closeness; fan pages at a hundred items, the person's own collection read weekly, close fans' follow ids; the model's score in the popup; per-source metrics (plays carry their list's origin; wishlist, cart and purchase after a play) on the development build's options page. The live pass with the person is still to run. Version 2.4.0 (2026-10-14): spec 011 (`docs/specs/011-band-page/`): a band's or a label's own grid on its subdomain gets the wishlist treatment (tracks, play, cart, the art plays with a drawn control), calls run same-origin on the subdomain, and a play-only heard record draws one headphones chip on every card surface, fed by Bandcamp's own player on release pages too; passed live with the person, the first cart add and heart on a subdomain still to try; the feed rail's Range first. Version 2.3.0 (2026-10-08): every feed order runs both ways (press the chosen order again), an album and its track one card in the recommendations, the playing card kept under Unheard only there, the list keeping its pages when a build lands, a press on an upcoming card passing over the queue, unplayable tracks disabled in the drawer and skipped by Next, the fan card's list following the playing row. Version 2.2.1 (2026-10-07): the album drawer's queue for an album loaded on demand, a track heard inside an album marked heard in the feed, off-screen story cards skipped by the browser. Version 2.2.0 (2026-09-15): spec 010 band-level recommendations (`docs/specs/010-band-recommendations/`): the model scores releases by the bands, labels and tags the person and fans like them buy from, one discography call per band under a daily cap of 300, the item walk kept as a bonus term with its score logged; the cards say their source; a "New to me" filter; the fan card lists their purchases with a heart, an owned mark and a cart per row; the feed deduplicated to one card per item. Its live usability pass is still open. Version 2.1.2 (2026-09-14, the first public store release; 2.1 and 2.1.1 the same day, 2.0 on 2026-09-11): the release round (the price picker with a text field, the same bar on every page, the caches' short windows for what changes inside thirty days, the reviews' fixes); 2.1: the review round's deferred items closed (closed shadow roots on the rail and the marks, the scroll takeover bounded to the window's own scroll, the buyer lists read by key, the keyed tablist, the fan page's cursor and follow list observed live). 2.0: spec 009 recommendations shipped (`docs/specs/009-recommendations/`): a second feed behind a tab in the rail, in moss, built on the person's own device from a graph of who bought what (the collection pass at five seconds under the shared scheduler, the two random-walk models in the offscreen worker, the cards in Bandcamp's own story frame); the content script is split by page (feed 261 KB, fan pages 172 KB, discover 169 KB, artists' pages 60 KB). 1.8 (2026-09-10; 1.6 and 1.7 just before): the fans you follow first among a story's supporter thumbs, the job row and clear button, the receipt above the feed, keyboard shortcuts with an options page, the Album pill, a global volume column. Specs 001 to 005 and 007 shipped earlier; 008 (the following page) is planned, reviewed and parked unbuilt at the person's request. Next: the items under Open after the build in 009's tasks, and the server's open items above. `pnpm dev` watches and rebuilds; the person loads `dist/chrome-mv3-dev` unpacked and reloads the tab (the extension too, after a worker change). The open technical calls are at the bottom of `docs/tech/decisions.md`.
