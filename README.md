# Bandpass — Chrome extension for Bandcamp

Manifest V3 Chrome extension that layers extra controls, a friendlier layout, and server-backed features on top of bandcamp.com for the logged-in fan.

## Layout

- `design/bandpass-brand.zip` — brand assets.
- `design/feed-canvas/` — working files for the Claude Design canvas "Bandcamp Feed Extension": one `.dc.html` per artboard, `canvas.json`, screenshot tiles, and the seeded `bandcamp-feed-extension.html` (published artifact).
- `research/feed/` — grounding capture of the fan feed page (2026-09-07): `FEED_REFERENCE.md` (anatomy, styles, endpoints, response shapes), `feed-snapshot.html` (self-contained DOM snapshot that renders offline with headless Chrome), `screens/`, `assets/`, and Bandcamp's own CSS/JS bundles at capture time.

## Status

Design phase. Next: pick controls on the canvas, then scaffold the extension (content script + service worker API gateway + side panel) and wire the feed endpoints listed in the reference.
