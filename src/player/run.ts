// The run: what plays after what, decided once when the person presses play, from
// the cards as the list stands (visible ones, present order), never from the page
// again (docs/tech/decisions.md, 004).
import type { StoryCard } from "../host/feed";
import type { Current, QueueItem, RunItem, Stream } from "../messages";
import type { ReleaseStreams } from "../host/streams";

/** `anyTrack` (the recommendations, 2026-09-10 night): a card whose track is not known yet stays in the run with 0, and the player takes its first streamable track when it gets there. */
export function toRunItem(card: StoryCard, anyTrack = false): RunItem | null {
  if (!card.featuredTrackId && !anyTrack) return null;
  return { key: card.key, type: card.type, id: card.tralbumId, bandId: card.bandId, featuredTrackId: card.featuredTrackId, title: card.title, artist: card.artist, artId: card.artId };
}

/**
 * Visible cards with a playable track, in order, cursor at the pressed one. With `window`
 * (the grids, 005) a list longer than the cap is cut around the pressed card so play past
 * the cap works; without it the cap cuts from the top (the feed's rule).
 */
export function buildRun(cards: StoryCard[], pressed: StoryCard, cap = 800, opts: { window?: boolean; anyTrack?: boolean } = {}): { items: RunItem[]; cursor: number } | null {
  const all: RunItem[] = [];
  let cursor = -1;
  // Cards are re-read from the page on every scan, so the pressed one is matched by its element.
  for (const c of cards) {
    const isPressed = c.li === pressed.li;
    if (c.li.hasAttribute("data-bandpass-hidden") && !isPressed) continue;
    const item = toRunItem(c, opts.anyTrack);
    if (!item) continue;
    if (isPressed) cursor = all.length;
    all.push(item);
    if (!opts.window && all.length >= cap) break;
  }
  if (cursor < 0 || cursor >= cap && !opts.window) return null;
  if (all.length <= cap) return { items: all, cursor };
  const start = Math.max(0, Math.min(cursor - Math.floor(cap / 2), all.length - cap));
  return { items: all.slice(start, start + cap), cursor: cursor - start };
}

/** The worker's view of a release reached by the run, from the play-time projection. */
export function toCurrent(storyKey: string, release: ReleaseStreams, startTrackId: number, fallback: { title: string; artist: string; artId: number }): { current: Current; streams: Stream[]; startTrackId: number } | null {
  // The card's artist is what Bandcamp prints ("by Mata Disk"); the release call's `tralbum_artist` can be the label account.
  const artist = fallback.artist || release.artist;
  const tracks: QueueItem[] = release.tracks.map((t) => ({ trackId: t.id, albumId: release.albumId, bandId: release.bandId, title: t.title, artist, artId: release.artId || fallback.artId, duration: t.duration, num: t.num, ...(t.price !== undefined ? { price: t.price } : {}), ...(t.url ? {} : { streamable: false }) })).slice(0, 100);
  // Only the kept tracks' streams (2026-10-10): a 150-track sample pack sent more streams than the message carries and nothing played.
  const kept = new Set(tracks.map((t) => t.trackId));
  const streams: Stream[] = release.tracks.filter((t) => t.url && kept.has(t.id)).map((t) => ({ trackId: t.id, url: t.url! }));
  const hasStream = (t: QueueItem) => streams.some((s) => s.trackId === t.trackId);
  const asked = tracks.find((t) => t.trackId === startTrackId);
  // The asked track, or the first streamable one after it, or the first streamable at all.
  const start = asked && hasStream(asked) ? asked : (asked ? tracks.slice(tracks.indexOf(asked)).find(hasStream) : undefined) ?? tracks.find(hasStream);
  if (!start) return null;
  const current: Current = {
    storyKey, trackId: start.trackId, albumId: release.albumId, bandId: release.bandId,
    title: start.title || fallback.title, artist, album: release.type === "a" ? release.title : "", artId: release.artId || fallback.artId,
    duration: start.duration, num: start.num, tracks, streamingLimit: release.streamingLimit,
    label: release.label || undefined, year: release.releaseDate ? new Date(release.releaseDate * 1000).getUTCFullYear() : undefined,
    releaseType: release.type, purchasable: release.purchasable, ...(release.setPrice !== undefined ? { setPrice: release.setPrice } : {}),
    ...(release.price !== undefined ? { price: release.price } : {}), ...(release.currency ? { currency: release.currency } : {}),
  };
  return { current, streams, startTrackId: start.trackId };
}

/** What a card is matched against: the player's current. */
export type PlayingCard = Pick<Current, "storyKey" | "trackId" | "albumId">;
/**
 * Whether a card is the one playing (bug 2026-10-14): the card the play came from, the playing track's own card, and its
 * album's card whichever of the album's tracks plays. Every surface lights its cards by this, not by the story key alone.
 */
export function playsCard(c: PlayingCard | null | undefined, key: string): boolean {
  if (!c) return false;
  return key === c.storyKey || key === `t${c.trackId}` || (c.albumId > 0 && key === `a${c.albumId}`);
}

export function toQueueItem(card: StoryCard, release: ReleaseStreams | null): QueueItem | null {
  const t = release?.tracks.find((x) => x.id === card.featuredTrackId);
  if (!t) return null;
  return { trackId: t.id, albumId: release!.albumId, bandId: release!.bandId, title: t.title || card.title, artist: release!.artist || card.artist, artId: release!.artId || card.artId, duration: t.duration, num: t.num };
}
