# Live browser testing from an agent session

How an agent drives the real site with the extension loaded, from this project. Written 2026-09-15 to pass along. Nothing here is specific to Bandcamp except the examples.

## Two browsers, pick the right one

- **The app's Browser pane** (`mcp__Claude_Browser__*`): a separate, clean browser with no logins and no extensions. Good for public pages, docs, a dev server (`preview_start`). Useless for anything behind a login or for an extension under test.
- **Claude in Chrome** (`mcp__claude-in-chrome__*`): the person's real Chrome, their logged-in session, their installed extensions, including the one being built when it is loaded unpacked. This is the one for testing the app. The tools are deferred: load them in one `ToolSearch` call, e.g. `select:mcp__claude-in-chrome__tabs_context_mcp,mcp__claude-in-chrome__navigate,mcp__claude-in-chrome__computer,mcp__claude-in-chrome__read_page,mcp__claude-in-chrome__find,mcp__claude-in-chrome__javascript_tool,mcp__claude-in-chrome__browser_batch,mcp__claude-in-chrome__tabs_close_mcp`.

## Getting the build in front of the browser

The extension is loaded unpacked once by the person (`chrome://extensions`, Developer mode, Load unpacked, `dist/chrome-mv3-dev`). `pnpm dev` keeps that folder rebuilt on every save. Two reload rules that cost hours when forgotten:

- A change to a content script needs the **tab** reloaded; a change to the service worker or the offscreen document needs the **extension** reloaded in `chrome://extensions`, then the tab. A rebuilt folder does nothing on its own. Ask the person to reload; the agent cannot press that button (`navigate` rewrites `chrome://` and `chrome-extension://` URLs to `https://`, so those pages are unreachable from the tools).
- The extension id is stable for an unpacked build, so its storage survives reloads. Loading a second copy from another folder (a worktree) gets a new id and empty storage. Test on the main checkout's build when the data matters.

## The loop

1. `tabs_context_mcp` with `createIfEmpty: true`, then work in the tab it gives you; open more with `tabs_create_mcp`; close every tab you opened with `tabs_close_mcp` before finishing. If a tab id comes back "not in the group", the group was dissolved: call `tabs_context_mcp` again.
2. `navigate` to the page, `computer` `wait` a few seconds, then read before acting: `read_page` (an accessibility tree with `ref_N` handles), `find` (natural-language element search), `get_page_text`, or `javascript_tool` for structured facts (return JSON: counts, classes, bounding boxes, `document.querySelectorAll('[data-myapp]').length`). Never return raw HTML or anything with a query string or a token from `javascript_tool`; the output filter blocks it and you learn nothing.
3. Act with `computer`: `left_click` by `ref` or by coordinates from the last `screenshot`, `type`, `key`, `scroll`, `hover`. Take a screenshot before clicking by coordinates; after the page changes, take another.
4. **Batch.** `browser_batch` runs a list of these in one round trip: navigate, wait, javascript, click, wait, screenshot. Use it whenever you can predict two or more steps. A batch stops at the first error.
5. Verify with `read_page` or `javascript_tool` rather than screenshots when the question is "is this text there" or "how many"; screenshots for layout and colour. `read_console_messages` and `read_network_requests` for debugging, with `pattern`/`urlPattern` filters.

## What the tools cannot do, and the workarounds

- **The tab reports itself hidden** to the page while the tools drive it, so anything gated on visibility (IntersectionObserver mounts, `document.visibilityState`, a pass that runs only in a visible tab) does not happen until a `screenshot` fronts the tab. Take one first when something "never mounts".
- **Synthetic clicks are not the person's.** A `computer` click is a real trusted click and reaches closed shadow roots and controls gated on `isTrusted`. `javascript_tool`'s `element.click()` is synthetic: fine for reading, wrong for controls that require a trusted event. Closed shadow roots cannot be queried from `javascript_tool` at all; use coordinates from a screenshot.
- **The extension's own pages** (popup, options, service worker console) are out of reach. Persist what you need to see into `chrome.storage` as counts and stage markers and read them from the page through the extension's own messaging, or ask the person for a screenshot of the popup.
- **A crashed extension process takes its consoles with it.** Stage markers written to storage before each step survive; a console does not.
- **Real actions are real.** A cart add, a wishlist, a follow, a purchase happen on the person's account. Read-only by default: never press those controls unless the person asked for exactly that press, and say what was pressed.
- **Screenshots to files** are not what `computer` `screenshot` gives you (it returns an image to look at). For files, `screencapture -x -R x,y,w,h out.png` from the shell works once the person grants Screen Recording to the app; position the window with AppleScript (`tell application "Google Chrome" to set bounds of window id N to {0, 39, 1440, 1116}`), find the viewport's top by injecting a fixed red bar at `top:0` and scanning the capture for it, and account for the tool's "Claude is debugging this browser" infobar, which shifts the viewport by about 56 px. Two feed tabs in one window: the tool's tab is not necessarily the active one; activate it by URL with AppleScript before capturing.

## Delegating a pass

A `usability-tester` subagent (read-only on the repo, drives the browser) runs the scenarios in `docs/usability/*.md` and appends a dated run to `docs/usability/log.md`. Brief it with: the build it should confirm it is looking at (a tell it can check from the page, e.g. a closed shadow root or a build stamp attribute), the pages and the exact checks, what it may and may not press, the format of the report (pass/fail per scenario, friction with a level and a one-line repro, host regressions), and "close every tab you opened". Its first sentence back should be which build it actually tested; when that is the old build, its findings are noise.

## Habits that pay

- Reload the tab after every edit you want to see; reload the extension after a worker change; say which one you did.
- Read the host page's reference doc before writing a selector, and keep every selector in the adapter with a fixture test. The live page is for verifying, not for discovering selectors by trial.
- Put diagnostics in storage or `data-` markers as counts and kinds, never names or titles, so a later session can read state without a console.
- When a step "does nothing", the usual causes in order: the tab is hidden, the click was synthetic, the build is stale, the control is gated on a setting the popup owns.
