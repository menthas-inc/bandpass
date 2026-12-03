// The feed's story cards list their album's tracks (the person, 2026-11-10): an album story its own, a track story the
// album around it, the way the grids and the recommendation cards already do. One closed root per card at the end of
// Bandcamp's details column, drawn once the card nears the viewport and its release is cached (the art marks ask for it);
// a press plays the card from that track. No cart row: Bandcamp's own buy link is just above. Never the page's problem (BP-1).
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { WishlistExtras } from "@kit/WishlistExtras/WishlistExtras";
import type { LikeCards } from "../recommend/likeOn";
import { findStoryList, observeStories, stories, storyDetails, type StoryCard } from "../host/feed";
import type { Release } from "../host/release";
import type { FeedInfo } from "./info";
import { playsCard, type PlayingCard } from "../player/run";
import { ownShadow } from "../player/shortcuts";

export const STORY_TRACKS_SELECTOR = '[data-bandpass="story-tracks"]';
/** No cart row: `WishlistExtras` draws none for an owned release (the recommendation card's way). */
const NO_CART = "owned" as const;
const shadows = new WeakMap<HTMLElement, ShadowRoot>();
/** The closed root, for tests only. */
export function storyTracksShadow(host: HTMLElement): ShadowRoot | undefined { return shadows.get(host); }

export interface StoryTracksDeps {
  getRelease(key: string): Promise<Release | null>;
  /** 027 AC-4, A7: More like this on a story: the list's address (none while Like this is off) and the press that writes its record. A change arrives through `onDataChange`. */
  like: Pick<LikeCards, "href" | "press">;
  info: FeedInfo;
  /** Fires when a release lands; returns the unsubscribe. */
  onDataChange(cb: () => void): () => void;
  playing(): { current: PlayingCard; playing: boolean } | null;
  onPlayingChange(cb: () => void): () => void;
  onPlay(card: StoryCard, trackId: number): void;
}

/** The release a card lists: an album its own, a track its album's when the page names it, else the track itself. */
const listKey = (card: StoryCard, info: FeedInfo) => (card.type === "a" ? card.key : info.albumIdOf(card.key) ? `a${info.albumIdOf(card.key)}` : card.key);

export function startStoryTracks(doc: Document, deps: StoryTracksDeps): () => void {
  const list = findStoryList(doc);
  if (!list || typeof IntersectionObserver !== "function") return () => undefined;
  const roots = new Map<HTMLElement, { host: HTMLElement; root: Root }>();
  const near = new Set<HTMLElement>();
  let cards: StoryCard[] = [];
  let stopped = false;

  const draw = async (card: StoryCard) => {
    const r = await deps.getRelease(listKey(card, deps.info)).catch(() => null);
    const details = storyDetails(card);
    // The live pass, 2026-12-03: More like this needs only the story's key and band, which the story has; it is drawn as soon as the story is
    // near, and the tracks fill in under it when the release lands (the details job may be hundreds behind). With neither, nothing is drawn.
    const likeHref = deps.like.href(doc, card.key);
    const tracks = r?.tracks.length ? r : null;
    if (stopped || (!tracks && !likeHref) || !details) return;
    let m = roots.get(card.li);
    if (!m || !m.host.isConnected) {
      const host = doc.createElement("div"); host.dataset.bandpass = "story-tracks"; host.style.marginTop = "8px";
      details.append(host);
      const shadow = host.attachShadow({ mode: "closed" }); shadows.set(host, shadow); ownShadow(host, shadow);
      m = { host, root: createRoot(shadow) }; roots.set(card.li, m);
    }
    const p = deps.playing()?.current;
    const playingTrackId = p && playsCard(p, card.key) ? p.trackId : undefined;
    const props = {
      tracks: tracks ? tracks.tracks.map((t) => ({ id: t.id, n: t.num, title: t.title, duration: t.duration, ...(t.streamable === false ? { streamable: false } : {}) })) : [],
      // The whole list, no inner scroll: stories stack, and a list that scrolls takes the wheel from the page (019 live pass).
      ...(tracks ? { trackCount: tracks.trackCount } : {}), albumTitle: tracks?.title || card.title, cartState: NO_CART, playingTrackId, listHeight: "none" as const,
      onPlayTrack: (t: { id?: number | string }) => { try { deps.onPlay(card, Number(t.id)); } catch { /* ours */ } },
      likeHref, onLikePress: () => { deps.like.press({ key: card.key, bandId: card.bandId }); },
    };
    try { flushSync(() => m!.root.render(createElement(WishlistExtras, props))); } catch { /* never the page's problem */ }
  };
  const drawNear = () => { for (const c of cards) if (near.has(c.li)) void draw(c).catch(() => undefined); };

  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const li = e.target as HTMLElement;
      if (e.isIntersecting) { near.add(li); const c = cards.find((x) => x.li === li); if (c) void draw(c).catch(() => undefined); } else near.delete(li);
    }
  }, { rootMargin: "200% 0px" });
  const scan = () => {
    cards = stories(list);
    for (const c of cards) io.observe(c.li);
    for (const [li, m] of roots) if (!li.isConnected) { try { m.root.unmount(); } catch { /* stale */ } m.host.remove(); roots.delete(li); near.delete(li); }
  };
  scan();
  const cleanups = [observeStories(list, scan), deps.onDataChange(drawNear), deps.onPlayingChange(drawNear)];
  return () => {
    stopped = true; io.disconnect();
    for (const c of cleanups) { try { c(); } catch { /* gone */ } }
    for (const m of roots.values()) { try { m.root.unmount(); } catch { /* stale */ } m.host.remove(); }
    roots.clear();
  };
}
