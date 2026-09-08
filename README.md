# Bandpass, a Chrome extension for Bandcamp

Manifest V3 Chrome extension that layers extra controls, a friendlier layout, and server-backed features on top of bandcamp.com for the logged-in fan.

## Layout

- `design/bandpass-brand.zip`: brand assets.
- `design/feed-canvas/`: working files for the Claude Design canvas "Bandcamp Feed Extension": one `.dc.html` per artboard, `canvas.json`, screenshot tiles, and the seeded `bandcamp-feed-extension.html` (published artifact).
- `research/feed/`: grounding capture of the fan feed page (2026-09-07): `FEED_REFERENCE.md` (anatomy, styles, endpoints, response shapes), `feed-snapshot.html` (self-contained DOM snapshot that renders offline with headless Chrome), `screens/`, `assets/`, and Bandcamp's own CSS/JS bundles at capture time.

## Working in this repo

Start with `CLAUDE.md`. The enforced rules are `docs/constitution/principles.md`; the workflows are `/plan-feature`, `/implement`, `/tweak`, `/review`, `/usability-test`, `/capture-page` and `/sync-design`; the reviewer panel is under `.claude/agents/`.

## Status

Design phase, no extension code yet. First specs to write are listed at the bottom of `docs/specs/README.md`; open technical calls at the bottom of `docs/tech/decisions.md`.

## Claude Design

`.claude/skills/bandpass-design/` is the bundle synced to the Claude Design project **Bandpass Design System** (brand, host-page vocabulary, feed reference cards, extension surfaces, and the feed reference doc). Re-sync from Claude Code after changing anything in it.
