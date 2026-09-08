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

- **BP-1 (MUST): Do no harm to the host page.** Bandpass is additive. Every Bandcamp control keeps working with Bandpass on. Every Bandpass feature can be switched off. A Bandpass failure is caught at its own boundary and the page continues as if Bandpass were absent: no uncaught exception in a content script, no blocking overlay left behind, no Bandcamp handler swallowed. Rationale: the person came for Bandcamp; we are a guest.
- **BP-2 (MUST): Requests are user-driven and bounded.** Every call to bandcamp.com originates from something the person just did, or from a refresh that is bounded, rate-limited, and backs off on 429. No crawling, no background bulk fetch, no loops to warm a cache, no fan-out over a collection to enrich it. Rationale: Bandcamp's terms forbid automated collection, and the fastest way to lose the account and the product is to behave like a scraper.

  **Amended 2026-09-08: one exception, the idle enrichment queue.** After a page has mounted, a single low-priority queue may fetch per-item extras the feed payload lacks (album track counts first), under all of these limits at once: only while the tab is visible and the person is idle; one request in flight; a fixed low rate; only for items currently on the page, never walking pages or lists; a cap per page load; pause with backoff on any 429 or network error; results cached; a switch to turn it off. Anything that does not meet every limit is not the enrichment queue and is forbidden by the rule above. The decision and its reasoning are in `docs/tech/decisions.md`.
- **BP-3 (MUST): The Bandcamp session stays in the browser.** Cookies, crumbs, signed stream URLs and anything else that authenticates as the person never leave the browser and never reach our server. Our server receives Bandpass data only: identifiers, the person's own annotations and settings, sync state. Never a copy of their collection, feed or purchases in bulk. Rationale: a breach of our server must not be a breach of their Bandcamp account.
- **BP-4 (MUST): One adapter per host surface.** Every DOM selector and every Bandcamp endpoint lives in an adapter module under one folder, with contract tests against captured fixtures in `research/`. Feature code never queries the host page directly and never builds a Bandcamp URL itself. When Bandcamp changes, exactly one place changes, and the fixture test says so before a person does. Rationale: the markup is not ours and will move.
- **BP-5 (MUST): Least privilege, no remote code.** `host_permissions` name bandcamp.com and our own API origin only; never `<all_urls>`. Every permission line in the manifest is justified in the spec that introduced it. Nothing executable loads from a CDN or our server at runtime. Custom artist domains are requested on demand, per site, with the person's click. Rationale: review friction is the smallest cost; a compromised remote script running as the person on bandcamp.com is the largest.
- **BP-6 (MUST): No content egress.** Analytics events, error reports and logs carry ids, kinds, counts, latency and outcomes. Never a title, an artist, a fan name, a tag or a URL of what someone listens to, owns or wishes for. Rationale: what a person buys and listens to is theirs.
- **BP-7 (SHOULD): Local first.** The person's own Bandpass data (notes, tags, queue, seen state, filters) is written to extension storage first and works with the server unreachable. The server is sync and backup, and a sync failure is shown as pending, not as an error that blocks the action. Rationale: the extension must not be worse than the page when our server is down.
- **BP-8 (SHOULD): State outlives the service worker.** Nothing that must survive lives only in the background worker's memory: it goes to `chrome.storage`, timers go through `chrome.alarms`, and audio we own plays in an offscreen document or the side panel. Rationale: the worker is terminated after about thirty seconds idle and any design that forgets this fails intermittently.
- **BP-9 (SHOULD): Brand separation and design fidelity.** Bandpass-owned UI consumes the brand tokens in `design/bandpass-brand/`; UI drawn inside a Bandcamp card matches the host's density and type, with the brand accent on Bandpass controls only. Never Bandcamp's marks or cyan in our UI, never the two names at equal weight. When code diverges from the design, code wins and the same change appends one entry to `design/decisions.md` with **Design system impact** filled in. Rationale: three surfaces stay coherent only if there is one source for a token and one place that records why something moved.
