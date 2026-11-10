// The kit's props from the player's view: pure, so the bar's rendering is testable
// without a port. Art urls are built from ids here and nowhere else in the bar.
import { createElement } from "react";
import { PlayerBar, type PlayerBarProps } from "@kit/PlayerBar/PlayerBar";
import { QueueDrawer } from "@kit/QueueDrawer/QueueDrawer";
import { AlbumDrawer } from "@kit/AlbumDrawer/AlbumDrawer";
import { artUrl, type Current, type PlayerCommand, type PlayerView, type QueueItem } from "../messages";
import { formatMoney } from "../host/cart";

export type Drawer = "none" | "queue" | "album";

/**
 * What the Album pill and drawer stand for (2026-09-09): the current release when it carries its tracks; for a single
 * track, the album it belongs to once loaded (`known` is false until then), or the track alone when it has no album.
 * `own` says the tracks are the worker's current ones, so a press is a `playTrack`; otherwise it plays in the album.
 */
export function albumOf(c: Current, album: Current | null): { release: Current; own: boolean; known: boolean } {
  if (c.tracks.length > 1 || c.releaseType === "a") return { release: c, own: true, known: true };
  if (album && album.albumId === c.albumId && album.tracks.length) return { release: album, own: false, known: true };
  const self: QueueItem = c.tracks.find((t) => t.trackId === c.trackId) ?? { trackId: c.trackId, albumId: c.albumId, bandId: c.bandId, title: c.title, artist: c.artist, artId: c.artId, duration: c.duration, num: c.num };
  return { release: { ...c, tracks: [self] }, own: true, known: c.albumId === 0 };
}

export interface BarContext {
  drawer: Drawer;
  /** The album a single track belongs to, once loaded (2026-09-09); null until then. */
  album: Current | null;
  /** A track pressed in that album: play it there. */
  onPlayIn(trackId: number): void;
  wishlisted: boolean;
  wishlistPending: boolean;
  /** Null when the artist is unknown (no follow control). */
  following: boolean | null;
  followPending: boolean;
  announce: string;
  /** False on the grids: the cards carry the tracks, so the bar has no Album pill (2026-09-09). */
  albumDrawer: boolean;
  hasTrackLink: boolean;
  hasReleaseLink: boolean;
  onCommand(c: PlayerCommand): void;
  onDrawer(d: Drawer): void;
  onWishlist(kind: "track" | "release"): void;
  onFollow(): void;
  /** Add to Bandcamp's cart at the minimum: the release behind the bar, or one of its tracks (2026-09-08). */
  onCart(kind: "track" | "release", trackId?: number): void;
  /** The bar's price picker while a cart press waits for an amount (2026-09-14). */
  pricePicker?: { amount: number; min: number; currency: string; label?: string; onChange: (amount: number) => void; onCancel: () => void; onConfirm: () => void } | null;
  inCart(kind: "track" | "release", trackId?: number): boolean;
  /** Null when there is nothing to buy (no price known, not purchasable, already owned). */
  cartPrice(kind: "track" | "release", trackId?: number): { amount: number; currency: string } | null;
  /** The person owns this key (`t<id>`, `a<id>`), from the collection summary (tweak 2026-10-14); nothing is marked when omitted. */
  owned?(key: string): boolean;
  cartPending: "release" | number | null;
  onOpen(kind: "track" | "release"): void;
  trackWishlisted?(trackId: number): boolean;
  onWishlistTrack?(trackId: number): void;
}

export const END_NOTE = "End of the feed";
/** One column in the narrower bar; eight 44 px rows before the list scrolls. */
const DRAWER_COLUMNS = 1;
const DRAWER_MAX_HEIGHT = 352;

/** A track is the person's when they bought it or the release it is on (tweak 2026-10-14). */
function ownsTrack(ctx: BarContext, c: Current, trackId: number): boolean {
  return Boolean(ctx.owned && (ctx.owned(`t${trackId}`) || (c.albumId > 0 && ctx.owned(`a${c.albumId}`))));
}

export function barProps(view: PlayerView, ctx: BarContext): PlayerBarProps {
  const c = view.current;
  const nextDisabled = view.note === END_NOTE && view.queue.length === 0;
  // On the feed the Album pill stays while anything plays (2026-09-09): a single track's shows its album, its count once known.
  const album = ctx.albumDrawer && c ? albumOf(c, ctx.album) : null;
  return {
    track: c ? { id: c.trackId, title: c.title, artist: c.artist, album: c.album, artUrl: artUrl(c.artId, 3), duration: view.duration || c.duration } : {},
    position: view.position, buffered: view.buffered, playing: view.playing,
    ...(c && ownsTrack(ctx, c, c.trackId) ? { owned: true } : {}),
    wishlisted: ctx.wishlisted, wishlistPending: ctx.wishlistPending,
    following: ctx.following ?? false, followPending: ctx.followPending,
    busy: view.busy, restored: view.restored, note: view.needsFeed ? "Open the feed or your wishlist to resume" : view.note, nextDisabled, announce: ctx.announce,
    albumCount: album?.known ? album.release.tracks.length : 0, albumPill: album !== null,
    drawer: ctx.drawer,
    // The host is what is fixed and placed under the cards; the kit draws in it.
    fixed: false,
    onPlayPause: () => ctx.onCommand({ command: view.playing ? "pause" : "resume" }),
    onPrev: () => ctx.onCommand({ command: "prev" }),
    onNext: () => ctx.onCommand({ command: "next" }),
    onSeek: (s) => ctx.onCommand({ command: "seek", position: Math.max(0, s) }),
    volume: view.volume ?? 1,
    onVolume: (level) => ctx.onCommand({ command: "volume", level: Math.max(0, Math.min(1, level)) }),
    onWishlist: () => ctx.onWishlist("track"),
    onFollow: ctx.following === null ? undefined : () => ctx.onFollow(),
    ...cartProps(view, ctx),
    pricePicker: ctx.pricePicker ?? null,
    onOpen: ctx.hasTrackLink ? () => ctx.onOpen("track") : undefined,
    onDrawer: (d) => ctx.onDrawer(d),
  };
}

