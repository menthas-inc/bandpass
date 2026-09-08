# 001 The scaffold, tasks

Ordered so each phase is verifiable before the next. Every task starts with the test it names (QUAL-3): write it, watch it fail for the right reason, then make it pass.

## Phase A, toolchain

- [x] **A1** `package.json`, `pnpm-lock.yaml`, `.npmrc` (`ignore-scripts=true`), `wxt.config.ts` (React module, manifest per impl-spec, `@kit` alias, `jsxInject`, no content-script CSS), `tsconfig.json` (strict, `allowJs` off, `@kit` paths), `vitest.config.ts` (happy-dom, WXT test plugin), `eslint.config.mjs` (typescript-eslint, `react/no-danger`, `innerHTML` / `insertAdjacentHTML` banned as errors, adherence rules as warnings for our code only). Test first: `tests/toolchain.test.ts` asserts the alias resolves `@kit/theme` and that `BP.ochre` is `#BA7517`. (AC-12, AC-13)
- [x] **A2** `scripts/make-fixture.mjs` cuts `src/host/__fixtures__/feed.html` from `research/feed/feed-snapshot.html`. Test first: `src/host/__fixtures__/fixture.test.ts` asserts the fixture contains `ol#story-list` with 10 `li.story` children and no `<template shadowrootmode>`. (AC-11)
- [x] **A3** Fonts: `public/fonts/` with Inter Tight 600, Inter (variable, covers 400 and 500), IBM Plex Mono 400 as woff2 and their OFL licence. Test first: `tests/fonts.test.ts` asserts the four files exist and are under 60 KB each. (AC-6)
- [x] **A4** `manifest.expected.json` and `scripts/check-manifest.mjs`, wired as `pnpm build`'s last step and as `pnpm check:manifest`. Test first: `tests/manifest.test.ts` asserts the expected manifest has exactly the keys and values in AC-9. (AC-9)

## Phase B, adapter and storage

- [x] **B1** `src/host/feed.ts`: `isFeedUrl`. Test first: `src/host/feed.test.ts` with `/examplefan/feed`, `/examplefan/feed/`, `/examplefan`, `/examplefan/wishlist`, a subdomain URL. (AC-11)
- [x] **B2** `findStoryList`, `countStories` against the fixture: 10; against a list emptied: 0; against a document without the list: null. (AC-2, AC-5, AC-11)
- [x] **B3** `observeStories`: appending an `li.story` to the list calls back with 11; removing all calls back with 0; the returned function disconnects. (AC-2)
- [x] **B4** `src/storage/settings.ts` with `fakeBrowser`: default `{ enabled: true }`; malformed value reads as enabled; `setEnabled(false)` persists; `onSettingsChanged` fires once per change and unsubscribes. (AC-7)
- [x] **B5** `src/messages.ts`: schemas parse the three `PageState` shapes and reject a negative or non-integer `stories`; the request schema rejects unknown types. (AC-8)

## Phase C, badge

- [x] **C1** `src/fonts.ts`: `registerFonts(doc)` adds four `FontFace`s once; a second call adds none. (AC-6)
- [x] **C2** `src/badge/Badge.tsx`: renders "10 stories" and "1 story" and "0 stories"; the count node's colour is `BP.ink`; `aria-label` reads "10 stories loaded"; no element inside is focusable. (AC-2, AC-3)
- [x] **C3** `src/badge/mount.ts`: after `mountBadge`, exactly one `[data-bandpass="badge"]` exists on `body` with a shadow root; calling it twice leaves one; a pre-existing stale host is removed; the unmount removes the host; no `<style>` or `<link>` is added to the light DOM; the host is hidden when `matchMedia` reports under 1250 px and shown when it changes. (AC-1, AC-4, AC-6)
- [x] **C4** Mount never throws: a `getCount` that throws leaves the page untouched and, in dev, logs one line. (AC-5, BP-1)
- [x] **C5** No network: mounting with `fetch` and `XMLHttpRequest` spied calls neither. (Host page dependencies)

## Phase D, entry points

- [x] **D1** `entrypoints/bandcamp.content.ts`: with the fixture document at a feed URL and settings enabled, mounts; with settings disabled, does not; a settings change to disabled unmounts and to enabled mounts; on a non-feed URL nothing mounts but the script answers page state. Test first with `fakeBrowser` and happy-dom. (AC-1, AC-7, AC-10)
- [x] **D2** Page state handler: answers `feed` with the live count and `mounted`, `feed-unreadable` when the list is missing, `bandcamp` elsewhere; ignores a message whose `sender.id` is not ours; ignores unknown types. (AC-8)
- [x] **D3** `entrypoints/popup/`: renders the switch from storage, default checked; toggling calls `setEnabled`; the status line renders each of the six strings from the corresponding state, "Not Bandcamp" when `sendMessage` rejects; the switch row is at least 44 px and has `role="switch"`. (AC-7, AC-8)

## Phase E, build, loop and closing

- [x] **E1** `pnpm build` passes the manifest check; `scripts/measure-bundle.mjs` prints the content-script size and the number goes into `docs/tech/decisions.md` with the preact/compat verdict. (AC-9, AC-15)
- [x] **E2** `docs/local-dev.md`: install, `pnpm dev`, the unpacked path, reload habits, the extension-reload gotcha. (AC-14)
- [x] **E3** `design/decisions.md` entry for the presence badge. (BP-9)
- [x] **E4** Reviewers on the diff: `code-reviewer`, `ux-reviewer`, `host-page-reviewer`, `security-reviewer`. Resolved: breakpoint corrected to 1423 px and the badge unmounted below it; `#dash-container` moved into the adapter; fonts registered only while mounted and removable; `use_dynamic_url` on the font resources; settings race (subscribe before read); cleanup made exception-safe and a mount failure no longer drops the popup listener; dead-context listeners unhook; malformed settings logged in dev; popup no longer flashes "Not Bandcamp" or a default switch while loading; badge is `role="img"` and keeps the header's bottom rule; popup body styled in HTML; session crumb stripped from the research captures; CI workflow added. Deferred: a drawn switch track instead of the native checkbox (003, with the rail); `body`/`small` type tokens in `kit/theme.js` (designer's file, noted in `design/decisions.md`); Playwright (002 or later).
- [ ] **E5** Loaded unpacked in the dev profile by the person; `/usability-test 001-scaffold` including the 1250, 1200 and 1024 px pass. (QUAL-4)
