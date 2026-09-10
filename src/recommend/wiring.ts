// The recommendations block, panel and rail row on the feed (009): one closed root of ours before
// the story list, drawn from the stored result and the release cache, acting through the page's
// own writes (wishlist, cart, fan follow) and the Bandpass player; the panel in the rail's extra
// slot; every state change announced through the rail's live region. Errors inside stay inside
// (BP-1); nothing here builds a URL or reaches the host's DOM beyond the mount point.
import { createElement, type JSX } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { ago, RecommendBlock, RecommendPanel, type RecCardProps, type FanRowProps, type RecommendBlockProps, type RecommendPanelProps } from "@kit/Recommend/Recommend";
import { registerFonts } from "../fonts";
import { findStoryList, HOST_STORY_COLUMN_WIDTH, type StoryCard } from "../host/feed";
import { fanUrl, type FanFollowOutcome, type FanFollowTarget } from "../host/fan";
import type { Release } from "../host/release";
import type { Result } from "../host/http";
import type { WishlistItem } from "../host/wishlist";
import { artUrl, type GenerateSettings, type WorkerToFeed } from "../messages";
import type { AddResult } from "../player/cartFlow";
import { SCHEDULER } from "../scheduler/config";
import { getSettings, onSettingsChanged, setRecommend, type Settings } from "../storage/settings";
import type { PassProgress } from "./pass";
import { addNegative, onResultChanged, readNegatives, readResult, removeNegative, clearNegatives, type ResultRecord } from "./stores";

export const BLOCK_HOST_SELECTOR = '[data-bandpass="recommend"]';
type GenerateState = Extract<WorkerToFeed, { type: "generateState" }>;

export interface RecommendDeps {
  doc: Document; fanId: number; getURL(p: string): string; now?(): number;
  play(card: StoryCard, source: StoryCard[]): Promise<void>; playingKey(): string | undefined;
  getRelease(key: string): Promise<Release | null>;
  /** The release's page as the play-time fetch learned it; null until then (the link on a card). */
  releaseUrl?(key: string): string | null;
  /** Puts focus back on the rail row's Open control after the panel closes. */
  focusRailRow?(): void;
  /** Asks the queue for a release at person priority; the block asks for at most fifty per page session (AC-6). */
  enqueueRelease(card: { type: "a" | "t"; tralbumId: number; bandId: number }): Promise<void>;
  cart: { add(item: { key: string; itemType: "a" | "t"; itemId: number; bandId: number; unitPrice: number; currency?: string }): Promise<AddResult>; inCart(key: string): boolean; pending(key: string): boolean };
  wishlist(item: WishlistItem, on: boolean): Promise<Result<true>>;
  follow(target: FanFollowTarget, on: boolean): Promise<Result<FanFollowOutcome>>;
  client: { generate(fanId: number, s: GenerateSettings): void; cancel(): void; onState(cb: (s: GenerateState) => void): () => void; read(kind: "counts"): Promise<{ counts?: { fans: number; items: number } } | null>; openOptions(): void };
  announce(text: string): void;
  /** The rail re-renders its row and extra slot. */
  onRailChange(): void;
  collecting(): PassProgress | null; onCollecting(cb: () => void): () => void;
}
export interface RecommendHandle {
  railRow(): { line: string; working?: boolean; progress?: { done: number; of: number }; onOpen?: () => void } | null;
  railExtra(): JSX.Element | null;
  openPanel(): void;
  /** The block's closed root, for tests. */
  root(): ShadowRoot | null;
  stop(): void;
}

const DEFAULT_SETTINGS: GenerateSettings = { what: "both", taste: 1, seed: "all", recent: false, count: 20 };
const TASTE = ["Familiar", "Balanced", "Adventurous"] as const;
function debug(message: string): void { if (import.meta.env.DEV) console.debug(`[bandpass] recommend: ${message}`); }

