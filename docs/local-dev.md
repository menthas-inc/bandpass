# Local development

## The one loop

```
pnpm install          # once; scripts are off by default (.npmrc), so also:
pnpm prepare          # generates .wxt/ types
pnpm dev              # watch build to .output/chrome-mv3-dev (no browser is launched)
```

Then in Chrome: `chrome://extensions`, turn on Developer mode, **Load unpacked**, pick
`.output/chrome-mv3-dev` inside this repo (the production build lives in `.output/chrome-mv3`;
load that one when checking anything about permissions, the dev build carries WXT's reload
helper as a background script). Do it once. From then on:

- Change a source file: WXT rebuilds. Reload the Bandcamp tab to see it. The popup picks
  up changes on the next open.
- Change `wxt.config.ts` or the manifest: click the extension's reload icon on
  `chrome://extensions`, then reload the tab.
- A reload of the extension orphans the content script that was already on the page.
  It removes its own listeners and the new one replaces the stale badge on mount, so a
  page reload is all that is needed.

`pnpm build` makes the production bundle in `.output/chrome-mv3`, checks the manifest against
`manifest.expected.json` (the build fails on any difference, BP-5) and prints the
content-script size (AC-15).

## Gates

```
pnpm test        # vitest, happy-dom, the feed fixture
pnpm lint        # eslint: typescript, no markup-from-strings, design-system adherence
pnpm typecheck
```

The pre-commit hook runs all three once `node_modules` exists. Fix, do not skip.

## Fixture

`src/host/__fixtures__/feed.html` is cut from `research/feed/feed-snapshot.html` by
`pnpm fixture`. Re-run it after a re-capture, then see which adapter tests change.

## Fonts

Bundled in `public/fonts/` and registered with the FontFace API; nothing loads from a CDN.
`Inter.woff2` is the variable file and covers 400 and 500.

## Signing in

Bandcamp's session is the browser's. There is nothing to configure; use the profile you are
logged in with. The extension never reads or stores that session (BP-3).
