# Bandpass

**A Chrome extension that makes bandcamp.com a better place to dig for music.**

Bandpass sits on top of Bandcamp for a logged-in fan. It adds the controls the site lacks: a player that runs through the feed, the wishlist and any collection end to end, filters and marks on the feed, one-press buying at a release's minimum price, and recommendations built from who bought what. It draws in the margins of Bandcamp's page and never inside its scripts, and the person's Bandcamp session never leaves their browser.

It shipped to the Chrome Web Store in September 2026 (version 2.1.2) and has been built, one spec at a time, since then.

> Bandpass is an independent project. It is not made, endorsed or supported by Bandcamp.

## What it does

- **A player that survives navigation.** Every Bandcamp page is a full page load, so the audio lives in an offscreen document owned by the extension's worker. The bar at the bottom of the page is a projection of that state and reattaches on every load. Queue and album drawers open upward from it.
- **A feed you can filter.** A rail in the left gutter filters and orders the feed (unheard only, fans you follow bought it, purchase order, either direction), with marks on the art for what you have heard and how many tracks a release has.
- **The wishlist treatment everywhere.** Tracks, play, cart and heart on your wishlist, on any fan's collection, and on a band's or a label's own grid.
- **Recommendations.** "For you" is built nightly on the server from a graph of who bought what; "Like this" ranks albums near the one you are on. The research behind them, round by round, is in `ml/research/`.
- **An Android companion** (`android/`) for For you, playlists and the heard record on the phone.

## How it is built

| Part | What | Where |
| --- | --- | --- |
| Extension | TypeScript, Preact, [WXT](https://wxt.dev), Manifest V3 | `entrypoints/`, `src/` |
| Host adapters | The only code that knows Bandcamp's markup and endpoints, each with fixture tests | `src/host/` |
| Design system | Tokens and kit components, each styled inline and mounted in a shadow root so the host's CSS cannot reach it | `.claude/skills/bandpass-design/` |
| Server | Node 22 alone (`node:http`, `node:sqlite`), one container with a volume | `server/` |
| Night jobs | Python on [Modal](https://modal.com), reading an archive in Cloudflare R2 | `ml/jobs/` |
| Research | A rate-limited research crawler, the evaluation harness, and a log of every round | `ml/` |
| Android | Kotlin, Media3 | `android/` |

The adapters are built against captures of Bandcamp's real pages. Those captures are not in this repository: they are Bandcamp's own code and the author's logged-in pages. The fixtures cut from them, in `src/host/__fixtures__/`, are.

Three facts about the host shape everything: Bandcamp's terms forbid bulk automation, its markup can change any week, and the person's session must stay in their browser. The rules that follow from them are written down and enforced in `docs/constitution/principles.md`; the architecture is in `docs/tech/architecture.md`, and every technical and design call made along the way is in `docs/tech/decisions.md` and `design/decisions.md`.

### Built with agents, spec first

Most of this code was written with [Claude Code](https://claude.com/claude-code), driven by a small set of workflows checked into `.claude/`: `/plan-feature` writes a feature spec, has it reviewed by several reviewer personas (`.claude/agents/`) and gated against the constitution, then breaks it into tasks; `/implement` builds it test first (a failing test before any code); `/review` and `/usability-test` check it, the second on the live page. `CLAUDE.md` is what every contributor, human or agent, is held to. Each feature's spec, implementation plan and task list is in `docs/specs/NNN-name/`, so the reasoning behind every commit is readable next to it.

## Try it

```bash
pnpm install
pnpm prepare      # generates WXT's types
pnpm build        # the production bundle in dist/chrome-mv3
```

Then in Chrome: `chrome://extensions`, turn on Developer mode, **Load unpacked**, pick `dist/chrome-mv3`, and open your Bandcamp feed. Requirements: Node 22 or newer, pnpm 11, Chrome 116 or newer, and a Bandcamp account you are logged in with.

The extension works on its own. The server, the night jobs and the research crawler are only needed for For you, Like this and sync; [docs/setup.md](docs/setup.md) covers each of them, and [docs/local-dev.md](docs/local-dev.md) covers the day-to-day development loop.

## Tests

```bash
pnpm test         # vitest with happy-dom, against fixtures cut from real pages
pnpm lint
pnpm typecheck
node --test "server/*.test.mjs" "ml/**/*.test.mjs"
```

## Privacy

Bandpass calls Bandcamp's own endpoints as you, from your browser, and keeps what it learns in extension storage. Stream URLs are fetched fresh and never stored. The store build never contacts any server but Bandcamp's; the server is used by the development build only, and receives Bandpass's own data (what you have heard, your playlists), never your Bandcamp session. The full policy is in `docs/store/privacy.md`.

## The research crawler

`ml/crawler/` is published as a record of the research, not as a tool to run. **Running it against bandcamp.com requires Bandcamp's express consent.** Bandcamp's terms forbid automated access to the site, and calling a website's private endpoints in bulk without permission is wrong whatever the code allows. See [docs/setup.md](docs/setup.md#the-research-crawler) before reading further, and the licence below on responsibility.

## Licence

[MIT](LICENSE). The software is provided as is, without warranty of any kind. The author accepts no responsibility for any use or misuse of this code, including any use against Bandcamp or any other site, by anyone else.
