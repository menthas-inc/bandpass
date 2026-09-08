// The tier-3 marks on every story's art: one host spanning the art, a flex row
// along its top edge, TrackCount left and StoryBadge right (003 AC-14). The art
// container is Bandcamp's play trigger, so the host never takes a pointer event
// and never joins the accessibility tree (BP-1). Also the place that asks the
// queue for what the marks need: release projections and buyer lists.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { FollowedNote, NowPlaying, StoryBadge, TrackCount } from "@kit/FeedMarks/FeedMarks";
import { findStoryList, observeStories, stories, type StoryCard } from "../host/feed";
import type { Release } from "../host/release";
import type { Task } from "../scheduler/queue";
import type { CollectorsEntry } from "../feed/collectorsStore";
import type { FeedInfo } from "../feed/info";
import { debounce } from "../feed/debounce";

export const MARKS_HOST_SELECTOR = '[data-bandpass="art-marks"]';
export const NOTE_HOST_SELECTOR = '[data-bandpass="follow-note"]';

export interface ArtMarksDeps {
  enqueue(task: Task): Promise<void>;
  getRelease(key: string): Promise<Release | null>;
  getCollectors(keys: string[]): Promise<Map<string, CollectorsEntry>>;
  /** Null until the collection summary has answered; the badge then shows supporters only. */
  followedFans(): Promise<Set<number> | null>;
  info: FeedInfo;
  /** Fires when a release or a buyer list lands; returns the unsubscribe. */
  onDataChange(cb: () => void): () => void;
  /** How long to let data changes pile up before one scan. */
  dataDebounceMs?: number;
  /** The card in the Bandpass player, if any (004); `onPlayingChange` fires when it changes, undebounced. */
  playing?(): { key: string; playing: boolean } | null;
  onPlayingChange?(cb: () => void): () => void;
}

function debug(message: string): void {
  if (import.meta.env.DEV) console.debug(`[bandpass] art marks: ${message}`);
}

interface Marks { trackCount?: number; supporters?: number; playing?: boolean }

export function startArtMarks(doc: Document, deps: ArtMarksDeps): () => void {
  const list = findStoryList(doc);
  if (!list) return () => undefined;
  const roots = new Map<string, { host: HTMLElement; root: Root; last: string }>();
  const asked = new Set<string>();
  const observedLis = new WeakSet<Element>();
  const cleanups: Array<() => void> = [];
  let stopped = false;
  let current: StoryCard[] = [];

  const tasksFor = (card: StoryCard, priority: number): Task[] => {
    const out: Task[] = [{ kind: "collectors", tralbumType: card.type, tralbumId: card.tralbumId, priority }];
    if (card.type === "a") out.push({ kind: "release", tralbumType: "a", tralbumId: card.tralbumId, bandId: card.bandId, priority });
    else {
      const albumId = deps.info.albumIdOf(card.key);
      if (albumId) out.push({ kind: "collectors", tralbumType: "a", tralbumId: albumId, priority });
    }
    return out;
  };

  const io = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((entries) => {
        for (const e of entries) {
          const card = current.find((s) => s.li === e.target);
          if (!card || !e.isIntersecting || stopped) continue;
          void (async () => {
            const [release, lists] = await Promise.all([card.type === "a" ? deps.getRelease(card.key) : Promise.resolve(null), deps.getCollectors([card.key])]);
            for (const t of tasksFor(card, 1)) {
              if (t.kind === "release" && release) continue;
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

  // On the art: track count and supporters. The followed count goes under "supported by" instead.
  const view = (card: StoryCard, m: Marks) => createElement(
    "div",
    { style: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 4, pointerEvents: "none" } },
    m.playing !== undefined ? createElement(NowPlaying, { playing: m.playing, inline: true }) : null,
    // Three chips would crowd a 300 px art: while a card plays, the drawer carries its track count.
    m.playing === undefined ? createElement(TrackCount, { count: m.trackCount, itemType: card.type === "a" ? "album" : "track", inline: true }) : null,
    createElement("span", { style: { flex: "1 1 auto" } }),
    createElement(StoryBadge, { supporters: m.supporters, inline: true }),
  );

  const notes = new Map<string, { host: HTMLElement; root: Root; last: number }>();
  const unmountNote = (id: string) => {
    const n = notes.get(id);
    if (!n) return;
    try { n.root.unmount(); } catch { /* stale */ }
    notes.delete(id);
    n.host.remove();
  };
  const noteFor = (card: StoryCard, following: number | undefined) => {
    const id = card.key + "@" + card.fanId;
    const more = following !== undefined && following > 1 ? following : 0;
    const existing = notes.get(id);
    if (!more || !card.supportedBy) { if (existing) unmountNote(id); return; }
    if (existing && existing.host.isConnected && card.supportedBy.contains(existing.host)) {
      if (existing.last !== more) { existing.last = more; flushSync(() => existing.root.render(createElement(FollowedNote, { following: more }))); }
      return;
    }
    if (existing) unmountNote(id);
    const host = doc.createElement("div");
    host.setAttribute("data-bandpass", "follow-note");
    const root = createRoot(host.attachShadow({ mode: "open" }));
    notes.set(id, { host, root, last: more });
    flushSync(() => root.render(createElement(FollowedNote, { following: more })));
    card.supportedBy.append(host);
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
    const root = createRoot(host.attachShadow({ mode: "open" }));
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
      const [lists, followed, releaseList] = await Promise.all([deps.getCollectors(Array.from(keys)), deps.followedFans(), Promise.all(albumKeys.map((k) => deps.getRelease(k)))]);
      const releases = new Map(albumKeys.map((k, i) => [k, releaseList[i] ?? null]));
      for (const card of current) {
        if (io && !observedLis.has(card.li)) { observedLis.add(card.li); io.observe(card.li); }
        const release = releases.get(card.key) ?? null;
        const own = lists.get(card.key);
        if (!asked.has(card.key)) {
          asked.add(card.key);
          for (const t of tasksFor(card, 2)) {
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
        const marks: Marks = { trackCount: release && release.trackCount >= 2 ? release.trackCount : undefined, supporters, playing: now && now.key === card.key ? now.playing : undefined };
        if (marks.trackCount === undefined && marks.supporters === undefined && marks.playing === undefined) unmountKey(card.key + "@" + card.fanId);
        else mountFor(card, marks);
        noteFor(card, following);
      }
      debug(`scan: ${current.length} cards, ${roots.size} hosts, ${lists.size} lists`);
    } catch (e) {
      debug(`scan failed: ${(e as Error).name}`);
    }
  };
  cleanups.push(observeStories(list, () => void scan()));
  const onData = debounce(() => void scan(), deps.dataDebounceMs ?? 1_500);
  cleanups.push(deps.onDataChange(onData));
  if (deps.onPlayingChange) cleanups.push(deps.onPlayingChange(() => void scan()));
  cleanups.push(() => onData.cancel());
  if (io) cleanups.push(() => io.disconnect());
  void scan();

  return () => {
    stopped = true;
    for (const c of cleanups.splice(0)) { try { c(); } catch { /* best effort */ } }
    for (const key of Array.from(roots.keys())) unmountKey(key);
    for (const id of Array.from(notes.keys())) unmountNote(id);
    for (const host of doc.querySelectorAll<HTMLElement>(`${MARKS_HOST_SELECTOR}, ${NOTE_HOST_SELECTOR}`)) host.remove();
  };
}
