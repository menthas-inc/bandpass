// The fan page's glue (005): the toolbar, the per-card treatment, the enrichment
// controller, the shared cart flow and 004's player on the person's own wishlist and
// collection grids. Everything here is fenced; nothing of ours reaches the page's
// world (BP-1). Selectors live in src/host/fanpage.ts (BP-4).
import { browser } from "wxt/browser";
import { activeGrid, artistUrl, findFanContainer, gridCards, interceptGridPlay, isOwnPage, observeGrids, pressCollectors, type FanPageData, type GridCard } from "../host/fanpage";
import { pauseHostAudio } from "../host/takeover";
import { setWishlisted, reflectWishlisted, isPurchased } from "../host/wishlist";
import { getRelease, onReleasesChanged } from "../feed/releaseCache";
import { collection, invalidateCollection } from "../feed/collectionCache";
import { enqueue, raise, remove, taskKey, type Task } from "../scheduler/queue";
import { updateState } from "../scheduler/store";
import { startExecutor } from "../scheduler/executor";
import { runTask } from "../feed/tasks";
import { PlayerClient, type ClientPort } from "../player/client";
import { mountBar, type BarHandle } from "../player/bar";
import { CartFlow } from "../player/cartFlow";
import type { PlayerView } from "../messages";
import type { Settings } from "../storage/settings";
import { startEnrichment, type CardTracks } from "./enrichment";
import { mountToolbar, type ToolbarHandle } from "./toolbar";
import { startCards, type CardView, type CartState } from "./cards";

export interface FanPageHooks {
  alive?(): boolean;
  onDead?(): void;
  /** The port factory; tests hand in a fake. */
  connect?(name: string): ClientPort;
  /** Which cards are near the viewport; tests hand in a stub. */
  near?(li: HTMLElement): "near" | "far" | "gone";
}
export interface FanPageHandles { stop(): void; setBackground(on: boolean): void }

const holderId = () => `h${Math.random().toString(36).slice(2, 10)}`;
function debug(message: string): void { if (import.meta.env.DEV) console.debug(`[bandpass] fan page: ${message}`); }

