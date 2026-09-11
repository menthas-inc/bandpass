// The recommendations feed on the feed page (009, 2026-09-10 rework): while its tab is active,
// Bandcamp's story list is hidden (one inline style, restored exactly) and our own feed sits in
// its place in a closed root, twenty cards a page as the person scrolls, releases and people
// interleaved, every card with the accent's edge. The rail's tabs, controls and footer action
// come from here and the feed wiring composes them by tab. Errors stay inside (BP-1).
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { RECS } from "@kit/theme";
import { ago, RecommendFeed, type RecCardProps, type FanCardProps, type RecommendFeedProps, type RecsControlsProps, type Accent } from "@kit/Recommend/Recommend";
import { registerFonts } from "../fonts";
import { findStoryList, HOST_STORY_COLUMN_WIDTH, type StoryCard } from "../host/feed";
import { fanImageUrl, fanUrl, type FanFollowOutcome, type FanFollowTarget } from "../host/fan";
import { tagUrl, type Release } from "../host/release";
import type { SupporterThumb } from "../feed/supportersPreview";
import type { Result } from "../host/http";
import type { WishlistItem } from "../host/wishlist";
import { artUrl, type GenerateSettings, type WorkerToFeed } from "../messages";
import type { AddResult } from "../player/cartFlow";
import { SCHEDULER } from "../scheduler/config";
import { getSettings, onSettingsChanged, type Settings } from "../storage/settings";
import type { Seen } from "../feed/seenStore";
import type { PassProgress } from "./pass";
import { addNegative, clearNegatives, DEFAULT_UI, describeProgress, describeWaiting, onResultChanged, readDriverState, readNegatives, readResult, readUi, removeNegative, writeUi, type DriverState, type RecsUi, type ResultRecord, readPassProgress } from "./stores";

export const BLOCK_HOST_SELECTOR = '[data-bandpass="recommend"]';
type GenerateState = Extract<WorkerToFeed, { type: "generateState" }>;
const PAGE = 20;

export interface RecommendDeps {
  doc: Document; fanId: number; getURL(p: string): string; now?(): number;
  play(card: StoryCard, source: StoryCard[]): Promise<void>;
  /** The key of the card in the Bandpass player while it plays (the worker's broadcast view); undefined when paused or empty. */
  playingKey(): string | undefined;
  /** Pauses the player. */
  pause(): void;
  /** Fires when the player's view changes; the cards' play controls follow it. */
  onPlayingChange?(cb: () => void): () => void;
  getRelease(key: string): Promise<Release | null>;
  /** Asks the queue for a release at person priority; the feed asks for at most fifty per page session (AC-6). */
  enqueueRelease(card: { type: "a" | "t"; tralbumId: number; bandId: number }): Promise<void>;
  /** Asks the queue for an item's buyer list at person priority, so the card's supporter row can draw the first six (2026-09-10 night); the same cap as releases. */
  enqueueCollectors(card: { type: "a" | "t"; tralbumId: number; bandId: number }): Promise<void>;
  /** The page session's supporter thumbs for an item, once its buyer list ran in this tab. */
  thumbsOf(key: string): SupporterThumb[] | undefined;
  onThumbsChanged(cb: (key: string) => void): () => void;
  /** Fires when a release lands in the cache. */
  onReleasesChanged?(cb: () => void): () => void;
  releaseUrl?(key: string): string | null;
  cart: { add(item: { key: string; itemType: "a" | "t"; itemId: number; bandId: number; unitPrice: number; currency?: string }): Promise<AddResult>; inCart(key: string): boolean; pending(key: string): boolean };
  wishlist(item: WishlistItem, on: boolean): Promise<Result<true>>;
  follow(target: FanFollowTarget, on: boolean): Promise<Result<FanFollowOutcome>>;
  client: { generate(fanId: number, s: GenerateSettings): void; cancel(): void; onState(cb: (s: GenerateState) => void): () => void; read(kind: "counts"): Promise<{ counts?: { fans: number; items: number } } | null>; openOptions(): void };
  announce(text: string): void;
  /** The rail re-renders (its tabs, controls and footer come from `rail()`). */
  onRailChange(): void;
  collecting(): PassProgress | null; onCollecting(cb: () => void): () => void;
  seen(): Promise<Seen>; onSeenChanged(cb: (s: Seen) => void): () => void;
  /** An IntersectionObserver factory, for tests. */
  observe?(el: Element, cb: () => void): () => void;
}
/** What the feed wiring composes into the rail for the active tab. */
export interface RailSlice {
  tabs: { active: "feed" | "recs"; onSwitch: (tab: "feed" | "recs") => void } | null;
  recsActive: boolean;
  recs: RecsControlsProps | null;
  accent: Accent | null;
  applyLabel: "Rebuild feed" | "Build feed";
  /** Build feed only when the settings differ from the feed's own, or there is no feed yet. */
  applyDisabled: boolean;
  scanning?: { label: string; done: number; of: number };
  onApply: () => void; onCancel: () => void; onReset: () => void;
  filters: Array<{ id: string; label: string; count?: number; on?: boolean }>;
  onFilter: (id: string, on: boolean) => void;
  newOnly: boolean; newCount: number; onNewOnly: (on: boolean) => void;
  shown: number; total: number; dirty: boolean;
}
export interface RecommendHandle { rail(): RailSlice; root(): ShadowRoot | null; stop(): void }