function cartProps(view: PlayerView, ctx: BarContext): Pick<PlayerBarProps, "cartLabel" | "inCart" | "cartPending" | "onCart"> {
  const c = view.current; if (!c) return {};
  const price = ctx.cartPrice("release");
  const on = ctx.inCart("release");
  if (!price && !on) return {};
  const name = c.album || c.title;
  return { cartLabel: on ? "In your cart" : `Add ${name} to cart · ${formatMoney(price!.amount, price!.currency)}`, inCart: on, cartPending: ctx.cartPending === "release", onCart: () => ctx.onCart("release") };
}

/** Digit n's row in the open drawer (2026-11-10): the row that draws n, pressed as the row itself would be; null for a played row, the current, a track that cannot play, or no drawer. */
export function drawerRow(view: PlayerView, ctx: Pick<BarContext, "drawer" | "albumDrawer" | "album">, n: number): { command: PlayerCommand } | { playIn: number } | null {
  const c = view.current;
  if (ctx.drawer === "queue") {
    const i = n - 1 - view.history.length - (c ? 1 : 0);
    if (i < 0) return null;
    if (i < view.queue.length) return { command: { command: "playQueued", index: i } };
    const u = view.upcoming[i - view.queue.length];
    return u ? { command: { command: "playRun", key: u.key } } : null;
  }
  if (ctx.drawer !== "album" || !ctx.albumDrawer || !c) return null;
  const a = albumOf(c, ctx.album); const t = a.release.tracks[n - 1];
  if (!t || t.streamable === false) return null;
  return a.own ? { command: { command: "playTrack", trackId: t.trackId } } : { playIn: t.trackId };
}

export function renderBar(view: PlayerView, ctx: BarContext) {
  const c = view.current;
  let drawer = null;
  if (ctx.drawer === "queue") {
    const row = (q: { trackId: number; title: string; artist: string; artId: number; duration: number }) => ({ id: q.trackId, title: q.title, artist: q.artist, artUrl: artUrl(q.artId, 3), duration: q.duration });
    drawer = createElement(QueueDrawer, {
      columns: DRAWER_COLUMNS, maxHeight: DRAWER_MAX_HEIGHT,
      history: view.history.map(row),
      current: c ? row(c) : undefined,
      tracks: view.queue.map(row),
      upcoming: view.upcoming.map((u) => ({ key: u.key, title: u.title, artist: u.artist, artUrl: artUrl(u.artId, 3) })),
      onClear: () => ctx.onCommand({ command: "clear" }),
      onShuffle: () => ctx.onCommand({ command: "shuffle" }),
      onPlay: (_t: object, i: number) => ctx.onCommand({ command: "playQueued", index: i }),
      onRemove: (_t: object, i: number) => ctx.onCommand({ command: "dequeue", index: i }),
      onPlayUpcoming: (u: object) => ctx.onCommand({ command: "playRun", key: (u as { key: string }).key }),
      onSkipUpcoming: (u: object) => ctx.onCommand({ command: "skipRun", key: (u as { key: string }).key }),
    });
  } else if (ctx.drawer === "album" && ctx.albumDrawer && c) {
    // The current release, or the album a single track belongs to (2026-09-09); the track alone until that album is known.
    const a = albumOf(c, ctx.album); const rel = a.release;
    drawer = createElement(AlbumDrawer, {
      columns: DRAWER_COLUMNS, maxHeight: DRAWER_MAX_HEIGHT,
      album: { title: rel.album || rel.title, artist: rel.artist, label: rel.label, year: rel.year, artUrl: artUrl(rel.artId, 3) },
      tracks: rel.tracks.map((t) => { const p = ctx.cartPrice("track", t.trackId); return { id: t.trackId, n: t.num, title: t.title, duration: t.duration, ...(p ? { price: p.amount } : {}), ...(t.streamable === false ? { streamable: false } : {}) }; }),
      currentId: c.trackId,
      currency: ctx.cartPrice("release")?.currency ?? rel.tracks.map((t) => ctx.cartPrice("track", t.trackId)?.currency).find(Boolean),
      inCartIds: rel.tracks.filter((t) => ctx.inCart("track", t.trackId)).map((t) => t.trackId),
      ...(ctx.owned ? { ownedIds: rel.tracks.filter((t) => ownsTrack(ctx, rel, t.trackId)).map((t) => t.trackId) } : {}),
      cartPendingId: typeof ctx.cartPending === "number" ? ctx.cartPending : undefined,
      onCartTrack: (t: object) => ctx.onCart("track", (t as { id: number }).id),
      following: ctx.following ?? false, followPending: ctx.followPending,
      wishlistedTrackIds: ctx.trackWishlisted ? rel.tracks.filter((t) => ctx.trackWishlisted!(t.trackId)).map((t) => t.trackId) : [],
      onWishlistTrack: ctx.onWishlistTrack ? (t: object) => ctx.onWishlistTrack!((t as { id: number }).id) : undefined,
      onFollow: ctx.following === null ? undefined : () => ctx.onFollow(),
      onOpen: ctx.hasReleaseLink ? () => ctx.onOpen("release") : undefined,
      onPlayTrack: (t: object) => { const id = (t as { id: number }).id; if (a.own) ctx.onCommand({ command: "playTrack", trackId: id }); else ctx.onPlayIn(id); },
    });
  }
  return createElement(PlayerBar, barProps(view, ctx), drawer);
}