export function startFanPage(doc: Document, settings: Settings, data: FanPageData, getURL: (p: string) => string = (p) => p, hooks: FanPageHooks = {}): FanPageHandles {
  const noop: FanPageHandles = { stop: () => undefined, setBackground: () => undefined };
  const container = findFanContainer(doc);
  if (!container || !isOwnPage(container) || !data.ownPage) return noop;
  const fanId = data.fanId;
  const holder = holderId();
  const cleanups: Array<() => void> = [];
  let background = settings.background;
  let stopExecutor: (() => void) | null = null;
  let playerFetching = false;
  const executorOn = () => { if (!stopExecutor) stopExecutor = startExecutor({ holder, runner: runTask, enabled: () => background && !playerFetching }); };
  const executorOff = () => { stopExecutor?.(); stopExecutor = null; };

  // ---- the grid ----
  let grid = activeGrid(container);
  const cards = (): GridCard[] => (grid ? gridCards(grid.list) : []);
  const cardFor = (key: string | undefined): GridCard | null => (key ? cards().find((c) => c.key === key) ?? null : null);
  const fromThisGrid = (key: string | undefined) => Boolean(key && cards().some((c) => c.key === key));

  // ---- player ----
  let view: PlayerView | null = null;
  let bar: BarHandle | null = null;
  let toolbar: ToolbarHandle | null = null;
  const refreshAll = () => { cardsHandle?.refresh(); toolbar?.refresh(); };
  let collectionCache: { wishlisted: string[]; owned: string[] } | null = null;
  const refreshCollection = () => { void collection(fanId).then((c) => { collectionCache = c ? { wishlisted: c.wishlisted, owned: c.owned } : null; if (view) bar?.render(view); }).catch(() => undefined); };
  const client = new PlayerClient({
    fanId, holder, connect: (name) => (hooks.connect ? hooks.connect(name) : (browser.runtime.connect({ name }) as never)),
    cards, lookup: (key) => cardFor(key) ?? undefined,
    onBusy: (busy) => { playerFetching = busy; if (!busy) void updateState((s) => s).catch(() => undefined); },
    onView: (v) => { view = v; if (v.current) { if (!bar) bar = makeBar(); bar.render(v); if (!collectionCache) refreshCollection(); } else bar?.render(v); refreshAll(); },
    onPosition: (p) => { if (view) { view = { ...view, ...p }; bar?.render(view); } },
    onNote: (note) => { if (view) { view = { ...view, note }; bar?.render(view); } },
    alive: hooks.alive, onDead: hooks.onDead,
  });

  // ---- cart ----
  const cart = new CartFlow({ fanId, doc });
  const cartErrors = new Map<string, string>();
  cleanups.push(cart.onChange(() => refreshAll()));
  void cart.load();
  const cartAdd = async (key: string, item: { itemType: "a" | "t"; itemId: number; bandId: number; unitPrice: number; currency?: string }, name: string) => {
    cartErrors.delete(key);
    const r = await cart.add({ key, ...item });
    if (r.ok) toolbar?.announce(`Added ${name} to your cart`);
    else if (r.reason === "failed") { cartErrors.set(key, "Could not add. Try again."); toolbar?.announce(`Could not add ${name}. Try again.`); }
    refreshAll();
  };

  // ---- the bar (004's, with this page's state) ----
  let wishlistPending = false;
  const wishlisted = () => { const key = view?.current?.storyKey; return Boolean(key && collectionCache?.wishlisted.includes(key)); };
  const releaseKey = (c: NonNullable<PlayerView["current"]>) => (c.releaseType === "t" ? `t${c.trackId}` : `a${c.albumId}`);
  const cartPrice = (kind: "track" | "release", trackId?: number) => {
    const c = view?.current; if (!c || c.purchasable === false || !c.currency) return null;
    if (kind === "release") return c.price === undefined || collectionCache?.owned.includes(releaseKey(c)) ? null : { amount: c.price, currency: c.currency };
    const t = c.tracks.find((x) => x.trackId === trackId);
    return !t || t.price === undefined || collectionCache?.owned.includes(`t${t.trackId}`) ? null : { amount: t.price, currency: c.currency };
  };
  const makeBar = () => mountBar(doc, {
    getURL,
    onCommand: (c) => client.command(c),
    onWishlist: (kind) => { void toggleWishlist(kind); },
    onFollow: () => undefined,
    onCart: (kind, trackId) => {
      const c = view?.current; if (!c) return;
      const price = cartPrice(kind, trackId); if (!price) return;
      const key = kind === "release" ? releaseKey(c) : `t${trackId}`;
      void cartAdd(key, kind === "release" ? { itemType: (c.releaseType ?? "a") as "a" | "t", itemId: c.releaseType === "t" ? c.trackId : c.albumId, bandId: c.bandId, unitPrice: price.amount, currency: price.currency } : { itemType: "t", itemId: trackId!, bandId: c.bandId, unitPrice: price.amount, currency: price.currency }, kind === "release" ? c.album || c.title : c.tracks.find((t) => t.trackId === trackId)?.title ?? c.title);
    },
    inCart: (kind, trackId) => { const c = view?.current; return Boolean(c && cart.inCart(kind === "release" ? releaseKey(c) : `t${trackId}`)); },
    cartPrice,
    onOpen: (kind) => { const url = linkFor(kind); if (url) { try { window.open(url, "_blank", "noopener"); } catch { /* blocked */ } } },
    onQueueAll: () => { const c = view?.current; if (!c) return; for (const t of c.tracks) if (t.trackId !== c.trackId) client.command({ command: "queue", item: t }); },
    wishlisted,
    // Band-follow state is not on this page's data; the follow control stays off here (recorded in the impl-spec).
    following: () => null,
    hasLink: (kind) => Boolean(linkFor(kind)),
  });
  const linkFor = (kind: "track" | "release") => { const key = view?.current?.storyKey; return kind === "release" ? client.releaseUrl(key) ?? cardFor(key)?.itemUrl : cardFor(key)?.itemUrl ?? client.releaseUrl(key); };
  const toggleWishlist = async (kind: "track" | "release") => {
    const c = view?.current; const card = cardFor(c?.storyKey);
    if (!c || !card || wishlistPending) return;
    if (isPurchased(card.collect)) return;
    const on = !wishlisted();
    wishlistPending = true; bar?.setWishlistPending(true);
    const item = kind === "release" && c.albumId ? { fanId, itemId: c.albumId, itemType: "a" as const, bandId: c.bandId } : { fanId, itemId: card.tralbumId, itemType: card.type, bandId: c.bandId };
    const r = await setWishlisted(item, on, doc).catch(() => ({ ok: false as const }));
    wishlistPending = false;
    if (r.ok) { reflectWishlisted(card.collect, on); await invalidateCollection(fanId).catch(() => undefined); collectionCache = null; refreshCollection(); }
    bar?.setWishlistPending(false);
  };

  // ---- enrichment ----
  const loaded = new Set<string>();
  const enrichment = startEnrichment({
    cards,
    enqueue: async (task: Task) => { await updateState((s) => (s.queue.some((t) => taskKey(t) === taskKey(task)) ? raise(s, taskKey(task), task.priority) : enqueue(s, task))); },
    drop: async (key) => { await updateState((s) => remove(s, key)); },
    getRelease: (key) => getRelease(key),
    onReleasesChanged,
    featured: (key) => data.featured.get(key),
    onChange: () => {
      for (const c of cards()) { const st = enrichment.stateFor(c); if (st.status === "loaded" && !loaded.has(c.key)) { loaded.add(c.key); toolbar?.announce(`Tracks loaded for ${c.title}`); } }
      refreshAll();
    },
  });

  // ---- play ----
  const playCard = (card: GridCard, startTrackId: number) => {
    pauseHostAudio(doc);
    const c = view?.current;
    if (c && c.storyKey === card.key) {
      if (startTrackId && startTrackId !== c.trackId && c.tracks.some((t) => t.trackId === startTrackId)) { client.command({ command: "playTrack", trackId: startTrackId }); return; }
      client.command({ command: view!.playing ? "pause" : "resume" }); return;
    }
    void client.play(card, cards(), { expand: true, ...(startTrackId ? { startTrackId } : {}) });
  };
  const playAll = () => {
    const c = view?.current;
    if (c && fromThisGrid(c.storyKey) && view) { client.command({ command: view.playing ? "pause" : "resume" }); return; }
    const first = cards()[0]; if (first) playCard(first, 0);
  };

  // ---- views ----
  const cartStateFor = (card: GridCard, st: CardTracks): CartState => {
    const item = data.items.get(card.key);
    if (card.ownedAttr || item?.owned || collectionCache?.owned.includes(card.key)) return "owned";
    if (item?.preorder) return "preorder";
    if (!card.purchasableAttr || item?.purchasable === false || st.purchasable === false || item?.packageOnly) return "unpurchasable";
    if (cart.inCart(card.key)) return "incart";
    if (cart.pending(card.key)) return "pending";
    return "idle";
  };
  const viewFor = (card: GridCard): CardView => {
    const st = enrichment.stateFor(card);
    const item = data.items.get(card.key);
    const state = cartStateFor(card, st);
    const buyable = state === "idle" || state === "pending";
    const trackStates: CardView["trackStates"] = {};
    for (const t of st.tracks) trackStates[String(t.id)] = !buyable ? "none" : cart.inCart(`t${t.id}`) ? "incart" : cart.pending(`t${t.id}`) ? "pending" : "idle";
    const cur = view?.current;
    const playing = cur && cur.storyKey === card.key;
    return {
      tracks: st.tracks, trackCount: st.trackCount, price: st.price, currency: st.currency, loading: st.status === "loading", status: st.status,
      cartState: state, trackStates, cartError: cartErrors.get(card.key),
      playingTrackId: playing ? cur.trackId : undefined, cover: playing ? { playing: Boolean(view?.playing) } : null,
      supporters: card.supportersFromLine ?? (item && item.supporters >= 0 ? item.supporters : null),
      artist: card.artist, artistUrl: artistUrl(card, item?.subdomain), label: st.label, albumTitle: card.title,
    };
  };
  const toolbarProps = () => {
    const all = cards();
    const known = all.map((c) => enrichment.stateFor(c)).filter((s) => s.status === "loaded");
    const cur = view?.current;
    const here = Boolean(cur && fromThisGrid(cur.storyKey));
    const idx = cur ? cur.tracks.findIndex((t) => t.trackId === cur.trackId) : -1;
    return {
      items: all.length, trackCount: known.reduce((n, s) => n + s.tracks.length, 0),
      playing: here && Boolean(view?.playing),
      ...(here && idx >= 0 ? { playingIndex: idx + 1, playingOf: cur!.tracks.length } : {}),
      loadedFor: known.length,
      onPlayAll: playAll,
    };
  };

  // ---- mounts ----
  toolbar = mountToolbar(doc, container, toolbarProps, getURL);
  const coarse = (() => { try { return typeof globalThis.matchMedia === "function" && globalThis.matchMedia("(pointer: coarse)").matches; } catch { return false; } })();
  const cardsHandle = startCards({
    doc, container, cards, view: viewFor, ...(hooks.near ? { near: hooks.near } : {}), getURL, coarse,
    onPlayTrack: (card, trackId) => playCard(card, trackId),
    onBuyTrack: (card, trackId) => {
      const st = enrichment.stateFor(card); const t = st.tracks.find((x) => x.id === trackId);
      if (!t || t.price === undefined) return;
      void cartAdd(`t${trackId}`, { itemType: "t", itemId: trackId, bandId: card.bandId, unitPrice: t.price, ...(st.currency ? { currency: st.currency } : {}) }, t.title);
    },
    onAddToCart: (card) => {
      const st = enrichment.stateFor(card);
      if (st.price === undefined) return;
      void cartAdd(card.key, { itemType: card.type, itemId: card.tralbumId, bandId: card.bandId, unitPrice: st.price, ...(st.currency ? { currency: st.currency } : {}) }, card.title);
    },
    onCover: (card) => playCard(card, 0),
    onChip: (card) => { pressCollectors(card); },
  });
  cleanups.push(interceptGridPlay(container, (card) => playCard(card, 0)));
  const sync = () => {
    grid = activeGrid(container);
    cardsHandle.scan();
    for (const c of cards()) enrichment.observe(c);
    toolbar?.refresh();
  };
  cleanups.push(observeGrids(container, sync));
  client.start();
  sync();
  if (background) executorOn();
  debug(`mounted on the ${grid?.tab ?? "no"} grid with ${cards().length} cards`);

  return {
    setBackground: (on) => { background = on; if (on) executorOn(); else executorOff(); },
    stop: () => {
      client.command({ command: "stop" });
      executorOff();
      for (const c of cleanups.splice(0)) { try { c(); } catch { /* best effort */ } }
      try { enrichment.stop(); } catch { /* fine */ }
      try { cardsHandle.stop(); } catch { /* fine */ }
      try { toolbar?.unmount(); } catch { /* fine */ }
      toolbar = null;
      try { bar?.unmount(); } catch { /* fine */ }
      bar = null;
      client.stop();
    },
  };
}