const DEFAULT_SETTINGS: GenerateSettings = { what: "both", taste: 1, seed: "all" };
function debug(message: string): void { if (import.meta.env.DEV) console.debug(`[bandpass] recommend: ${message}`); }
const defaultObserve = (el: Element, cb: () => void): (() => void) => {
  if (typeof IntersectionObserver === "undefined") return () => undefined;
  // The next page comes when the end of the list reaches the viewport, as Bandcamp's own loader does.
  const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) cb(); }, { rootMargin: "0px 0px 120px 0px" });
  io.observe(el);
  return () => io.disconnect();
};

export function startRecommend(d: RecommendDeps): RecommendHandle {
  const now = d.now ?? Date.now;
  const observe = d.observe ?? defaultObserve;
  const cleanups: Array<() => void> = [];
  let settings: Settings | null = null;
  let ui: RecsUi = DEFAULT_UI;
  let record: ResultRecord | null = null;
  let negatives: { items: string[]; fans: number[] } = { items: [], fans: [] };
  let seen: Seen = {};
  let wishlisted = new Set<string>(); let owned = new Set<string>();
  const releases = new Map<string, Release>();
  let genState: GenerateState["state"] | "idle" = "idle"; let progress: { done: number; of: number } | undefined;
  let panelSettings: GenerateSettings = DEFAULT_SETTINGS;
  let counts: { fans: number; items: number } | null = null;
  let driver: DriverState | null = null;
  let passProgress: Awaited<ReturnType<typeof readPassProgress>> = null;
  let undo: { label: string; run: () => Promise<void> } | null = null;
  const following = new Map<number, { on: boolean; busy: boolean; error?: string }>();
  const wishBusy = new Set<string>();
  const asked = new Map<string, number>();
  const askedThumbs = new Set<string>();
  let page = 1; let pendingFanPlay: number | null = null;
  // Optimistic play (fix 2026-09-10): the pressed card reads Pause at once, until the view confirms it, three seconds pass, or Pause is pressed.
  let pendingPlay: { key: string; timer: ReturnType<typeof setTimeout> } | null = null;
  let announceTick = false; let genTimer: ReturnType<typeof setTimeout> | null = null;
  let host: HTMLElement | null = null; let root: Root | null = null; let shadow: ShadowRoot | null = null; let removeFonts: () => void = () => undefined;
  let hidden: { list: HTMLElement; display: string | null } | null = null;
  let unobserve: () => void = () => undefined;
  let stopped = false; let loaded = false;

  const on = () => Boolean(settings?.enabled && settings.recommend);
  const recsActive = () => on() && ui.tab === "recs";
  const announce = (text: string) => { announceTick = !announceTick; d.announce(announceTick ? `${text}\u200B` : text); };

  // ---- the cards ----
  type Rel = ResultRecord["releases"][number]; type Fan = ResultRecord["fans"][number];
  const cardOf = (key: string, i: { type: "a" | "t"; id: number; bandId: number; artId: number; title: string; artist: string }): StoryCard => {
    const rel = releases.get(key);
    return { li: host ?? d.doc.createElement("div"), key, type: i.type, tralbumId: i.id, bandId: i.bandId, art: null, storyType: "", fanId: 0, fanName: "", fanImage: null, supportedBy: null, supportedByHeader: null, playButton: null, featuredTrackId: rel?.tracks[0]?.id ?? 0, collect: null, collectList: null, itemUrl: null, title: i.title || rel?.title || "", artist: i.artist || rel?.artist || "", artId: i.artId };
  };
  const passes = (r: Rel): boolean => {
    if (!r.item || negatives.items.includes(r.key)) return false;
    if (ui.unheard && seen[r.key] !== undefined) return false;
    if (ui.albumsOnly && r.item.type !== "a") return false;
    if (ui.purchasable) { const rel = releases.get(r.key); if (rel && rel.purchasable === false) return false; }
    return true;
  };
  const visibleReleases = () => (record?.releases ?? []).filter(passes);
  const visibleFans = () => (record?.fans ?? []).filter((f) => !negatives.fans.includes(f.fanId));
  /** Releases and people interleaved: a person after every fourth release, while both last. */
  const mixed = (): Array<{ kind: "release"; r: Rel } | { kind: "fan"; f: Fan }> => {
    const rs = visibleReleases(), fs = visibleFans(); const out: Array<{ kind: "release"; r: Rel } | { kind: "fan"; f: Fan }> = [];
    let ri = 0, fi = 0;
    while (ri < rs.length || fi < fs.length) {
      for (let k = 0; k < 4 && ri < rs.length; k++) out.push({ kind: "release", r: rs[ri++]! });
      if (fi < fs.length) out.push({ kind: "fan", f: fs[fi++]! });
    }
    return out;
  };
  const cards = (): StoryCard[] => visibleReleases().map((r) => cardOf(r.key, r.item!));
  const clearPending = () => { if (!pendingPlay) return; clearTimeout(pendingPlay.timer); pendingPlay = null; };
  const markPending = (key: string) => { clearPending(); pendingPlay = { key, timer: setTimeout(() => { pendingPlay = null; render(); }, 3_000) }; };
  /** The key that reads Pause: the pending one while a press waits on the player, else the view's. */
  const playingNow = (): string | undefined => (pendingPlay ? pendingPlay.key : d.playingKey());
  /** Play on the playing card pauses; on any other it starts, optimistically. */
  const pressPlay = (key: string, start: () => void) => {
    if (playingNow() === key) { clearPending(); d.pause(); render(); return; }
    markPending(key); render(); start();
  };
  const shownItems = () => mixed().slice(0, PAGE * page);

  const askReleases = () => {
    for (const it of shownItems()) {
      if (it.kind !== "release") continue;
      const r = it.r;
      if (!r.item) continue;
      if (!d.thumbsOf(r.key) && !askedThumbs.has(r.key) && askedThumbs.size < 120) { askedThumbs.add(r.key); void d.enqueueCollectors({ type: r.item.type, tralbumId: r.item.id, bandId: r.item.bandId }).catch(() => undefined); }
      if (releases.has(r.key) || asked.has(r.key) || asked.size >= 120) continue;
      asked.set(r.key, now());
      void d.enqueueRelease({ type: r.item.type, tralbumId: r.item.id, bandId: r.item.bandId }).catch(() => undefined);
    }
  };
  const loadReleases = async () => {
    const keys = new Set<string>();
    for (const it of shownItems()) { if (it.kind === "release") keys.add(it.r.key); else for (const i of it.f.items) keys.add(i.key); }
    for (const k of keys) { if (releases.has(k)) continue; const rel = await d.getRelease(k).catch(() => null); if (rel) releases.set(k, rel); }
    if (pendingFanPlay !== null) tryFanPlay(pendingFanPlay);
    render();
  };

  const wishItem = (r: Rel): WishlistItem | null => (r.item ? { fanId: d.fanId, itemId: r.item.id, itemType: r.item.type, bandId: r.item.bandId } : null);
  const releaseCard = (r: Rel): RecCardProps => {
    const i = r.item!; const rel = releases.get(r.key); const card = cardOf(r.key, i);
    const askedAt = asked.get(r.key); const failed = !rel && askedAt !== undefined && now() - askedAt > 10 * 60_000;
    const thumbs = d.thumbsOf(r.key)?.map((t) => ({ url: fanImageUrl(t.imageId) ?? null, href: t.slug ? fanUrl(t.slug) : null, name: t.name }));
    const tags = rel?.tags?.flatMap((t) => { const url = tagUrl(t.slug); return url ? [{ name: t.name, url }] : []; });
    const extras = rel ? {
      artist: card.artist, tracks: rel.tracks.map((t) => ({ id: t.id, n: t.num, title: t.title, duration: t.duration, ...(t.price !== undefined ? { price: t.price } : {}) })), trackCount: rel.trackCount,
      currency: rel.currency, price: rel.price, albumTitle: card.title,
      cartState: (owned.has(r.key) ? "owned" : rel.purchasable === false ? "unpurchasable" : d.cart.inCart(r.key) ? "incart" : d.cart.pending(r.key) ? "pending" : "idle") as "idle" | "pending" | "incart" | "owned" | "unpurchasable",
      onPlayTrack: (t: { id?: number | string }) => { void d.play({ ...card, featuredTrackId: Number(t.id) || card.featuredTrackId }, cards()).catch(() => undefined); },
      onAddToCart: () => { if (rel.price === undefined) return; void d.cart.add({ key: r.key, itemType: i.type, itemId: i.id, bandId: i.bandId, unitPrice: rel.price, currency: rel.currency }).then(() => render()).catch(() => undefined); },
    } : { loading: asked.has(r.key) && !failed, note: failed ? "Tracks could not load" : asked.has(r.key) ? undefined : asked.size >= 120 ? "Tracks load when played" : undefined };
    return {
      kind: "release", id: r.key, title: card.title || "Loading the details", artist: card.artist, artUrl: i.artId ? artUrl(i.artId, 5) ?? null : rel?.artId ? artUrl(rel.artId, 5) ?? null : null, itemUrl: d.releaseUrl?.(r.key) ?? null,
      reason: `${r.neighbours} ${r.neighbours === 1 ? "fan" : "fans"} who own ${r.shared} of yours`, supporters: i.supporters,
      ...(thumbs ? { thumbs } : {}), ...(tags ? { tags } : {}),
      playing: playingNow() === r.key, wishlisted: wishlisted.has(r.key), wishlistBusy: wishBusy.has(r.key),
      extras,
      onPlay: () => { if (playingNow() !== r.key && !rel) { askReleases(); announce("Loading the tracks"); return; } pressPlay(r.key, () => { void d.play(card, cards()).catch(() => undefined); }); },
      onWishlist: (on) => { const item = wishItem(r); if (!item || wishBusy.has(r.key)) return; wishBusy.add(r.key); render(); void d.wishlist(item, on).then((res) => { if (res.ok) { if (on) wishlisted.add(r.key); else wishlisted.delete(r.key); } else announce("Could not change the wishlist. Try again"); }).catch(() => undefined).finally(() => { wishBusy.delete(r.key); render(); }); },
      onNotForMe: () => { void notForMe({ item: r.key }); },
    };
  };
  /** A person's run: their known purchases whose releases are cached, in their order. */
  const fanRun = (f: Fan): StoryCard[] => f.items.map((i) => cardOf(i.key, i)).filter((c) => c.featuredTrackId > 0);
  const tryFanPlay = (fanId: number) => {
    const f = visibleFans().find((x) => x.fanId === fanId); if (!f) { pendingFanPlay = null; return; }
    const run = fanRun(f);
    if (!run.length) return;
    pendingFanPlay = null;
    markPending(run[0]!.key);
    void d.play(run[0]!, run).catch(() => undefined);
  };
  const fanCard = (f: Fan): FanCardProps => {
    const st = following.get(f.fanId) ?? { on: false, busy: false };
    const playingKey = playingNow();
    const playing = playingKey !== undefined && f.items.some((i) => i.key === playingKey);
    return {
      kind: "fan", id: f.fanId, url: f.slug ? fanUrl(f.slug) : null, label: f.slug ?? "A fan",
      sharedLine: f.total !== undefined ? `owns ${f.shared} of yours · ${f.total.toLocaleString()} items` : `owns ${f.shared} of yours`,
      ...(f.unowned > 0 ? { unownedLine: `${f.unowned} recent ${f.unowned === 1 ? "purchase" : "purchases"} you don't own` } : {}),
      count: f.items.length, playing,
      following: st.on, followBusy: st.busy, ...(st.error ? { followError: st.error } : {}),
      onPlay: () => {
        if (!f.items.length) return;
        if (playing) { clearPending(); d.pause(); render(); return; }
        const run = fanRun(f);
        if (run.length) { pressPlay(run[0]!.key, () => { void d.play(run[0]!, run).catch(() => undefined); }); return; }
        pendingFanPlay = f.fanId;
        for (const i of f.items) { if (!asked.has(i.key) && asked.size < 120) { asked.set(i.key, now()); void d.enqueueRelease({ type: i.type, tralbumId: i.id, bandId: i.bandId }).catch(() => undefined); } }
        announce("Loading their purchases");
      },
      onFollow: (on) => { if (st.busy) return; following.set(f.fanId, { on, busy: true }); render(); void d.follow({ fanId: d.fanId, followId: f.fanId }, on).then((res) => {
        if (!res.ok) { following.set(f.fanId, { on: !on, busy: false, error: "Could not follow. Try again" }); announce("Could not follow. Try again"); return; }
        const error = res.value.refused ? (res.value.refused === "read_only" ? "Fans are currently read only; try again later" : "Could not follow. Try again") : undefined;
        following.set(f.fanId, { on: res.value.following, busy: false, ...(error ? { error } : {}) });
        if (error) announce(error);
      }).catch(() => { following.set(f.fanId, { on: !on, busy: false, error: "Could not follow. Try again" }); announce("Could not follow. Try again"); }).finally(render); },
      onNotForMe: () => { void notForMe({ fan: f.fanId }); },
    };
  };
  const notForMeButtons = (): HTMLButtonElement[] => shadow ? [...shadow.querySelectorAll<HTMLButtonElement>("button")].filter((b) => /not for me/i.test(b.textContent ?? "")) : [];
  const notForMe = async (n: { item: string } | { fan: number }) => {
    const index = notForMeButtons().findIndex((b) => b === shadow?.activeElement);
    await addNegative(d.fanId, n, now()).catch(() => undefined);
    negatives = await readNegatives(d.fanId);
    undo = { label: "item" in n ? "Release removed" : "Fan removed", run: async () => { await removeNegative(d.fanId, n, now()).catch(() => undefined); negatives = await readNegatives(d.fanId); undo = null; render(); announce("Restored"); } };
    render();
    const next = notForMeButtons(); const target = next[Math.min(Math.max(index, 0), next.length - 1)] ?? (shadow ? [...shadow.querySelectorAll<HTMLButtonElement>("button")].find((b) => /undo/i.test(b.textContent ?? "")) : undefined);
    try { target?.focus(); } catch { /* fine */ }
    announce("Removed. Undo in the header");
  };

  // ---- the feed ----
  /** What the feed was built from, for the rail (2026-09-10 evening: nothing sits above the cards). */
  const built = (): RecsControlsProps["built"] => {
    if (!record) return null;
    // The person's call (2026-09-10): the built line says only when; the graph's size and the settings are the rail's own rows.
    return { line: `Built ${ago(record.generatedAt, now())}`, fans: record.graph.fans, early: record.graph.fans < SCHEDULER.recommendEarlyFans, earlyFans: SCHEDULER.recommendEarlyFans, score: record.score };
  };
  const onMore = (sentinel: HTMLElement | null) => { unobserve(); if (!sentinel) return; unobserve = observe(sentinel, () => { if (shownItems().length < mixed().length) { page++; askReleases(); render(); void loadReleases(); } }); };
  const feedProps = (): RecommendFeedProps => {
    const all = mixed(); const show = all.slice(0, PAGE * page);
    const empty = !record ? { text: genState === "running" ? "Building your feed from what fans like you are buying." : "Press Build feed to see what fans like you are buying.", ...(genState === "running" ? {} : { action: { label: "Build feed", onPress: build } }) }
      : all.length === 0 ? { text: record.graph.fans >= SCHEDULER.recommendEarlyFans ? "Nothing new to recommend. Try a wider taste, or clear the hidden list." : record.graph.fans === 0 ? "Nothing to recommend yet. Bandpass has no fans in its graph." : `Nothing to recommend yet. Bandpass has ${record.graph.fans.toLocaleString()} fans of the ${SCHEDULER.recommendEarlyFans} it needs.` }
      : undefined;
    return {
      cards: show.map((it) => (it.kind === "release" ? releaseCard(it.r) : fanCard(it.f))), more: show.length < all.length, loading: genState === "running",
      ...(undo ? { undo: { label: undo.label, onUndo: () => { void undo?.run(); } } } : {}), ...(empty ? { empty } : {}),
      onMore, width: HOST_STORY_COLUMN_WIDTH, accent: RECS,
    };
  };
  // Bandcamp's own infinite scroll posts for older stories whenever the window is within a thousand pixels of the
  // document's end and draws its spinner while the request runs. With its list hidden that fires under our feed, so
  // while the tab is active the scroll event is stopped in the capture phase before the page's handler sees it: a
  // named takeover (BP-1 as amended), lifted the moment the list is restored. Our own paging watches the viewport, not the event.
  let stopScroll: ((e: Event) => void) | null = null;
  const takeScroll = () => { if (stopScroll) return; const win = d.doc.defaultView; if (!win) return; stopScroll = (e) => { e.stopImmediatePropagation(); }; win.addEventListener("scroll", stopScroll, true); };
  const giveScroll = () => { if (!stopScroll) return; try { d.doc.defaultView?.removeEventListener("scroll", stopScroll, true); } catch { /* gone */ } stopScroll = null; };
  const hideHost = () => { const list = findStoryList(d.doc); if (!list || hidden) return; hidden = { list, display: list.style.display || null }; list.style.display = "none"; takeScroll(); };
  const restoreHost = () => { giveScroll(); if (!hidden) return; if (hidden.display === null) hidden.list.style.removeProperty("display"); else hidden.list.style.display = hidden.display; hidden = null; };
  const detach = () => { unobserve(); unobserve = () => undefined; try { root?.unmount(); } catch { /* stale */ } root = null; shadow = null; host?.remove(); host = null; removeFonts(); removeFonts = () => undefined; restoreHost(); };
  const attach = (): boolean => {
    const list = findStoryList(d.doc); if (!list?.parentElement) { debug("no story list; the feed stays absent"); return false; }
    for (const stale of d.doc.querySelectorAll(BLOCK_HOST_SELECTOR)) stale.remove();
    const el = d.doc.createElement("div");
    el.setAttribute("data-bandpass", "recommend");
    Object.assign(el.style, { display: "block", width: `${HOST_STORY_COLUMN_WIDTH}px`, maxWidth: "100%" });
    shadow = el.attachShadow({ mode: "closed" });
    root = createRoot(shadow); host = el;
    removeFonts = registerFonts(d.doc, d.getURL);
    list.parentElement.insertBefore(el, list);
    hideHost();
    return true;
  };
  const render = () => {
    if (stopped) return;
    try {
      if (!recsActive()) { if (host) detach(); d.onRailChange(); return; }
      if (!host && !attach()) return;
      flushSync(() => root!.render(createElement(RecommendFeed, feedProps())));
      d.onRailChange();
    } catch (e) { debug(`render failed: ${(e as Error).name}`); try { detach(); } catch { /* nothing left */ } }
  };

  // ---- the rail ----
  /** The settings differ from the ones the feed was built with (or there is no feed); the slice reports it, nothing gates on it. */
  const dirty = () => !record || record.settings.what !== panelSettings.what || record.settings.taste !== panelSettings.taste || record.settings.seed !== panelSettings.seed;
  /** Build feed is always live (the person, 2026-09-10 night): every press rebuilds on the graph as it is now, with a fresh held-out sample, and the feed starts again from the first twenty. */
  const build = () => { if (genState === "running") return; page = 1; d.client.generate(d.fanId, panelSettings); };
  /** No feed yet, or one older than half an hour: the tab builds on its own when opened (2026-09-10 evening). */
  const stale = () => !record || now() - record.generatedAt > 30 * 60_000;
  const setUi = (patch: Partial<RecsUi>) => { ui = { ...ui, ...patch }; void writeUi(d.fanId, ui).catch(() => undefined); page = 1; render(); askReleases(); void loadReleases(); };
  const rail = (): RailSlice => {
    const active = recsActive();
    const all = active ? mixed() : [];
    const count = (pred: (r: Rel) => boolean) => (record?.releases ?? []).filter((r) => r.item && !negatives.items.includes(r.key) && pred(r)).length;
    return {
      // The tabs appear once the stored tab and the feed are read, so a switch never races the first load.
      tabs: on() && loaded ? { active: ui.tab, onSwitch: (tab) => { if (tab === ui.tab) return; setUi({ tab }); announce(tab === "recs" ? "Recommendations" : "Bandcamp's feed"); if (tab === "recs") { refreshDriver(); refreshStatus(); if (!counts) void d.client.read("counts").then((a) => { counts = a?.counts ?? counts; d.onRailChange(); }); if (stale()) build(); } } } : null,
      recsActive: active,
      recs: active ? { built: built(), settings: panelSettings, explore: settings?.recommendExplore ?? "normal", graph: counts, collecting: settings?.background ? (describeProgress(d.collecting() ?? passProgress) ?? describeWaiting(driver) ?? false) : false, state: genState === "running" ? "generating" : genState === "done" ? "done" : genState === "failed" ? "failed" : "idle", hiddenCount: negatives.items.length + negatives.fans.length, onChange: (s) => { panelSettings = s; d.onRailChange(); }, onOpenOptions: () => d.client.openOptions(), onClearHidden: () => { void clearNegatives(d.fanId).then(async () => { negatives = await readNegatives(d.fanId); render(); }); } } : null,
      accent: active ? RECS : null,
      applyLabel: active ? "Build feed" : "Rebuild feed",
      applyDisabled: false,
      ...(active && genState === "running" ? { scanning: { label: "Building", done: progress?.done ?? 0, of: progress?.of ?? 1 } } : {}),
      onApply: build, onCancel: () => d.client.cancel(), onReset: () => { panelSettings = DEFAULT_SETTINGS; setUi({ unheard: false, purchasable: false, albumsOnly: false }); },
      filters: active ? [{ id: "purchasable", label: "Purchasable", count: count((r) => releases.get(r.key)?.purchasable !== false), on: ui.purchasable }, { id: "albumsOnly", label: "Albums only", count: count((r) => r.item!.type === "a"), on: ui.albumsOnly }] : [],
      onFilter: (id, on) => { if (id === "purchasable" || id === "albumsOnly") setUi({ [id]: on }); },
      newOnly: ui.unheard, newCount: count((r) => seen[r.key] === undefined), onNewOnly: (on) => setUi({ unheard: on }),
      shown: all.length, total: (record?.releases.filter((r) => r.item).length ?? 0) + (record?.fans.length ?? 0), dirty: dirty(),
    };
  };

  // ---- subscriptions ----
  const reload = async () => {
    record = await readResult(d.fanId);
    if (record) panelSettings = record.settings;
    negatives = await readNegatives(d.fanId);
    loaded = true;
    page = 1; render(); askReleases(); void loadReleases();
  };
  cleanups.push(onResultChanged(d.fanId, () => { void reload(); }));
  cleanups.push(d.client.onState((s) => {
    genState = s.state; progress = s.progress;
    if (genTimer) { clearTimeout(genTimer); genTimer = null; }
    if (s.state === "running") genTimer = setTimeout(() => { genTimer = null; if (genState === "running") { genState = "failed"; announce("Could not build the feed; the previous one is kept"); render(); } }, 5 * 60_000);
    if (s.state === "running" && !s.progress) announce("Building the feed");
    if (s.state === "done") announce("Feed built");
    if (s.state === "failed") announce("Could not build the feed; the previous one is kept");
    if (s.state === "cancelled") announce("Build cancelled");
    render();
  }));
  const refreshDriver = () => { void readDriverState().then((st) => { driver = st; d.onRailChange(); }).catch(() => undefined); };
  /** The shared pass record's progress, so the counts move in every tab, not only the one running the pass (2026-09-10 night: the person read a still count as a stuck pass). */
  const refreshStatus = () => { void readPassProgress(now()).then((p) => { passProgress = p; d.onRailChange(); }).catch(() => undefined); };
  cleanups.push(d.onCollecting(() => { refreshDriver(); }));
  { const t = setInterval(refreshDriver, 60_000); cleanups.push(() => clearInterval(t)); }
  { const t = setInterval(() => { if (recsActive()) refreshStatus(); }, 3_000); cleanups.push(() => clearInterval(t)); }
  cleanups.push(d.onSeenChanged((s) => { seen = s; render(); }));
  if (d.onPlayingChange) cleanups.push(d.onPlayingChange(() => { if (pendingPlay && d.playingKey() === pendingPlay.key) clearPending(); render(); }));
  if (d.onReleasesChanged) cleanups.push(d.onReleasesChanged(() => { void loadReleases(); }));
  cleanups.push(d.onThumbsChanged(() => render()));
  cleanups.push(onSettingsChanged((s) => { settings = s; if (!on() && ui.tab === "recs") ui = { ...ui, tab: "feed" }; render(); }));
  void getSettings().then(async (s) => {
    settings = s; ui = await readUi(d.fanId); if (!on()) ui = { ...ui, tab: "feed" };
    try { seen = await d.seen(); } catch { /* none */ }
    try { const { collection } = await import("../feed/collectionCache"); const c = await collection(d.fanId); if (c) { wishlisted = new Set(c.wishlisted); owned = new Set(c.owned); for (const id of c.following) following.set(id, { on: true, busy: false }); } } catch { /* none */ }
    await reload();
    refreshDriver(); if (recsActive()) refreshStatus();
    if (recsActive() && stale()) build();
  });

  return {
    rail, root: () => shadow,
    stop: () => { stopped = true; if (genTimer) clearTimeout(genTimer); clearPending(); for (const c of cleanups.splice(0)) { try { c(); } catch { /* best effort */ } } detach(); },
  };
}