export function startRecommend(d: RecommendDeps): RecommendHandle {
  const now = d.now ?? Date.now;
  const cleanups: Array<() => void> = [];
  let settings: Settings | null = null;
  let record: ResultRecord | null = null;
  let negatives: { items: string[]; fans: number[] } = { items: [], fans: [] };
  let wishlisted = new Set<string>();
  const releases = new Map<string, Release>();
  let expanded = false; let hidden = false; let panelOpen = false;
  let genState: GenerateState["state"] | "idle" = "idle"; let progress: { done: number; of: number } | undefined;
  let panelSettings: GenerateSettings = DEFAULT_SETTINGS;
  let counts: { fans: number; items: number } | null = null;
  let undo: { label: string; run: () => Promise<void> } | null = null;
  const following = new Map<number, { on: boolean; busy: boolean; error?: string }>();
  const wishBusy = new Set<string>();
  const asked = new Map<string, number>();
  let owned = new Set<string>();
  let tabbedList: HTMLElement | null = null;
  let announceTick = false;
  let genTimer: ReturnType<typeof setTimeout> | null = null;
  let host: HTMLElement | null = null; let root: Root | null = null; let shadow: ShadowRoot | null = null; let removeFonts: () => void = () => undefined;
  let stopped = false;

  const showOn = () => Boolean(settings?.enabled && settings.recommendShow);

  // ---- the cards ----
  const cardOf = (r: ResultRecord["releases"][number]): StoryCard | null => {
    const i = r.item; if (!i) return null;
    const rel = releases.get(r.key);
    return { li: host ?? d.doc.createElement("div"), key: r.key, type: i.type, tralbumId: i.id, bandId: i.bandId, art: null, storyType: "", fanId: 0, fanName: "", fanImage: null, supportedBy: null, supportedByHeader: null, playButton: null, featuredTrackId: rel?.tracks[0]?.id ?? 0, collect: null, collectList: null, itemUrl: null, title: i.title, artist: i.artist, artId: i.artId };
  };
  const visibleReleases = () => (record?.releases ?? []).filter((r) => r.item && !negatives.items.includes(r.key));
  const visibleFans = () => (record?.fans ?? []).filter((f) => !negatives.fans.includes(f.fanId));
  const cards = (): StoryCard[] => visibleReleases().map(cardOf).filter((c): c is StoryCard => c !== null);

  const askReleases = () => {
    const wanted = expanded ? visibleReleases() : visibleReleases().slice(0, 6);
    for (const r of wanted) {
      if (!r.item || releases.has(r.key) || asked.has(r.key) || asked.size >= 50) continue;
      asked.set(r.key, now());
      void d.enqueueRelease({ type: r.item.type, tralbumId: r.item.id, bandId: r.item.bandId }).catch(() => undefined);
    }
  };
  const loadReleases = async () => {
    for (const r of visibleReleases()) { if (releases.has(r.key)) continue; const rel = await d.getRelease(r.key).catch(() => null); if (rel) releases.set(r.key, rel); }
    render();
  };

  const wishItem = (r: ResultRecord["releases"][number]): WishlistItem | null => (r.item ? { fanId: d.fanId, itemId: r.item.id, itemType: r.item.type, bandId: r.item.bandId } : null);
  const cardProps = (r: ResultRecord["releases"][number]): RecCardProps => {
    const i = r.item!; const rel = releases.get(r.key); const card = cardOf(r)!;
    const isOwned = owned.has(r.key);
    const askedAt = asked.get(r.key);
    const failed = !rel && askedAt !== undefined && now() - askedAt > 10 * 60_000;
    const extras = rel ? {
      artist: i.artist, tracks: rel.tracks.map((t) => ({ id: t.id, n: t.num, title: t.title, duration: t.duration, ...(t.price !== undefined ? { price: t.price } : {}) })), trackCount: rel.trackCount,
      currency: rel.currency, price: rel.price, albumTitle: i.title,
      cartState: (isOwned ? "owned" : rel.purchasable === false ? "unpurchasable" : d.cart.inCart(r.key) ? "incart" : d.cart.pending(r.key) ? "pending" : "idle") as "idle" | "pending" | "incart" | "owned" | "unpurchasable",
      onPlayTrack: (t: { id?: number | string }) => { void d.play({ ...card, featuredTrackId: Number(t.id) || card.featuredTrackId }, cards()).catch(() => undefined); },
      onAddToCart: () => { if (rel.price === undefined) return; void d.cart.add({ key: r.key, itemType: i.type, itemId: i.id, bandId: i.bandId, unitPrice: rel.price, currency: rel.currency }).then(() => render()).catch(() => undefined); },
    } : { loading: asked.has(r.key) && !failed, note: failed ? "Tracks could not load" : asked.has(r.key) ? undefined : asked.size >= 50 ? "Tracks load when played" : undefined };
    return {
      id: r.key, title: i.title || rel?.title || "Loading the details", artist: i.artist || rel?.artist || "", artUrl: artUrl(i.artId, 5) ?? null, itemUrl: d.releaseUrl?.(r.key) ?? null,
      reason: `${r.neighbours} ${r.neighbours === 1 ? "fan" : "fans"} who own ${r.shared} of yours`, supporters: i.supporters,
      playing: d.playingKey() === r.key, wishlisted: wishlisted.has(r.key), wishlistBusy: wishBusy.has(r.key),
      extras,
      onPlay: () => { if (!rel) { askReleases(); announce("Loading the tracks"); return; } void d.play(card, cards()).catch(() => undefined); },
      onWishlist: (on) => { const item = wishItem(r); if (!item || wishBusy.has(r.key)) return; wishBusy.add(r.key); render(); void d.wishlist(item, on).then((res) => { if (res.ok) { if (on) wishlisted.add(r.key); else wishlisted.delete(r.key); } else announce("Could not change the wishlist. Try again"); }).catch(() => undefined).finally(() => { wishBusy.delete(r.key); render(); }); },
      onNotForMe: () => { void notForMe({ item: r.key }); },
    };
  };
  const fanProps = (f: ResultRecord["fans"][number]): FanRowProps => {
    const st = following.get(f.fanId) ?? { on: false, busy: false };
    return {
      fanId: f.fanId, url: f.slug ? fanUrl(f.slug) : null, label: f.slug ?? "A fan",
      sharedLine: f.total !== undefined ? `owns ${f.shared} of yours · ${f.total.toLocaleString()} items` : `owns ${f.shared} of yours`,
      ...(f.unowned > 0 ? { unownedLine: `${f.unowned} recent ${f.unowned === 1 ? "purchase" : "purchases"} you don't own` } : {}),
      following: st.on, followBusy: st.busy, ...(st.error ? { followError: st.error } : {}),
      onFollow: (on) => { if (st.busy) return; following.set(f.fanId, { on, busy: true }); render(); void d.follow({ fanId: d.fanId, followId: f.fanId }, on).then((res) => {
        if (!res.ok) { following.set(f.fanId, { on: !on, busy: false, error: "Could not follow. Try again" }); announce("Could not follow. Try again"); return; }
        const error = res.value.refused ? (res.value.refused === "read_only" ? "Fans are currently read only; try again later" : "Could not follow. Try again") : undefined;
        following.set(f.fanId, { on: res.value.following, busy: false, ...(error ? { error } : {}) });
        if (error) announce(error);
      }).catch(() => { following.set(f.fanId, { on: !on, busy: false, error: "Could not follow. Try again" }); announce("Could not follow. Try again"); }).finally(render); },
      onNotForMe: () => { void notForMe({ fan: f.fanId }); },
    };
  };
  /** The block's "Not for me" buttons in order, so focus can land on the next one after a removal. */
  const notForMeButtons = (): HTMLButtonElement[] => shadow ? [...shadow.querySelectorAll<HTMLButtonElement>("button")].filter((b) => /not for me/i.test(b.textContent ?? "")) : [];
  const notForMe = async (n: { item: string } | { fan: number }) => {
    const index = notForMeButtons().findIndex((b) => b === shadow?.activeElement);
    await addNegative(d.fanId, n, now()).catch(() => undefined);
    negatives = await readNegatives(d.fanId);
    undo = { label: "item" in n ? "Release removed" : "Fan removed", run: async () => { await removeNegative(d.fanId, n, now()).catch(() => undefined); negatives = await readNegatives(d.fanId); undo = null; render(); announce("Restored"); } };
    render();
    // Focus the next card's control, the last one, or the header's Undo (item 9).
    const next = notForMeButtons(); const target = next[Math.min(Math.max(index, 0), next.length - 1)] ?? (shadow ? [...shadow.querySelectorAll<HTMLButtonElement>("button")].find((b) => /undo/i.test(b.textContent ?? "")) : undefined);
    try { target?.focus(); } catch { /* fine */ }
    announce("Removed. Undo in the header");
  };
  /** The rail's one live region re-reads only a changed string: alternate a zero-width space so a repeat is announced. */
  const announce = (text: string) => { announceTick = !announceTick; d.announce(announceTick ? `${text}\u200B` : text); };

  // ---- the block ----
  const header = (): RecommendBlockProps["header"] | null => {
    if (!record) return null;
    const s = record.settings;
    return {
      fans: record.graph.fans, items: record.graph.items, extendedAt: record.graph.extendedAt || null, now: now(), score: record.score,
      explore: settings?.recommendExplore ?? "normal", early: record.graph.fans < SCHEDULER.recommendEarlyFans, earlyFans: SCHEDULER.recommendEarlyFans,
      asked: `${s.count} ${s.what === "both" ? "releases and fans" : s.what} · ${TASTE[s.taste]} · ${s.seed === "all" ? "whole collection" : "last 90 days"}${s.recent ? " · recent" : ""}`,
      generatedLabel: `Generated ${ago(record.generatedAt, now())}`,
    };
  };
  const blockProps = (): RecommendBlockProps | null => {
    const h = header(); if (!h) return null;
    const rel = visibleReleases(); const fans = visibleFans();
    const grown = record!.graph.fans >= SCHEDULER.recommendEarlyFans;
    const empty = rel.length === 0 && fans.length === 0 ? {
      text: grown ? "Nothing new to recommend. Try a wider taste, or clear the hidden list." : record!.graph.fans === 0 ? "Nothing to recommend yet. Bandpass has no fans in its graph." : `Nothing to recommend yet. Bandpass has ${record!.graph.fans.toLocaleString()} fans of the ${SCHEDULER.recommendEarlyFans} it needs.`,
      ...(grown ? {} : settings?.recommendCollect ? {} : { action: { label: "Turn on collecting", onPress: () => { void setRecommend({ collect: true }); } } }),
    } : undefined;
    return {
      header: h, releases: rel.map(cardProps), fans: fans.map(fanProps), expanded, strip: hidden ? 0 : 6,
      ...(undo ? { undo: { label: undo.label, onUndo: () => { void undo?.run(); } } } : {}), ...(empty ? { empty } : {}),
      onShowAll: () => { expanded = true; hidden = false; askReleases(); render(); void loadReleases(); }, onHide: () => { hidden = !hidden; render(); }, onOpenPanel: () => { panelOpen = true; d.onRailChange(); },
      // A natively focusable host control is focused as it is; only the list itself gets a tab stop of ours, removed on stop (never a host node's tab order changed).
      onSkip: () => { const list = findStoryList(d.doc); const control = list?.querySelector<HTMLElement>("a[href], button"); if (control) { control.focus(); return; } if (list) { if (!list.hasAttribute("tabindex")) { list.setAttribute("tabindex", "-1"); tabbedList = list; } list.focus(); } },
      reducedMotion: (() => { try { return d.doc.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false; } catch { return false; } })(),
      width: HOST_STORY_COLUMN_WIDTH,
    };
  };
  const detach = () => { try { root?.unmount(); } catch { /* stale */ } root = null; shadow = null; host?.remove(); host = null; removeFonts(); removeFonts = () => undefined; };
  const attach = (): boolean => {
    const list = findStoryList(d.doc); if (!list?.parentElement) { debug("no story list; the block stays absent"); return false; }
    for (const stale of d.doc.querySelectorAll(BLOCK_HOST_SELECTOR)) stale.remove();
    const el = d.doc.createElement("div");
    el.setAttribute("data-bandpass", "recommend");
    Object.assign(el.style, { display: "block", width: `${HOST_STORY_COLUMN_WIDTH}px`, maxWidth: "100%" });
    shadow = el.attachShadow({ mode: "closed" });
    root = createRoot(shadow); host = el;
    removeFonts = registerFonts(d.doc, d.getURL);
    list.parentElement.insertBefore(el, list);
    return true;
  };
  const render = () => {
    if (stopped) return;
    try {
      const p = showOn() ? blockProps() : null;
      if (!p) { if (host) detach(); d.onRailChange(); return; }
      if (!host && !attach()) return;
      flushSync(() => root!.render(createElement(RecommendBlock, p)));
      d.onRailChange();
    } catch (e) { debug(`render failed: ${(e as Error).name}`); try { detach(); } catch { /* nothing left */ } }
  };

  // ---- the panel and the rail row ----
  const panelProps = (): RecommendPanelProps => ({
    settings: panelSettings, explore: settings?.recommendExplore ?? "normal", graph: counts, collecting: Boolean(settings?.recommendCollect && settings.background),
    state: genState === "running" ? "generating" : genState === "done" ? "done" : genState === "failed" ? "failed" : "idle", ...(progress ? { progress } : {}),
    hiddenCount: negatives.items.length + negatives.fans.length,
    onChange: (s) => { panelSettings = s; d.onRailChange(); },
    onGenerate: () => { d.client.generate(d.fanId, panelSettings); },
    onCancel: () => { d.client.cancel(); },
    onClose: () => { panelOpen = false; d.onRailChange(); try { d.focusRailRow?.(); } catch { /* fine */ } },
    onOpenOptions: () => d.client.openOptions(),
    onClearHidden: () => { void clearNegatives(d.fanId).then(async () => { negatives = await readNegatives(d.fanId); render(); }); },
  });
  const railRow: RecommendHandle["railRow"] = () => {
    if (!showOn()) return null;
    const c = d.collecting();
    const line = genState === "running" ? "Generating" : c ? `Collecting · ${c.fans.toLocaleString()} fans` : record ? `Generated ${ago(record.generatedAt, now())}` : settings?.recommendCollect ? "Collecting soon" : "Off";
    return { line, working: genState === "running" || c !== null, ...(progress ? { progress } : {}), onOpen: () => { panelOpen = !panelOpen; if (panelOpen) void d.client.read("counts").then((a) => { counts = a?.counts ?? counts; d.onRailChange(); }); d.onRailChange(); } };
  };

  // ---- subscriptions ----
  const reload = async () => {
    record = await readResult(d.fanId);
    if (record) panelSettings = record.settings;
    negatives = await readNegatives(d.fanId);
    render(); askReleases(); void loadReleases();
  };
  cleanups.push(onResultChanged(d.fanId, () => { void reload(); }));
  cleanups.push(d.client.onState((s) => {
    genState = s.state; progress = s.progress;
    if (genTimer) { clearTimeout(genTimer); genTimer = null; }
    // A run the worker never finishes (a restart mid-Generate) must not read "Generating" forever.
    if (s.state === "running") genTimer = setTimeout(() => { genTimer = null; if (genState === "running") { genState = "failed"; announce("Could not generate; the previous list is kept"); d.onRailChange(); } }, 5 * 60_000);
    if (s.state === "running" && !s.progress) announce("Generating");
    if (s.state === "done") announce("Generated");
    if (s.state === "failed") announce("Could not generate; the previous list is kept");
    if (s.state === "cancelled") announce("Generate cancelled");
    d.onRailChange();
  }));
  cleanups.push(d.onCollecting(() => d.onRailChange()));
  cleanups.push(onSettingsChanged((s) => { settings = s; render(); }));
  void getSettings().then(async (s) => { settings = s; try { const { collection } = await import("../feed/collectionCache"); const c = await collection(d.fanId); if (c) { wishlisted = new Set(c.wishlisted); owned = new Set(c.owned); for (const id of c.following) following.set(id, { on: true, busy: false }); } } catch { /* none */ } await reload(); });

  return {
    railRow, railExtra: () => (showOn() && panelOpen ? createElement(RecommendPanel, panelProps()) : null),
    openPanel: () => { panelOpen = true; d.onRailChange(); },
    root: () => shadow,
    stop: () => { stopped = true; if (genTimer) clearTimeout(genTimer); for (const c of cleanups.splice(0)) { try { c(); } catch { /* best effort */ } } detach(); if (tabbedList) { try { tabbedList.removeAttribute("tabindex"); } catch { /* gone */ } tabbedList = null; } },
  };
}
