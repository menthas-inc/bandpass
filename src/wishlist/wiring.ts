// The fan page's glue (005): the per-card treatment, the enrichment
// controller, the shared cart flow and 004's player on the person's own wishlist and
// collection grids. Everything here is fenced; nothing of ours reaches the page's
// world (BP-1). Selectors live in src/host/fanpage.ts (BP-4).
import { browser } from "wxt/browser";
import { activeGrid, artistUrl, collectorsOpen, findFanContainer, gridCards, interceptGridPlay, observeGrids, pressCollectors, type FanItem, type FanPageData, type GridCard } from "../host/fanpage";
import { HOST_STORY_COLUMN_WIDTH } from "../host/feed";
import { pauseHostAudio } from "../host/takeover";
import { setWishlisted, reflectWishlisted, isPurchased, isWishlisted, observeWishlisted } from "../host/wishlist";
import { setFollowing } from "../host/follow";
import { albumOf } from "../player/PlayerView";
import { getRelease, onReleasesChanged } from "../feed/releaseCache";
import { collection, invalidateCollection, patchCollection } from "../feed/collectionCache";
import { enqueue, raise, remove, taskKey, type Task } from "../scheduler/queue";
import { onStateChanged, readState, updateState } from "../scheduler/store";
import { status as schedulerStatus, type SchedulerState } from "../scheduler/queue";
import { startExecutor } from "../scheduler/executor";
import { runTask } from "../feed/tasks";
import { PlayerClient, type ClientPort } from "../player/client";
import { startShortcuts } from "../player/shortcuts";
import { playsCard } from "../player/run";
import { mountBar, type BarHandle } from "../player/bar";
import { formatMoney } from "../host/cart";
import { CartFlow } from "../player/cartFlow";
import type { PlayerView } from "../messages";
import { getSettings, onSettingsChanged, type Settings } from "../storage/settings";
import { queueNote } from "./queueNote";
import { heardWithAlbum, watchHeard } from "../feed/heardStore";
import { startEnrichment, type CardTracks } from "./enrichment";
import { startCards, type CardView, type CartState } from "./cards";
import { watchLikeOn } from "../recommend/likeOn";
import { TASTE_ORIGIN, fanPageOrigin } from "../recommend/metrics";

export interface FanPageHooks {
  alive?(): boolean;
  onDead?(): void;
  /** The port factory; tests hand in a fake. */
  connect?(name: string): ClientPort;
  /** Which cards are near the viewport; tests hand in a stub. */
  near?(li: HTMLElement): "near" | "far" | "gone";
  /** Which events count as the person's (default `isTrusted`); tests hand in `() => true`. */
  trusted?(e: Event): boolean;
}
/** 013: Bandpass's own grid standing in for Bandcamp's on the collection tab; its cards are treated, enriched and played as Bandcamp's are. */
export interface StandInSource { cards(): GridCard[]; box(): HTMLElement | null; /** Followed buyers per item once its list is known. */ following?(key: string): number | undefined; /** 026: the stand-in is in the fan's taste order; a play from it says so in its origin (AC-15). */ taste?: true }
export interface FanPageHandles {
  stop(): void; setBackground(on: boolean): void;
  /** 013: while set, the cards are the stand-in's and `items` join the page's own item data (purchasable, preorder, supporters, track counts).
      026: the slot has one owner (the collection tab's grid, or the wishlist's): a clear from a caller that does not hold it changes nothing (host-page review, Stop 3). */
  setStandIn(source: StandInSource | null, items?: FanItem[], owner?: string): void;
  /** 013: a press on a stand-in card's art, already checked as the person's. */
  play(card: GridCard): void;
}

const holderId = () => `h${Math.random().toString(36).slice(2, 10)}`;
function debug(message: string): void { if (import.meta.env.DEV) console.debug(`[bandpass] fan page: ${message}`); }

