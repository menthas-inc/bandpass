# Bandpass

A Chrome extension (Manifest V3) that sits on top of bandcamp.com for a logged-in fan. It adds a player that plays the feed and the wishlist end to end, filters and marks on the feed, one-press buying at a release's minimum, and the small controls the site lacks. It draws next to Bandcamp's page, never inside its scripts, and it never sends the person's Bandcamp session anywhere.

Version 1.0 covers the fan feed and the person's own wishlist and collection pages. Account sync (spec 006) is next.

## Get dev going

Requirements: Node 22 or newer, pnpm 11, Chrome 116 or newer, a Bandcamp account you are logged in with in the profile you will use.

```bash
pnpm install
pnpm prepare        # generates .wxt/ types (scripts are off by default in .npmrc)
pnpm dev            # watch build to dist/chrome-mv3-dev; no browser is launched
```

Then in Chrome: open `chrome://extensions`, turn on Developer mode, press **Load unpacked**, and pick `dist/chrome-mv3-dev` inside this repo. Open `https://bandcamp.com/<your-name>/feed` or `https://bandcamp.com/<your-name>/wishlist`.

The loop after that:

- Change a content-script file: WXT rebuilds; reload the Bandcamp tab to see it.
- Change the worker (`src/worker/`), the offscreen document, `wxt.config.ts` or the manifest: press the extension's reload icon on `chrome://extensions`, then reload the tab.
- The popup picks up changes on its next open.

`pnpm build` makes the production bundle in `dist/chrome-mv3`, fails if the manifest differs from `manifest.expected.json`, and fails if the content script grows past 256 KB.

## Gates

```bash
pnpm test           # vitest with happy-dom, against captured fixtures
pnpm lint
pnpm typecheck
```

All three run before every `git commit` through the repo's Claude Code hook. Fix what fails; never skip the hook.

## Where things are

| Path | What |
| --- | --- |
| `src/host/` | The only code that knows Bandcamp's markup and endpoints. One adapter per page, each with fixtures under `src/host/__fixtures__/`. |
| `src/feed/`, `src/rail/`, `src/marks/` | The feed: data, the filter rail, the marks on the art. |
| `src/wishlist/` | The wishlist and collection grids: toolbar, card mounts, track enrichment, wiring. |
| `src/player/` | The player's page side: the bar, the run, the cart flow. |
| `src/worker/`, `entrypoints/` | The background worker, the offscreen audio document, the popup, the content script entry. |
| `src/scheduler/` | The one background queue every Bandcamp request goes through. |
| `.claude/skills/bandpass-design/kit/` | The design system: tokens and the kit components the extension renders. |
| `docs/specs/` | One folder per feature: feature spec, implementation spec, task list. |
| `docs/tech/decisions.md`, `design/decisions.md` | The two decision logs. |
| `docs/usability/` | Scenarios and the friction log from live runs. |
| `research/` | Captures of the real pages, with a reference document per page. |

## Working in this repo

Read `CLAUDE.md` first. It is short and it is what every contributor, human or agent, is held to. The enforced rules are in `docs/constitution/principles.md`. Feature work goes through the workflows under `.claude/commands/`: `/plan-feature`, `/implement`, `/tweak`, `/review`, `/usability-test`, `/capture-page`, `/sync-design`.

## Privacy, in one paragraph

Bandpass calls Bandcamp's own endpoints as you, from your browser, and keeps what it learns in extension storage: ids, times, counts and the small projections the features need. Stream URLs are fetched fresh and never stored. Nothing about what you listen to, own or wish for leaves the browser. The manifest asks for bandcamp.com, storage, unlimited storage and an offscreen document, and nothing else.
