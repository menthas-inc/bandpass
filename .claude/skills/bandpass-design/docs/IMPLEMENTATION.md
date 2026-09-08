# Implementing Bandpass

Handoff notes for building the extension from this design system. Direction **1A**
(`explorations/feed-directions.html`) was chosen: Bandpass stays in the margins,
Bandcamp's 975 px block never moves.

## Mount points

Zones refer to `surfaces/injected-zones.html`.

| Component | Zone | Mount |
|---|---|---|
| `FilterRail` | A · left gutter | Container prepended to `body`, `position: fixed`, `left: 8px`, top aligned to `#dash-container`. 274 px wide, sticky, viewport-bounded (needs a 1539 px viewport). |
| `PlayerBar` | F · fixed bottom bar | Container appended to `body`, `position: fixed`, full width. 104 px tall (3 border + 56 transport + 45 scrubber). Reserve it with `padding-bottom` on `#pgBd` so the last story is reachable. |
| `QueueDrawer` / `AlbumDrawer` | inside `PlayerBar` | Passed as `children`; opens upward, so the feed never reflows. |
| `FeedReceipt` | inside `FilterRail` | Passed as the rail's `receipt` prop, `compact`, so it sticks with the rail. The same node shows Rebuild's progress. |
| `StoryBadge`, `TrackCount` | on the story's `.tralbum-art-container` | One host per art spanning it (`position: absolute; inset: 0; pointer-events: none`), a flex row along the top edge, both chips `inline`. Never `.collection-item-art`: on the feed that class is the sidebar's `<img>`. |

The rail needs 1423 px of viewport (975 + 2 × (8 + 216)); below that it does not mount at all (003).
The collapsed ochre button for narrower viewports is drawn but not yet specified.

## Where each value comes from

Everything below is in `docs/FEED_REFERENCE.md` with the exact endpoint shapes.

| Prop | Source |
|---|---|
| `track`, `position`, `playing` | `#pagedata[data-blob].track_list` plus the page's own `Player` / `playerview` globals. Stream URLs are signed and expire — re-fetch before play. |
| `StoryBadge.supporters` | `also_collected_count` on the story entry. |
| `StoryBadge.following` | Intersect `story_collectors[tralbum_key]` against `collection_summary.follows.following`. |
| `TrackCount.count` | Not in the feed payload. Read from the tralbum page or cache it per release; render nothing until known. |
| `FilterRail.orders[].count` | Computed client-side over the loaded story set. |
| `FilterRail.fans` | Group the loaded stories by `fan_id`, rank by count, keep the top 10–20, fold the rest into `otherFans` / `otherCount`. |
| `FilterRail.filters` | `collection_summary.tralbum_lookup` for owned and wishlisted state. |
| `FilterRail.newCount` | Our own seen/played store (below). |

Reordering by anything other than recency means walking `POST /fan_dash_feed_updates`
backwards with `older_than` — 20 stories a call. Do it on an explicit user action,
show progress, and stop at the chosen range. Bandcamp's terms forbid bulk automation
and the site returns 429; never prefetch the whole history in the background.

## State Bandpass has to own

Bandcamp stores none of this, so it lives in `chrome.storage.local`:

- **Seen / played** — what `New only` filters on. Needs a rule for what marks a story
  seen (see the open decisions), keyed by `tralbum_type + tralbum_id`.
- **Filter selection** — order, range, filters, deselected fan ids, `newOnly`.
  Each navigation is a full page load, so this must be restored on mount.
- **Queue** — track ids plus enough metadata to render rows before streams resolve.

## Constraints to build against

- The menubar is a Vue app in shadow DOM. Add next to it, never inside it.
- Every navigation re-mounts everything. Keep mount idempotent and cheap.
- POSTs need the crumb: reuse the page's `Crumb` from the main world, or replay it.
- **Bandcamp Enhancement Suite** is a likely co-installed extension (`.bes-drawer`,
  `button.findmusic-floating-button`, `data-bes-preview`). Avoid those names, and expect
  a second floating player to be present.
- Kit components style themselves inline and ship no class names or stylesheet, so
  Bandcamp's 291 KB of CSS cannot reach them and they cannot leak into the page.
  Keep it that way — do not add a stylesheet to the kit.

## Open decisions

1. **What marks a story seen.** Scrolled past, played, or explicit dismissal. Scrolled-past
   is the least work for the user and the easiest to get wrong.
2. **Resetting the baseline.** `New only` degrades without a "Mark all as seen" action.
   The rail footer, beside Reset, is the natural home. Not built.
3. **Where the ranking window ends.** `Fans you follow` is only meaningful over a range
   we have actually fetched. The receipt should say so when the range exceeds what is loaded.
4. **Album track counts.** Worth a per-release cache, or drop `TrackCount` on stories whose
   release has not been visited.
