// The tier-3 marks on every story's art: one host spanning the art, a flex row
// along its top edge, TrackCount left and StoryBadge right (003 AC-14). The art
// container is Bandcamp's play trigger, so the host never takes a pointer event
// and never joins the accessibility tree (BP-1). Also the place that asks the
// queue for what the marks need: release projections and buyer lists.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { HeardChip, NowPlaying, PlayCover, SupportersNote, TrackCount } from "@kit/FeedMarks/FeedMarks";
import { BP } from "@kit/theme";
import { findStoryList, observeStories, stories, supporterThumbs, type StoryCard } from "../host/feed";
import type { Release } from "../host/release";
import type { Task } from "../scheduler/queue";
import type { CollectorsEntry } from "../feed/collectorsStore";
import type { FeedInfo } from "../feed/info";
import { debounce } from "../feed/debounce";
import { playsCard, type PlayingCard } from "../player/run";
import { ownShadow } from "../player/shortcuts";
import { heardWithAlbum } from "../feed/heardStore";

const shadows = new WeakMap<HTMLElement, ShadowRoot>();
/** A mark's closed root (the chips, the supporters note with its reason), for tests and for nothing on the page (security review 2026-09-10). */
export function markShadow(host: HTMLElement): ShadowRoot | undefined { return shadows.get(host); }

export const MARKS_HOST_SELECTOR = '[data-bandpass="art-marks"]';
export const NOTE_HOST_SELECTOR = '[data-bandpass="supporters-note"]';

export interface ArtMarksDeps {
  enqueue(task: Task): Promise<void>;
  getRelease(key: string): Promise<(Release & { stale?: boolean }) | null>;
  getCollectors(keys: string[]): Promise<Map<string, CollectorsEntry>>;
  /** Null until the collection summary has answered; the badge then shows supporters only. */
  followedFans(): Promise<Set<number> | null>;
  /** A fan's page slug to their id (the page session's directory, 2026-09-10); undefined when unknown. With it, the fans you follow come first among Bandcamp's supporter thumbs, ringed. */
  fanIdOf?(slug: string | null): number | undefined;
  /** Story keys the person owns; owned items get no buyer-list task (tweak 2026-09-09). Null until known. */
  owned?(): Promise<Set<string> | null>;
  info: FeedInfo;
  /** Fires when a release or a buyer list lands; returns the unsubscribe. */
  onDataChange(cb: () => void): () => void;
  /** How long to let data changes pile up before one scan. */
  dataDebounceMs?: number;
  /** The card in the Bandpass player, if any (004); `onPlayingChange` fires when it changes, undebounced. */
  playing?(): { current: PlayingCard; playing: boolean } | null;
  onPlayingChange?(cb: () => void): () => void;
  /** The sidebar's tiles (004 AC-20): they get the playing cover only, never a task on their account. */
  tiles?(): StoryCard[];
  /** 009 slice 0: the Fans like you reason for a story key, on the supporters note; `onReasonsChange` fires when the set changes. */
  reason?(key: string): string | undefined;
  onReasonsChange?(cb: () => void): () => void;
  /** 011: the person has heard this story's release (the play-only record); `onHeardChange` fires when the record changes. */
  heard?(key: string): boolean;
  /** 2026-11-17: with it, an unheard story shows the heard chip's off state, a button that marks the story heard. */
  markHeard?(card: StoryCard): void;
  onHeardChange?(cb: () => void): () => void;
}

function debug(message: string): void {
  if (import.meta.env.DEV) console.debug(`[bandpass] art marks: ${message}`);
}

interface Marks { trackCount?: number; playing?: boolean; playBox?: { left: number; bottom: number; width: number; height: number }; heard?: boolean }

