---
description: Capture a logged-in bandcamp.com page into research/ as ground truth: DOM snapshot, screenshots, styles, endpoints, reference doc.
argument-hint: <url> <slug>
---
Capture **$ARGUMENTS** into `research/<slug>/`, the way `research/feed/` was made. The person's real Chrome is the source, through Claude in Chrome, because the page needs their session. Read-only on the account: navigate, scroll, read. Never click a control that changes state.

## Steps
1. `tabs_context_mcp`, open the URL in a fresh tab, wait for it to settle. Scroll through the whole page once so lazy content loads, then back to the top.
2. **Structure and styles, through JSON.** With `javascript_tool`, return structured data only: top-level body children, the container path of the main regions, bounding boxes, computed styles for the key elements, stylesheet and script URLs, the keys of `#pagedata`'s blob with sizes (never the blob), fonts, and the list of image URLs with query strings stripped. The tool output filter blocks raw HTML, base64 and anything that looks like a query string or a token, so keep URLs bare and never name a key `tokens`.
3. **Endpoints.** Download the page's JS bundles from `s4.bcbits.com` with curl (they are public) and grep them for `"/api/`, `"/fan_` and `Crumb.ajax` call sites to list the endpoints and their params. For each read endpoint the page itself calls on load or scroll, call it once from the page with `fetch` and return the response **shape** (keys, one sample entry with `streaming_url`, emails and tokens omitted), not the data.
4. **The DOM, through the clipboard.** Install a full-page click overlay whose handler serializes `document.documentElement.getHTML({serializableShadowRoots: true, shadowRoots})`, strips `<script>`, `<noscript>`, `<iframe>`, `data-blob` and `data-crumbs`, and copies the result with `execCommand('copy')` plus `navigator.clipboard.writeText`. Click it with the `computer` tool (that click supplies focus and activation), then `LC_ALL=en_US.UTF-8 pbpaste > research/<slug>/capture/<slug>-dom.html`. Fetching to localhost does not work: Chrome gates it behind a permission prompt.
5. **Offline snapshot.** Rewrite the two stylesheet links to local copies (absolute `file://` paths, since a `<base>` tag would send relative links to bandcamp.com), promote lazy-load `data-original` to `src`, and remove the other extension's nodes (`bes-drawer-overlay`, `bes-drawer`, `findmusic-floating-button`, our own overlay) by balanced-tag walking, never by a regex that stops at the first closing tag. Save as `research/<slug>/<slug>-snapshot.html`.
6. **Render.** Headless Chrome, `--headless=new --hide-scrollbars --window-size=1440,900 --force-device-scale-factor=2 --virtual-time-budget=12000 --screenshot=...`, wrapped in a subprocess timeout because it hangs on exit after writing the file. Once for the fold at 2x, once for the full page at 1x with a tall window. Downscale previews with `sips` and look at them before trusting them.
7. **Assets.** Download the images the main regions reference into `research/<slug>/assets/`, with the UI sprite.
8. **Reference doc.** Write `research/<slug>/<SLUG>_REFERENCE.md` in the shape of `research/feed/FEED_REFERENCE.md`: anatomy table with selectors and sizes, page data keys, endpoints with params and observed response shape, story or item shapes, image URL conventions, the file list. Date it.
9. Close the tab. Commit `research/<slug>/`.

End with the reference path and the three things most likely to break an adapter on this page.
