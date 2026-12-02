# Principles

> Format: each principle has an ID, a level (MUST = hard gate, SHOULD = strong default), and a one-line rationale.
> Keep these few and real. A constitution that lists everything enforces nothing.
>
> These are enforced. Passive context lives in `CLAUDE.md`; the stack lives in `docs/tech/`.

## Development (DEV)

- **DEV-1 (MUST):** The smallest change that satisfies the spec. No speculative abstraction or unused extensibility.
- **DEV-2 (MUST):** Code matches its spec. If they diverge, fix the code or amend the spec in the same change, never silently.
- **DEV-3 (SHOULD):** Prefer boring, well-understood tools over novel ones unless the spec justifies otherwise.

## Quality (QUAL)

- **QUAL-1 (MUST):** No feature merges without tests covering its acceptance criteria.
- **QUAL-2 (SHOULD):** Functions do one thing; side effects are explicit and isolated.
- **QUAL-3 (MUST): Red before green.** For any behaviour with an acceptance criterion, the failing test is written and run first, then the code that makes it pass. A test added after the fact, or one that has never been seen failing, does not count as covering the criterion. Rationale: a test that was never red proves only that it compiles.
- **QUAL-4 (SHOULD): Usability is tested on the live page.** Every feature with a visual result ships with at least one scenario in `docs/usability/` and gets a `usability-tester` pass against bandcamp.com with the extension loaded before it closes. Findings go in the friction log. Rationale: an extension is judged next to the page it sits on, and a code review cannot see that.

## Security (SEC)

- **SEC-1 (MUST):** No secrets in source. No untrusted input reaches a shell, a query, an eval or the page's DOM as markup without sanitization. Untrusted input includes everything Bandcamp returns, page data and API responses alike: it is rendered through text nodes or a templating path that escapes, never concatenated into `innerHTML`.
- **SEC-2 (MUST):** Authorization on our server is server-side, keyed to our own account, never inferred from anything the extension claims about the Bandcamp session.

## Data (DATA)

- **DATA-1 (SHOULD):** Local storage shape, server schema and sync rules are documented in the impl-spec before implementation.

## Bandpass (BP)

- **BP-1 (MUST): Do no harm to the host page.** Bandpass is additive. Every Bandcamp control keeps working with Bandpass on. Every Bandpass feature can be switched off. A Bandpass failure is caught at its own boundary and the page continues as if Bandpass were absent: no uncaught exception in a content script, no blocking overlay left behind, no Bandcamp handler swallowed. Rationale: the person came for Bandcamp; we are a guest. *Amended 2026-09-08 (spec 004):* a Bandpass control may take over a host control's behaviour where the person's intent is preserved (they pressed play; music plays), the takeover is named in the spec with the exact control it covers, and switch-off restores the original exactly. A host control is never left dead or ambiguous, and nothing is patched in the page's own world.
- **BP-2: retired 2026-09-08.** It required every Bandcamp request to be user-driven. Bandpass runs background queues by design, so the rule is gone rather than riddled with exceptions; the engineering defaults for background work are in `docs/tech/decisions.md`. The id is not reused.
- **BP-3 (MUST): The Bandcamp session stays in the browser.** Cookies, crumbs, signed stream URLs and anything else that authenticates as the person never leave the browser and never reach our server. Our server receives Bandpass data only: identifiers, the person's own marks, plays and lists by id, their settings, and sync state. Their collection, feed and purchases never reach it from their session. The research crawl's copy of public fan pages, and what is computed from it (the parsed tables, the releases, the models, the Like index, each listed fan's own list and scene scores), is held on our server, and as an operator-only copy in private storage and on job runners that keep it only for a run or as a cache the operator can delete. Stream URLs are removed on the machine that fetched an answer, before it is sent anywhere, and the server refuses an answer in which one is left. A fetching machine is never logged in to Bandcamp, holds no one's session and holds no copy of the archive. Nothing of the archive is served from one fan to another. Rationale: a breach of our server must not be a breach of their Bandcamp account. *Amended 2026-12-02 (spec 024, the person's call):* until then the sentence read "Stream URLs and private items are removed before anything leaves the Mac"; the crawl's fetching moved to a rented worker, and an item a fan's public page flags private or hidden is kept from then on, with its flag. *Amended 2026-11-24 (spec 022, the person's call):* until then the archive was held on our server alone. *Amended 2026-11-17 (spec 006, the person's call):* until then the last sentences read "identifiers, the person's own annotations and settings, sync state. Never a copy of their collection, feed or purchases in bulk", and the heard record was kept on the device in its name.
- **BP-4 (MUST): One adapter per host surface.** Every DOM selector and every Bandcamp endpoint lives in an adapter module under one folder, with contract tests against captured fixtures in `research/`. Feature code never queries the host page directly and never builds a Bandcamp URL itself. When Bandcamp changes, exactly one place changes, and the fixture test says so before a person does. Rationale: the markup is not ours and will move.
- **BP-5 (MUST): Least privilege, no remote code.** `host_permissions` name bandcamp.com and our own API origin only; never `<all_urls>`. Every permission line in the manifest is justified in the spec that introduced it. Nothing executable loads from a CDN or our server at runtime. Custom artist domains are requested on demand, per site, with the person's click. Rationale: review friction is the smallest cost; a compromised remote script running as the person on bandcamp.com is the largest.
- **BP-6 (MUST): No content egress.** Analytics events, error reports and logs carry ids, kinds, counts, latency and outcomes. Never a title, an artist, a fan name, a tag or a URL of what someone listens to, owns or wishes for. Rationale: what a person buys and listens to is theirs.
- **BP-7 (SHOULD): Local first.** The person's own Bandpass data (notes, tags, queue, seen state, filters) is written to extension storage first and works with the server unreachable. The server is sync and backup, and a sync failure is shown as pending, not as an error that blocks the action. Rationale: the extension must not be worse than the page when our server is down.
- **BP-8 (SHOULD): State outlives the service worker.** Nothing that must survive lives only in the background worker's memory: it goes to `chrome.storage`, timers go through `chrome.alarms`, and audio we own plays in an offscreen document or the side panel. Rationale: the worker is terminated after about thirty seconds idle and any design that forgets this fails intermittently.
- **BP-9 (SHOULD): Brand separation and design fidelity.** Bandpass-owned UI consumes the brand tokens in `design/bandpass-brand/`; UI drawn inside a Bandcamp card matches the host's density and type, with the brand accent on Bandpass controls only. Never Bandcamp's marks or cyan in our UI, never the two names at equal weight. When code diverges from the design, code wins and the same change appends one entry to `design/decisions.md` with **Design system impact** filled in. Rationale: three surfaces stay coherent only if there is one source for a token and one place that records why something moved.