export function startFanPage(doc: Document, settings: Pick<Settings, "enabled" | "background">, data: FanPageData, getURL: (p: string) => string = (p) => p, hooks: FanPageHooks = {}): FanPageHandles {
  const noop: FanPageHandles = { stop: () => undefined, setBackground: () => undefined, setStandIn: () => undefined, play: () => undefined };
  const container = findFanContainer(doc);
  // 013: any fan's page, the person's own or another's; `data` exists only with a logged-in viewer, whose id keys everything below.
  if (!container) return noop;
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
  let standIn: StandInSource | null = null; let standInOwner: string | undefined;
  // One read of the grid per sync (the observer's debounced callback), not one per repaint (review 2026-09-09).
  let cardList: GridCard[] = [];
  const cards = (): GridCard[] => cardList;
  const cardFor = (key: string | undefined): GridCard | null => (key ? cards().find((c) => c.key === key) ?? null : null);

  // ---- player ----
  let view: PlayerView | null = null;
  let bar: BarHandle | null = null;
  const refreshAll = () => { cardsHandle?.refresh(); };
  let collectionCache: { wishlisted: string[]; owned: string[] } | null = null;
  const refreshCollection = () => { void collection(fanId).then((c) => { collectionCache = c ? { wishlisted: c.wishlisted, owned: c.owned } : null; if (view) bar?.render(view); }).catch(() => undefined); };
  const client = new PlayerClient({
    fanId, holder, connect: (name) => (hooks.connect ? hooks.connect(name) : (browser.runtime.connect({ name }) as never)),
    cards, lookup: (key) => cardFor(key) ?? undefined,
    onBusy: (busy) => { playerFetching = busy; if (!busy) void updateState((s) => s).catch(() => undefined); },
    onView: (v) => { const had = view?.current?.storyKey; view = v; if (v.current) { if (!bar) bar = makeBar(); if (had !== v.current.storyKey) watchCard(v.current.storyKey); bar.render(v); if (!collectionCache) refreshCollection(); if (had !== v.current.storyKey) { loadAlbum(); } } else { bar?.render(v); if (had) watchCard(undefined); } refreshAll(); },
    onPosition: (p) => { if (view) { view = { ...view, ...p }; bar?.render(view); } },
    onNote: (note) => { if (view) { view = { ...view, note }; bar?.render(view); } },
    alive: hooks.alive, onDead: hooks.onDead,
  });
  cleanups.push(startShortcuts(doc, { view: () => view, command: (c) => client.command(c), album: (c) => client.albumOf(c), playIn: (id) => { const c = view?.current; if (c) void client.playIn(c, id); } }));

  // ---- the queue's state, for the loading line (007 fix): read once, then on change, repainting at most twice a second ----
  let schedulerState: SchedulerState | null = null;
  let stateTimer: ReturnType<typeof setTimeout> | null = null;
  const onScheduler = (st: SchedulerState) => { schedulerState = st; debug(`queue ${st.queue.length}, ${schedulerStatus(st, Date.now()).kind}`); enrichment.queueChanged(new Set(st.queue.map((t) => taskKey(t)))); if (stateTimer) return; stateTimer = setTimeout(() => { stateTimer = null; refreshAll(); }, 500); };
  cleanups.push(onStateChanged(onScheduler));
  void readState().then(onScheduler).catch(() => undefined);
  cleanups.push(() => { if (stateTimer) clearTimeout(stateTimer); });
  const loadingNote = (card: { type: "a" | "t"; tralbumId: number }, st: CardTracks): string | undefined => {
    if (st.status !== "loading" || !schedulerState) return undefined;
    const key = taskKey({ kind: "release", tralbumType: card.type, tralbumId: card.tralbumId });
    const at = schedulerState.queue.findIndex((t) => taskKey(t) === key);
    return queueNote(schedulerStatus(schedulerState, Date.now()), at < 0 ? null : at);
  };

  // ---- heard (011): the play-only record, followed live ----
  const heard = watchHeard(fanId, () => refreshAll());
  cleanups.push(() => heard.stop());

  // ---- cart ----
  const cart = new CartFlow({ fanId, doc });
  // "Buy at the minimum" (2026-09-14): off, a card's cart control opens the picker and the amount arrives with the callback.
  let askPrice = false;
  void getSettings().then((s) => { askPrice = !s.buyAtMinimum; refreshAll(); }).catch(() => undefined);
  cleanups.push(onSettingsChanged((s) => { askPrice = !s.buyAtMinimum; refreshAll(); }));
  const cartErrors = new Map<string, string>();
  cleanups.push(cart.onChange(() => refreshAll()));
  void cart.load();
  /** One add through the shared flow; a failure shows in the card's slot (`errorKey`: the card, also for its tracks) and in the live region. */
  const cartAdd = async (key: string, item: { itemType: "a" | "t"; itemId: number; bandId: number; unitPrice: number; currency?: string }, name: string, errorKey = key) => {
    cartErrors.delete(errorKey);
    refreshAll();
    const r = await cart.add({ key, ...item });
    if (!r.ok && r.reason === "rate-limited") cartErrors.set(errorKey, "Bandcamp asked us to wait a moment.");
    else if (!r.ok && r.reason === "failed") cartErrors.set(errorKey, errorKey === key ? "Could not add. Try again." : `Could not add ${name}. Try again.`);
    refreshAll();
  };

  // ---- follow, the album drawer and the drawer's hearts: the bar alike on every page (the person, 2026-09-14 evening) ----
  // No page data here names the bands the person follows (the follow list is 008's): until a press answers, unknown reads as not
  // following, the feed's own fallback for a band outside its page data; the server's answer corrects the control.
  const followOverrides = new Map<number, boolean>();
  let followPending = false;
  const following = (): boolean | null => { const c = view?.current; return c?.bandId ? followOverrides.get(c.bandId) ?? false : null; };
  const toggleFollow = async () => {
    const c = view?.current; if (!c?.bandId || followPending) return;
    const on = !following();
    followPending = true; bar?.setFollowPending(true);
    const r = await setFollowing({ fanId, bandId: c.bandId }, on, doc).catch(() => ({ ok: false as const }));
    followPending = false;
    if (r.ok) followOverrides.set(c.bandId, r.value);
    else if (view) view = { ...view, note: on ? "Could not follow this artist" : "Could not unfollow this artist" };
    bar?.setFollowPending(false);
    if (view) bar?.render(view);
  };
  const trackWishOverrides = new Map<number, boolean>();
  const trackWishlisted = (id: number) => trackWishOverrides.get(id) ?? collectionCache?.wishlisted.includes(`t${id}`) ?? false;
  const toggleTrackWishlist = async (trackId: number) => {
    const c = view?.current; if (!c) return;
    const on = !trackWishlisted(trackId);
    const r = await setWishlisted({ fanId, itemId: trackId, itemType: "t", bandId: c.bandId }, on, doc).catch(() => ({ ok: false as const }));
    if (r.ok) { trackWishOverrides.set(trackId, on); await patchCollection(fanId, `t${trackId}`, on).catch(() => undefined); collectionCache = null; refreshCollection(); }
    else if (view) view = { ...view, note: "Could not change the wishlist" };
    if (view) bar?.render(view);
  };
  const loadAlbum = () => { const c = view?.current; if (!c || albumOf(c, client.albumOf(c)).known) return; void client.loadAlbum(c).then((a) => { if (a && view) bar?.render(view); }); };

  // ---- the bar (004's, with this page's state) ----
  let wishlistPending = false;
  let wishlistOverride: { key: string; on: boolean } | null = null;
  const wishlisted = () => { const key = view?.current?.storyKey; if (!key) return false; if (wishlistOverride?.key === key) return wishlistOverride.on; return Boolean(collectionCache?.wishlisted.includes(key)); };
  // The bar's heart follows Bandcamp's own control on the playing card (fix 2026-09-10).
  let unwatchCard: () => void = () => undefined;
  const watchCard = (key: string | undefined) => {
    unwatchCard(); unwatchCard = () => undefined;
    if (wishlistOverride && wishlistOverride.key !== key) wishlistOverride = null;
    const collect = key ? cardFor(key)?.collect : null;
    if (!collect || !key) return;
    if (isWishlisted(collect) !== wishlisted()) wishlistOverride = { key, on: isWishlisted(collect) };
    unwatchCard = observeWishlisted(collect, (on) => { wishlistOverride = { key, on }; void invalidateCollection(fanId).catch(() => undefined); collectionCache = null; if (view) bar?.render(view); });
  };
  cleanups.push(() => unwatchCard());
  const releaseKey = (c: NonNullable<PlayerView["current"]>) => (c.releaseType === "t" ? `t${c.trackId}` : `a${c.albumId}`);
  const cartPrice = (kind: "track" | "release", trackId?: number) => {
    const c = view?.current; if (!c || c.purchasable === false || !c.currency) return null;
    if (kind === "release") return !c.price || collectionCache?.owned.includes(releaseKey(c)) ? null : { amount: c.price, currency: c.currency };
    // A single track's rows come from its loaded album, as on the feed (parity, 2026-09-14 evening).
    const a = albumOf(c, client.albumOf(c)).release;
    const t = a.tracks.find((x) => x.trackId === trackId);
    return !t || !t.price || collectionCache?.owned.includes(`t${t.trackId}`) ? null : { amount: t.price, currency: a.currency ?? c.currency };
  };
  const makeBar = () => mountBar(doc, {
    getURL, ...(hooks.trusted ? { trusted: hooks.trusted } : {}),
    // The bar sits at the feed's width, centred on the grid (AC-5).
    column: () => { const r = (standIn?.box() ?? grid?.list)?.getBoundingClientRect(); return r && r.width > 0 ? { left: r.left + r.width / 2 - HOST_STORY_COLUMN_WIDTH / 2, width: HOST_STORY_COLUMN_WIDTH } : null; },
    onCommand: (c) => client.command(c),
    onWishlist: (kind) => { void toggleWishlist(kind); },
    onFollow: () => { void toggleFollow(); },
    following,
    // The album drawer open: the current album's rest plays ahead of the run; closed: card by card (as on the feed).
    album: (c) => client.albumOf(c), onAlbumOpen: loadAlbum, onPlayIn: (trackId) => { const c = view?.current; if (c) void client.playIn(c, trackId); },
    trackWishlisted, onWishlistTrack: (id) => { void toggleTrackWishlist(id); },
    // A set-price release posts as it is even with the setting off (UX review 2026-09-14 evening).
    askPrice: () => askPrice && !view?.current?.setPrice,
    onCart: (kind, trackId, amount) => {
      const c = view?.current; if (!c) return;
      const price = cartPrice(kind, trackId); if (!price) return;
      const key = kind === "release" ? releaseKey(c) : `t${trackId}`;
      void cartAdd(key, kind === "release" ? { itemType: (c.releaseType ?? "a") as "a" | "t", itemId: c.releaseType === "t" ? c.trackId : c.albumId, bandId: c.bandId, unitPrice: Math.max(price.amount, amount ?? price.amount), currency: price.currency } : { itemType: "t", itemId: trackId!, bandId: c.bandId, unitPrice: Math.max(price.amount, amount ?? price.amount), currency: price.currency }, kind === "release" ? c.album || c.title : c.tracks.find((t) => t.trackId === trackId)?.title ?? c.title).then(() => { if (view && cart.inCart(key)) { view = { ...view, note: `Added to your cart · ${formatMoney(amount ?? price.amount, price.currency)}` }; bar?.render(view); } });
    },
    inCart: (kind, trackId) => { const c = view?.current; return Boolean(c && cart.inCart(kind === "release" ? releaseKey(c) : `t${trackId}`)); },
    cartPrice,
    owned: (key) => Boolean(collectionCache?.owned.includes(key)),
    onOpen: (kind) => { const url = linkFor(kind); if (url) { try { window.open(url, "_blank", "noopener"); } catch { /* blocked */ } } },
    wishlisted,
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
  const enrichment = startEnrichment({
    cards,
    enqueue: async (task: Task) => { await updateState((s) => (s.queue.some((t) => taskKey(t) === taskKey(task)) ? raise(s, taskKey(task), task.priority) : enqueue(s, task))); },
    drop: async (key) => { await updateState((s) => remove(s, key)); },
    getRelease: (key) => getRelease(key),
    onReleasesChanged,
    featured: (key) => data.featured.get(key),
    askEnabled: () => background,
    onChange: () => { refreshAll(); },
  });
  // A forwarded collectors press at most once every two seconds per card: the press is the person's, the request is Bandcamp's, and a repeat is what a rate limiter sees.
  const collectorsPressedAt = new Map<string, number>();

  // ---- play ----
  const playCard = (card: GridCard, startTrackId: number) => {
    bar?.restoreDrawer();
    pauseHostAudio(doc);
    const c = view?.current;
    if (c && playsCard(c, card.key)) {
      if (!startTrackId || startTrackId === c.trackId) { client.command({ command: view!.playing ? "pause" : "resume" }); return; }
      if (c.tracks.some((t) => t.trackId === startTrackId)) { client.command({ command: "playTrack", trackId: startTrackId }); return; }
    }
    // 0 means the first track: on the grids a card press plays the whole release from the top, not from the featured track.
    void client.play(card, cards(), { expand: true, startTrackId, origin: `${fanPageOrigin(data.ownPage, doc.location.pathname)}${standIn?.taste ? TASTE_ORIGIN : ""}` });
  };

  // ---- views ----
  const cartStateFor = (card: GridCard, st: CardTracks): CartState => {
    const item = data.items.get(card.key);
    // The person's own ownership only: the card's actions state and the page's viewer lookup are the viewer's; `item.owned` is set only on the person's own page (013 AC-2).
    if (card.ownedAttr || item?.owned || data.viewerOwned.has(card.key) || collectionCache?.owned.includes(card.key)) return "owned";
    if (item?.preorder) return "preorder";
    if (!card.purchasableAttr || item?.purchasable === false || st.purchasable === false || item?.packageOnly) return "unpurchasable";
    if (st.price === 0) return "unpurchasable"; // a zero minimum: Bandcamp hands it out as a download, never as a cart line (2026-10-08)
    if (cart.inCart(card.key)) return "incart";
    if (cart.pending(card.key)) return "pending";
    return "idle";
  };
  const viewFor = (card: GridCard): CardView => {
    const st = enrichment.stateFor(card);
    const item = data.items.get(card.key);
    const state = cartStateFor(card, st);
    // A preorder has no album row (Bandcamp's own row says preorder) but its released tracks are sold one by one (research 2026-09-09).
    const buyable = state === "idle" || state === "pending" || state === "preorder";
    const trackStates: CardView["trackStates"] = {};
    // A track card offers its row buy as well as the cart row (the person, 2026-09-09; the cart flow keys both on the same item).
    for (const t of st.tracks) trackStates[String(t.id)] = !buyable || t.price === 0 ? "none" : cart.inCart(`t${t.id}`) ? "incart" : cart.pending(`t${t.id}`) ? "pending" : "idle";
    const cur = view?.current;
    const playing = cur && playsCard(cur, card.key);
    return {
      tracks: st.tracks, trackCount: st.trackCount ?? item?.trackCount, setPrice: st.setPrice, price: st.price, currency: st.currency, loading: st.status === "loading", status: st.status,
      cartState: state, trackStates, cartError: cartErrors.get(card.key), note: loadingNote(card, st),
      playingTrackId: playing ? cur.trackId : undefined, cover: playing ? { playing: Boolean(view?.playing) } : null,
      supporters: card.supportersFromLine ?? (item && item.supporters >= 0 ? item.supporters : null),
      artist: card.artist, artistUrl: artistUrl(card, item?.subdomain), label: st.label, albumTitle: card.title,
      collectorsOpen: collectorsOpen(card),
      // 013: no collectors line to forward to (Bandpass's own card, or a host card without one): the chip is a named image, not a dead button.
      chipInert: !card.alsoLink,
      ...(standIn?.following?.(card.key) !== undefined ? { following: standIn.following(card.key) } : {}),
      heard: heardWithAlbum((k) => heard.has(k), card.key, data.items.get(card.key)?.albumId),
    };
  };
  // ---- mounts ----
  const coarse = (() => { try { return typeof globalThis.matchMedia === "function" && globalThis.matchMedia("(pointer: coarse)").matches; } catch { return false; } })();
  // 027 AC-4: More like this only while Like this exists (Recommendations on, connected to the Bandpass server); the cards follow it.
  const like = watchLikeOn(fanId, () => refreshAll());
  cleanups.push(() => like.stop());
  const cardsHandle = startCards({
    like,
    doc, container, cards, view: viewFor, ...(hooks.near ? { near: hooks.near } : {}), ...(hooks.trusted ? { trusted: hooks.trusted } : {}), getURL, coarse,
    onPlayTrack: (card, trackId) => playCard(card, trackId),
    askPrice: () => askPrice,
    onBuyTrack: (card, trackId, amount) => {
      const st = enrichment.stateFor(card); const t = st.tracks.find((x) => x.id === trackId);
      if (!t || t.price === undefined) return;
      void cartAdd(`t${trackId}`, { itemType: "t", itemId: trackId, bandId: card.bandId, unitPrice: Math.max(t.price, amount ?? t.price), ...(st.currency ? { currency: st.currency } : {}) }, t.title, card.key);
    },
    onAddToCart: (card, amount) => {
      const st = enrichment.stateFor(card);
      if (st.price === undefined) return;
      void cartAdd(card.key, { itemType: card.type, itemId: card.tralbumId, bandId: card.bandId, unitPrice: Math.max(st.price, amount ?? st.price), ...(st.currency ? { currency: st.currency } : {}) }, card.title);
    },
    onCover: (card) => playCard(card, 0),
    onChip: (card) => { const now = Date.now(); if (now - (collectorsPressedAt.get(card.key) ?? 0) < 2_000) return; if (pressCollectors(card)) collectorsPressedAt.set(card.key, now); },
  });
  cleanups.push(interceptGridPlay(container, (card) => playCard(card, 0), { ...(hooks.trusted ? { trusted: hooks.trusted } : {}), within: () => grid?.list ?? null }));
  let observed = new Map<string, GridCard>();
  const sync = () => {
    grid = activeGrid(container);
    cardList = standIn ? standIn.cards() : grid ? gridCards(grid.list) : [];
    cardsHandle.scan();
    // Cards no longer in the grid leave the enrichment's observer and maps; the rest are (re)observed.
    const present = new Map(cardList.map((c) => [c.key, c] as const));
    for (const [key, c] of observed) if (!present.has(key)) enrichment.unobserve(c);
    for (const c of cardList) enrichment.observe(c);
    observed = present;
  };
  cleanups.push(observeGrids(container, sync));
  client.start();
  sync();
  if (background) executorOn();
  debug(`mounted on the ${grid?.tab ?? "no"} grid with ${cards().length} cards`);

  return {
    setStandIn: (source, items = [], owner) => {
      if (!source && standIn && standInOwner !== owner) return;
      for (const i of items) if (!data.items.has(i.key)) data.items.set(i.key, i);
      standIn = source; standInOwner = source ? owner : undefined;
      sync();
    },
    play: (card) => playCard(card, 0),
    setBackground: (on) => { background = on; if (on) { executorOn(); enrichment.rearm(); } else executorOff(); },
    stop: () => {
      client.command({ command: "stop" });
      executorOff();
      for (const c of cleanups.splice(0)) { try { c(); } catch { /* best effort */ } }
      try { enrichment.stop(); } catch { /* fine */ }
      try { cardsHandle.stop(); } catch { /* fine */ }
      try { bar?.unmount(); } catch { /* fine */ }
      bar = null;
      client.stop();
    },
  };
}