export function startArtMarks(doc: Document, deps: ArtMarksDeps): () => void {
  const list = findStoryList(doc);
  if (!list) return () => undefined;
  const roots = new Map<string, { host: HTMLElement; root: Root; last: string }>();
  const asked = new Set<string>();
  /** Stale entries asked again once per page session (host-page review 2026-09-14 evening): a failing refresh must not be re-asked on every scroll past the card. */
  const refreshed = new Set<string>();
  const observedLis = new WeakSet<Element>();
  const cleanups: Array<() => void> = [];
  let stopped = false;
  let current: StoryCard[] = [];

  // An item the person owns is not a purchase to weigh: no buyer list for it, nor for its album (an album still gets its release task for the track count).
  const tasksFor = (card: StoryCard, priority: number, owned: Set<string> | null): Task[] => {
    const out: Task[] = [];
    if (!owned?.has(card.key)) out.push({ kind: "collectors", tralbumType: card.type, tralbumId: card.tralbumId, priority, bandId: card.bandId });
    if (card.type === "a") out.push({ kind: "release", tralbumType: "a", tralbumId: card.tralbumId, bandId: card.bandId, priority });
    else {
      const albumId = deps.info.albumIdOf(card.key);
      // The album's own release too, owned or not: the card lists the album's tracks (2026-11-10).
      if (albumId) out.push({ kind: "release", tralbumType: "a", tralbumId: albumId, bandId: card.bandId, priority });
      if (albumId && !owned?.has(card.key) && !owned?.has(`a${albumId}`)) out.push({ kind: "collectors", tralbumType: "a", tralbumId: albumId, priority, bandId: card.bandId });
    }
    return out;
  };
  const ownedKeys = async (): Promise<Set<string> | null> => { try { return (await deps.owned?.()) ?? null; } catch { return null; } };

  const io = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((entries) => {
        for (const e of entries) {
          const card = current.find((s) => s.li === e.target);
          if (!card || !e.isIntersecting || stopped) continue;
          void (async () => {
            const [release, lists, owned] = await Promise.all([card.type === "a" ? deps.getRelease(card.key) : Promise.resolve(null), deps.getCollectors([card.key]), ownedKeys()]);
            for (const t of tasksFor(card, 1, owned)) {
              if (t.kind === "release" && release) { if (!release.stale || refreshed.has(card.key)) continue; refreshed.add(card.key); }
              if (t.kind === "collectors" && `${t.tralbumType}${t.tralbumId}` === card.key && lists.has(card.key)) continue;
              await deps.enqueue(t);
            }
          })().catch(() => undefined);
        }
      })
    : null;

  const unmountKey = (key: string) => {
    const entry = roots.get(key);
    if (!entry) return;
    try { entry.root.unmount(); } catch { /* stale */ }
    roots.delete(key);
    entry.host.remove();
  };

  // On the art: the playing state (a chip at the top and a cover on Bandcamp's own play control) and the
  // track count. Supporters moved beside "supported by", where the people they count are.
  const view = (card: StoryCard, m: Marks) => createElement(
    "div",
    { style: { position: "relative", width: "100%", height: "100%", pointerEvents: "none" } },
    createElement(
      "div",
      { style: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 4 } },
      // 011: one row on every surface: the playing chip first when the card is in the player (tweak 2026-10-14), then heard, then the track count.
      createElement(
        "div",
        { style: { display: "flex", alignItems: "flex-start" } },
        m.playing !== undefined ? createElement(NowPlaying, { playing: m.playing, inline: true }) : null,
        createElement(HeardChip, { inline: true, heard: Boolean(m.heard), ...(deps.markHeard ? { onMark: () => { try { deps.markHeard!(card); } catch { /* ours */ } } } : {}) }),
        m.playing === undefined ? createElement(TrackCount, { count: m.trackCount, itemType: card.type === "a" ? "album" : "track", inline: true }) : null,
      ),
    ),
    m.playing !== undefined && m.playBox ? createElement(PlayCover, { playing: m.playing, box: m.playBox }) : null,
  );
  /** Bandcamp's play control's box inside the art, measured, so the cover lands on it whatever the stylesheet says. */
  const playBox = (card: StoryCard) => {
    const b = card.playButton; const art = card.art;
    if (!b || !art) return undefined;
    const w = b.offsetWidth || 57, h = b.offsetHeight || 57;
    const left = b.offsetLeft || 0;
    const bottom = Math.max(0, (art.offsetHeight || h) - ((b.offsetTop || 0) + h));
    return { left, bottom, width: w, height: h };
  };

  // The fans you follow first among Bandcamp's thumbs, each with a thin ochre ring (2026-09-10). Bandcamp's nodes are moved
  // inside their own container and styled inline, never removed; the original order is kept per container and restored on stop.
  const originalOrder = new Map<HTMLElement, HTMLAnchorElement[]>();
  const ringed = new Set<HTMLAnchorElement>();
  let arranging = false;
  const FOLLOWED_ATTR = "data-bandpass-followed";
  const ring = (a: HTMLAnchorElement, on: boolean) => {
    const img = a.querySelector<HTMLElement>("img.thumb");
    if (on) { a.setAttribute(FOLLOWED_ATTR, ""); if (img) img.style.boxShadow = `0 0 0 1px ${BP.ochre}`; ringed.add(a); }
    else { a.removeAttribute(FOLLOWED_ATTR); if (img) img.style.boxShadow = ""; ringed.delete(a); }
  };
  const arrangeThumbs = (card: StoryCard, followed: Set<number>) => {
    if (!deps.fanIdOf) return;
    const t = supporterThumbs(card);
    if (!t) return;
    if (!originalOrder.has(t.container)) originalOrder.set(t.container, t.thumbs.map((x) => x.a));
    else {
      // Thumbs Bandcamp added since (its "more...") join the remembered order at the end.
      const known = originalOrder.get(t.container)!;
      for (const x of t.thumbs) if (!known.includes(x.a)) known.push(x.a);
    }
    const followedAnchors: HTMLAnchorElement[] = [];
    for (const x of t.thumbs) {
      const id = deps.fanIdOf(x.slug);
      const on = id !== undefined && followed.has(id);
      ring(x.a, on);
      if (on) followedAnchors.push(x.a);
    }
    if (!followedAnchors.length) return;
    const current = Array.from(t.container.children);
    const already = followedAnchors.every((a, i) => current[i] === a);
    if (already) return;
    arranging = true;
    try { for (const a of followedAnchors.slice().reverse()) t.container.prepend(a); } finally { arranging = false; }
  };
  const restoreThumbs = () => {
    arranging = true;
    try {
      for (const a of Array.from(ringed)) ring(a, false);
      for (const [container, order] of originalOrder) { if (!container.isConnected) continue; for (const a of order) if (a.parentElement === container) container.append(a); }
    } finally { arranging = false; }
    originalOrder.clear();
  };

  const notes = new Map<string, { host: HTMLElement; root: Root; last: string }>();
  const unmountNote = (id: string) => {
    const n = notes.get(id);
    if (!n) return;
    try { n.root.unmount(); } catch { /* stale */ }
    notes.delete(id);
    n.host.remove();
  };
  const noteFor = (card: StoryCard, supporters: number | undefined, following: number | undefined) => {
    const id = card.key + "@" + card.fanId;
    const more = following !== undefined && following > 1 ? following : 0;
    const reason = deps.reason?.(card.key);
    const sig = `${supporters ?? -1}:${more}:${reason ?? ""}`;
    const existing = notes.get(id);
    if ((supporters === undefined && !more && !reason) || !card.supportedBy) { if (existing) unmountNote(id); return; }
    const props = { supporters, following: more || undefined, ...(reason ? { reason } : {}) };
    if (existing && existing.host.isConnected && card.supportedBy.contains(existing.host)) {
      if (existing.last !== sig) { existing.last = sig; flushSync(() => existing.root.render(createElement(SupportersNote, props))); }
      return;
    }
    if (existing) unmountNote(id);
    const host = doc.createElement("div");
    host.setAttribute("data-bandpass", "supporters-note");
    const shadow = host.attachShadow({ mode: "closed" }); shadows.set(host, shadow); ownShadow(host, shadow); const root = createRoot(shadow);
    notes.set(id, { host, root, last: sig });
    flushSync(() => root.render(createElement(SupportersNote, props)));
    // Between Bandcamp's header line and its thumbs; after the header when it is there, first otherwise.
    if (card.supportedByHeader && card.supportedByHeader.parentElement === card.supportedBy) card.supportedByHeader.after(host);
    else card.supportedBy.prepend(host);
  };

  /** One host per card; re-renders in place when the marks change, mounts when the card is new or rebuilt. */
  const mountFor = (card: StoryCard, m: Marks) => {
    if (!card.art) return;
    const id = card.key + "@" + card.fanId;
    const sig = JSON.stringify(m);
    const existing = roots.get(id);
    if (existing && existing.host.isConnected && card.art.contains(existing.host)) {
      if (existing.last !== sig) { existing.last = sig; flushSync(() => existing.root.render(view(card, m))); }
      return;
    }
    if (existing) unmountKey(id);
    const host = doc.createElement("div");
    host.setAttribute("data-bandpass", "art-marks");
    host.setAttribute("aria-hidden", "true");
    // A transparent layer the size of the art: Bandcamp's stylesheet positions the art container.
    Object.assign(host.style, { position: "absolute", top: "0px", right: "0px", bottom: "0px", left: "0px", zIndex: "2", pointerEvents: "none" });
    const shadow = host.attachShadow({ mode: "closed" }); shadows.set(host, shadow); ownShadow(host, shadow); const root = createRoot(shadow);
    roots.set(id, { host, root, last: sig });
    flushSync(() => root.render(view(card, m)));
    card.art.append(host);
  };

  const scan = async () => {
    if (stopped) return;
    try {
      const ours = new Set(Array.from(roots.values(), (r) => r.host));
      for (const host of doc.querySelectorAll<HTMLElement>(MARKS_HOST_SELECTOR)) if (!ours.has(host)) host.remove();
      for (const [key, entry] of roots) if (!entry.host.isConnected) unmountKey(key);
      const ourNotes = new Set(Array.from(notes.values(), (n) => n.host));
      for (const host of doc.querySelectorAll<HTMLElement>(NOTE_HOST_SELECTOR)) if (!ourNotes.has(host)) host.remove();
      for (const [id, n] of notes) if (!n.host.isConnected) unmountNote(id);
      current = stories(list);
      const keys = new Set<string>();
      for (const c of current) { keys.add(c.key); const a = c.type === "t" ? deps.info.albumIdOf(c.key) : undefined; if (a) keys.add(`a${a}`); }
      const albumKeys = Array.from(new Set(current.filter((c) => c.type === "a").map((c) => c.key)));
      const [lists, followed, releaseList, owned] = await Promise.all([deps.getCollectors(Array.from(keys)), deps.followedFans(), Promise.all(albumKeys.map((k) => deps.getRelease(k))), ownedKeys()]);
      const releases = new Map(albumKeys.map((k, i) => [k, releaseList[i] ?? null]));
      for (const card of current) {
        if (io && !observedLis.has(card.li)) { observedLis.add(card.li); io.observe(card.li); }
        const release = releases.get(card.key) ?? null;
        const own = lists.get(card.key);
        if (!asked.has(card.key)) {
          asked.add(card.key);
          for (const t of tasksFor(card, 2, owned)) {
            if (t.kind === "release" && release) continue;
            if (t.kind === "collectors" && lists.has(`${t.tralbumType}${t.tralbumId}`)) continue;
            await deps.enqueue(t);
          }
        }
        const albumId = card.type === "t" ? deps.info.albumIdOf(card.key) : undefined;
        const album = albumId ? lists.get(`a${albumId}`) : undefined;
        let following: number | undefined;
        if (own && followed) {
          const ids = new Set(own.fanIds);
          for (const id of album?.fanIds ?? []) ids.add(id);
          following = 0;
          for (const id of ids) if (followed.has(id)) following++;
        }
        const supporters = own?.total ?? deps.info.supportersOf(card.key);
        const now = deps.playing?.();
        const playing = now && playsCard(now.current, card.key) ? now.playing : undefined;
        const marks: Marks = { trackCount: release && release.trackCount >= 2 ? release.trackCount : undefined, playing, playBox: playing !== undefined ? playBox(card) : undefined, ...(deps.heard && heardWithAlbum(deps.heard, card.key, card.type === "t" ? deps.info.albumIdOf(card.key) : undefined) ? { heard: true } : {}) };
        if (marks.trackCount === undefined && marks.playing === undefined && !marks.heard && !deps.markHeard) unmountKey(card.key + "@" + card.fanId);
        else mountFor(card, marks);
        noteFor(card, supporters, following);
        if (followed) arrangeThumbs(card, followed);
      }
      const now = deps.playing?.();
      for (const tile of deps.tiles?.() ?? []) {
        const playing = now && playsCard(now.current, tile.key) ? now.playing : undefined;
        if (playing === undefined) unmountKey(tile.key + "@" + tile.fanId);
        else mountFor(tile, { playing, playBox: playBox(tile) });
      }
      debug(`scan: ${current.length} cards, ${roots.size} hosts, ${lists.size} lists`);
    } catch (e) {
      debug(`scan failed: ${(e as Error).name}`);
    }
  };
  cleanups.push(observeStories(list, () => void scan()));
  // Bandcamp's "more..." appends thumbs inside a card; those get arranged too (our own moves are ignored).
  if (typeof MutationObserver !== "undefined") {
    const thumbsObserver = new MutationObserver((records) => {
      if (arranging) return;
      for (const r of records) for (const n of r.addedNodes) if (n instanceof Element && (n.matches("a.fan.pic") || n.querySelector("a.fan.pic"))) { onData(); return; }
    });
    thumbsObserver.observe(list, { childList: true, subtree: true });
    cleanups.push(() => thumbsObserver.disconnect());
  }
  const onData = debounce(() => void scan(), deps.dataDebounceMs ?? 1_500);
  cleanups.push(deps.onDataChange(onData));
  if (deps.onReasonsChange) cleanups.push(deps.onReasonsChange(() => void scan()));
  if (deps.onPlayingChange) cleanups.push(deps.onPlayingChange(() => void scan()));
  if (deps.onHeardChange) cleanups.push(deps.onHeardChange(() => void scan()));
  cleanups.push(() => onData.cancel());
  if (io) cleanups.push(() => io.disconnect());
  void scan();

  return () => {
    stopped = true;
    for (const c of cleanups.splice(0)) { try { c(); } catch { /* best effort */ } }
    for (const key of Array.from(roots.keys())) unmountKey(key);
    for (const id of Array.from(notes.keys())) unmountNote(id);
    restoreThumbs();
    for (const host of doc.querySelectorAll<HTMLElement>(`${MARKS_HOST_SELECTOR}, ${NOTE_HOST_SELECTOR}`)) host.remove();
  };
}
