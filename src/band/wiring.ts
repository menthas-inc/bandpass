// The band page's glue (011): a band's or a label's own grid on its Bandcamp subdomain. The grid's cards,
// the enrichment controller, the shared cart flow, 004's player and the heard record, as on discover
// without its layout and its results call: the cards carry their own ids, the release call the rest.
// Every selector lives in src/host/bandpage.ts (BP-4); nothing of ours reaches the page's world (BP-1).
import { browser } from "wxt/browser";
import { artBox, bandCards, bandColumn, extrasMountPoint, findMusicGrid, gridCards, hideGridCards, interceptBandPlay, loadPendingArt, observeGrid, openFeatured, reorderGrid, treatBandCard, type BandCard } from "../host/bandpage";
import { mountRow, ORDER_NAMES } from "../collection/controls";
import { TASTE, loadScenes, loadTaste, tasteKey, tasteOffered, tasteOrder } from "../taste/client";
import { sceneFilter, type SceneLoad } from "../scenes/filter";
import type { TasteWhy } from "../sync/lists";
import { newSeed, shuffled } from "../shuffle";
import { HOST_STORY_COLUMN_WIDTH } from "../host/feed";
import { pauseHostAudio } from "../host/takeover";
import { setWishlisted } from "../host/wishlist";
import { setFollowing } from "../host/follow";
import { formatMoney } from "../host/cart";
import { albumOf } from "../player/PlayerView";
import { collection, invalidateCollection, patchCollection } from "../feed/collectionCache";
import { getRelease, onReleasesChanged } from "../feed/releaseCache";
import { watchHeard } from "../feed/heardStore";
import { runTask } from "../feed/tasks";
import { enqueue, raise, remove, taskKey, status as schedulerStatus, type SchedulerState, type Task } from "../scheduler/queue";
import { onStateChanged, readState, updateState } from "../scheduler/store";
import { startExecutor } from "../scheduler/executor";
import { PlayerClient, type ClientPort } from "../player/client";
import { startShortcuts } from "../player/shortcuts";
import { playsCard } from "../player/run";
import { mountBar, type BarHandle } from "../player/bar";
import { CartFlow } from "../player/cartFlow";
import type { PlayerView } from "../messages";
import { getSettings, onSettingsChanged, type Settings } from "../storage/settings";
import { queueNote } from "../wishlist/queueNote";
import { startEnrichment, type CardTracks } from "../wishlist/enrichment";
import { startCards, type CardView, type CartState } from "../wishlist/cards";
import { watchLikeOn } from "../recommend/likeOn";
import { paletteFromColor, type Palette } from "../wishlist/palette";
import { BAND_ORIGIN, TASTE_ORIGIN } from "../recommend/metrics";

export interface BandPageContext { fanId: number; /** The page's own origin, checked by the caller against the subdomain pattern. */ origin: string }
export interface BandPageHooks {
  alive?(): boolean;
  onDead?(): void;
  connect?(name: string): ClientPort;
  near?(li: HTMLElement): "near" | "far" | "gone";
  trusted?(e: Event): boolean;
  /** 026: Your taste: whether this build offers the order row (it has a server), and the ask over the worker's port; tests hand in a fake. */
  taste?: { offered: boolean; load: typeof loadTaste };
  /** 033: the scenes ask over the worker's port, where Your taste is offered; tests hand in a fake. */
  scenes?: SceneLoad;
}
export interface BandPageHandles { stop(): void; setBackground(on: boolean): void }

/** A card narrower than this draws the extras' narrow variant (AC-4): four columns of 168 px; three are 232 px. */
const NARROW_BELOW = 200;
const holderId = () => `h${Math.random().toString(36).slice(2, 10)}`;
function debug(message: string): void { if (import.meta.env.DEV) console.debug(`[bandpass] band page: ${message}`); }

export function startBandPage(doc: Document, settings: Pick<Settings, "enabled" | "background">, ctx: BandPageContext, getURL: (p: string) => string = (p) => p, hooks: BandPageHooks = {}): BandPageHandles {
  const noop: BandPageHandles = { stop: () => undefined, setBackground: () => undefined };
  const grid = findMusicGrid(doc);
  if (!grid || !(ctx.fanId > 0)) return noop;
  const fanId = ctx.fanId;
  // The featured releases and the grid share one column: the cards' hosts, the art press and the cleanup scan live there.
  const column = bandColumn(grid);
  const holder = holderId();
  const cleanups: Array<() => void> = [];
  openFeatured(grid, true);
  cleanups.push(() => openFeatured(grid, false));
  let background = settings.background;
  let stopExecutor: (() => void) | null = null;
  let playerFetching = false;
  const executorOn = () => { if (!stopExecutor) stopExecutor = startExecutor({ holder, runner: runTask, enabled: () => background && !playerFetching }); };
  const executorOff = () => { stopExecutor?.(); stopExecutor = null; };

  // ---- the grid ----
  let cardList: BandCard[] = [];
  const cards = (): BandCard[] => cardList;
  const cardFor = (key: string | undefined): BandCard | null => (key ? cards().find((c) => c.key === key) ?? null : null);

  // ---- the person's collection: owned and wishlisted, cached six hours (the page carries neither) ----
  let collectionCache: { wishlisted: string[]; owned: string[] } | null = null;
  const refreshCollection = () => { void collection(fanId).then((c) => { collectionCache = c ? { wishlisted: c.wishlisted, owned: c.owned } : null; refreshAll(); if (view) bar?.render(view); }).catch(() => undefined); };
  const owned = (key: string) => Boolean(collectionCache?.owned.includes(key));

  // ---- player ----
  let view: PlayerView | null = null;
  let bar: BarHandle | null = null;
  const refreshAll = () => { cardsHandle?.refresh(); };
  let wishlistPending = false;
  let wishlistOverride: { key: string; on: boolean } | null = null;
  const wishlisted = () => { const key = view?.current?.storyKey; if (!key) return false; if (wishlistOverride?.key === key) return wishlistOverride.on; return Boolean(collectionCache?.wishlisted.includes(key)); };
  const toggleWishlist = async (kind: "track" | "release") => {
    const c = view?.current; if (!c || wishlistPending) return;
    const on = !wishlisted();
    const item = kind === "track" ? { itemId: c.trackId, itemType: "t" as const } : { itemId: c.releaseType === "t" ? c.trackId : c.albumId, itemType: (c.releaseType ?? "a") as "a" | "t" };
    wishlistPending = true; bar?.setWishlistPending(true);
    const r = await setWishlisted({ fanId, ...item, bandId: c.bandId }, on, doc).catch(() => ({ ok: false as const }));
    wishlistPending = false;
    if (r.ok) { wishlistOverride = { key: c.storyKey, on }; await invalidateCollection(fanId).catch(() => undefined); collectionCache = null; refreshCollection(); }
    else if (view) view = { ...view, note: "Could not change the wishlist" };
    bar?.setWishlistPending(false);
    if (view) bar?.render(view);
  };
  // No page data here names the bands the person follows: unknown reads as not following until a press answers (as on discover).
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
  const client = new PlayerClient({
    fanId, holder, connect: (name) => (hooks.connect ? hooks.connect(name) : (browser.runtime.connect({ name }) as never)),
    cards, lookup: (key) => cardFor(key) ?? undefined,
    onBusy: (busy) => { playerFetching = busy; if (!busy) void updateState((s) => s).catch(() => undefined); },
    onView: (v) => { const had = view?.current?.storyKey; view = v; if (v.current) { if (!bar) bar = makeBar(); bar.render(v); if (had !== v.current.storyKey) { loadAlbum(); } } else bar?.render(v); refreshAll(); },
    onPosition: (p) => { if (view) { view = { ...view, ...p }; bar?.render(view); } },
    onNote: (note) => { if (view) { view = { ...view, note }; bar?.render(view); } },
    alive: hooks.alive, onDead: hooks.onDead,
  });
  cleanups.push(startShortcuts(doc, { view: () => view, command: (c) => client.command(c), album: (c) => client.albumOf(c), playIn: (id) => { const c = view?.current; if (c) void client.playIn(c, id); } }));

  // ---- the queue's state, for the loading line ----
  let schedulerState: SchedulerState | null = null;
  let stateTimer: ReturnType<typeof setTimeout> | null = null;
  const onScheduler = (st: SchedulerState) => { schedulerState = st; enrichment.queueChanged(new Set(st.queue.map((t) => taskKey(t)))); if (stateTimer) return; stateTimer = setTimeout(() => { stateTimer = null; refreshAll(); }, 500); };
  cleanups.push(onStateChanged(onScheduler));
  void readState().then(onScheduler).catch(() => undefined);
  cleanups.push(() => { if (stateTimer) clearTimeout(stateTimer); });
  const loadingNote = (card: { type: "a" | "t"; tralbumId: number }, st: CardTracks): string | undefined => {
    if (st.status !== "loading" || !schedulerState) return undefined;
    const key = taskKey({ kind: "release", tralbumType: card.type, tralbumId: card.tralbumId });
    const at = schedulerState.queue.findIndex((t) => taskKey(t) === key);
    return queueNote(schedulerStatus(schedulerState, Date.now()), at < 0 ? null : at);
  };

  // ---- heard: the play-only record, followed live ----
  const heard = watchHeard(fanId, () => refreshAll());
  cleanups.push(() => heard.stop());

  // ---- cart ----
  const cart = new CartFlow({ fanId, doc });
  let askPrice = false;
  void getSettings().then((s) => { askPrice = !s.buyAtMinimum; refreshAll(); }).catch(() => undefined);
  cleanups.push(onSettingsChanged((s) => { askPrice = !s.buyAtMinimum; refreshAll(); }));
  const cartErrors = new Map<string, string>();
  cleanups.push(cart.onChange(() => refreshAll()));
  void cart.load();
  const cartAdd = async (key: string, item: { itemType: "a" | "t"; itemId: number; bandId: number; unitPrice: number; currency?: string }, errorKey = key) => {
    cartErrors.delete(errorKey);
    refreshAll();
    const r = await cart.add({ key, ...item });
    if (!r.ok && r.reason === "rate-limited") cartErrors.set(errorKey, "Bandcamp asked us to wait a moment.");
    else if (!r.ok && r.reason === "failed") cartErrors.set(errorKey, "Could not add. Try again.");
    refreshAll();
  };

  // ---- the bar ----
  const releaseKey = (c: NonNullable<PlayerView["current"]>) => (c.releaseType === "t" ? `t${c.trackId}` : `a${c.albumId}`);
  const cartPrice = (kind: "track" | "release", trackId?: number) => {
    const c = view?.current; if (!c || c.purchasable === false || !c.currency) return null;
    if (kind === "release") return !c.price || owned(c.storyKey) ? null : { amount: c.price, currency: c.currency };
    const a = albumOf(c, client.albumOf(c)).release;
    const t = a.tracks.find((x) => x.trackId === trackId);
    return !t || !t.price || owned(c.storyKey) ? null : { amount: t.price, currency: a.currency ?? c.currency };
  };
  const linkFor = (kind: "track" | "release") => { const key = view?.current?.storyKey; return kind === "release" ? client.releaseUrl(key) ?? cardFor(key)?.itemUrl : cardFor(key)?.itemUrl ?? client.releaseUrl(key); };
  const makeBar = () => mountBar(doc, {
    getURL, ...(hooks.trusted ? { trusted: hooks.trusted } : {}),
    // The bar at the feed's width, centred under the grid (as on discover).
    column: () => { const r = grid.getBoundingClientRect(); return r.width > 0 ? { left: r.left + r.width / 2 - HOST_STORY_COLUMN_WIDTH / 2, width: HOST_STORY_COLUMN_WIDTH } : null; },
    onCommand: (c) => client.command(c),
    onWishlist: (kind) => { void toggleWishlist(kind); },
    onFollow: () => { void toggleFollow(); },
    following,
    album: (c) => client.albumOf(c), onAlbumOpen: loadAlbum, onPlayIn: (trackId) => { const c = view?.current; if (c) void client.playIn(c, trackId); },
    trackWishlisted, onWishlistTrack: (id) => { void toggleTrackWishlist(id); },
    askPrice: () => askPrice && !view?.current?.setPrice,
    onCart: (kind, trackId, amount) => {
      const c = view?.current; if (!c) return;
      const price = cartPrice(kind, trackId); if (!price) return;
      const key = kind === "release" ? releaseKey(c) : `t${trackId}`;
      void cartAdd(key, kind === "release" ? { itemType: (c.releaseType ?? "a") as "a" | "t", itemId: c.releaseType === "t" ? c.trackId : c.albumId, bandId: c.bandId, unitPrice: Math.max(price.amount, amount ?? price.amount), currency: price.currency } : { itemType: "t", itemId: trackId!, bandId: c.bandId, unitPrice: Math.max(price.amount, amount ?? price.amount), currency: price.currency }).then(() => { if (view && cart.inCart(key)) { view = { ...view, note: `Added to your cart · ${formatMoney(amount ?? price.amount, price.currency)}` }; bar?.render(view); } });
    },
    inCart: (kind, trackId) => { const c = view?.current; return Boolean(c && cart.inCart(kind === "release" ? releaseKey(c) : `t${trackId}`)); },
    cartPrice,
    owned,
    onOpen: (kind) => { const url = linkFor(kind); if (url) { try { window.open(url, "_blank", "noopener"); } catch { /* blocked */ } } },
    wishlisted,
    hasLink: (kind) => Boolean(linkFor(kind)),
  });

  // ---- enrichment ----
  const enrichment = startEnrichment({
    cards,
    enqueue: async (task: Task) => { await updateState((s) => (s.queue.some((t) => taskKey(t) === taskKey(task)) ? raise(s, taskKey(task), task.priority) : enqueue(s, task))); },
    drop: async (key) => { await updateState((s) => remove(s, key)); },
    getRelease: (key) => getRelease(key),
    onReleasesChanged,
    featured: () => undefined,
    askEnabled: () => background,
    onChange: () => refreshAll(),
  });

  // ---- play ----
  const playCard = (card: BandCard, startTrackId: number) => {
    bar?.restoreDrawer();
    pauseHostAudio(doc);
    const c = view?.current;
    if (c && playsCard(c, card.key)) {
      if (!startTrackId || startTrackId === c.trackId) { client.command({ command: view!.playing ? "pause" : "resume" }); return; }
      if (c.tracks.some((t) => t.trackId === startTrackId)) { client.command({ command: "playTrack", trackId: startTrackId }); return; }
    }
    // The page names no featured track: every card plays from its first streamable track, as the recommendations do.
    void client.play(card, cards().filter((c) => sceneKeeps(c)), { expand: true, startTrackId, anyTrack: true, origin: `${BAND_ORIGIN}${tasteApplied() ? TASTE_ORIGIN : ""}` });
  };

  // ---- views ----
  const cartStateFor = (card: BandCard, st: CardTracks): CartState => {
    if (owned(card.key)) return "owned";
    if (st.preorder) return "preorder";
    if (st.purchasable === false) return "unpurchasable";
    if (st.price === 0) return "unpurchasable"; // a zero minimum: a download on Bandcamp, never a cart line (2026-10-08)
    if (cart.inCart(card.key)) return "incart";
    if (cart.pending(card.key)) return "pending";
    return "idle";
  };
  // The band's colours: the extras draw in the card's own computed title colour, read on every paint (never the band's design data).
  // Read once per card: a band page's colours do not change under it, and a style read per card per repaint cost every refresh (host-page review 2026-10-14).
  const palettes = new WeakMap<HTMLElement, Palette | undefined>();
  const paletteFor = (card: BandCard): Palette | undefined => {
    if (palettes.has(card.header)) return palettes.get(card.header);
    let p: Palette | undefined;
    try { p = paletteFromColor(doc.defaultView?.getComputedStyle(card.header).color ?? ""); } catch { p = undefined; }
    palettes.set(card.header, p);
    return p;
  };
  const viewFor = (card: BandCard): CardView => {
    const st = enrichment.stateFor(card);
    const state = cartStateFor(card, st);
    const buyable = state === "idle" || state === "pending" || state === "preorder";
    const trackStates: CardView["trackStates"] = {};
    for (const t of st.tracks) trackStates[String(t.id)] = !buyable || t.price === 0 ? "none" : cart.inCart(`t${t.id}`) ? "incart" : cart.pending(`t${t.id}`) ? "pending" : "idle";
    const cur = view?.current;
    const playing = cur && playsCard(cur, card.key);
    return {
      tracks: st.tracks, trackCount: st.trackCount, setPrice: st.setPrice, price: st.price, currency: st.currency, loading: st.status === "loading", status: st.status,
      // The card has no Bandcamp row below to say why there is no cart row (UX review 2026-10-14): the note says it.
      cartState: state, trackStates, cartError: cartErrors.get(card.key), note: loadingNote(card, st) ?? (state === "owned" ? "You own this" : state === "preorder" ? "Pre-order: no cart row until it is out" : undefined),
      playingTrackId: playing ? cur.trackId : undefined, cover: playing ? { playing: Boolean(view?.playing) } : null,
      // No artist line: where one is due (a label's or a collaboration's release) Bandcamp prints it under the title already (live pass 2026-10-14).
      supporters: null, artist: "", artistUrl: null, albumTitle: card.title,
      palette: paletteFor(card), heard: heard.has(card.key),
      // The play control only where something can play: a loaded release with no streamable track gets none (UX review 2026-10-14).
      ...(st.status === "loaded" && st.tracks.length > 0 && st.tracks.every((t) => t.streamable === false) ? {} : { playLabel: `Play ${card.title || "this release"}` }),
    };
  };

  // ---- mounts ----
  const coarse = (() => { try { return typeof globalThis.matchMedia === "function" && globalThis.matchMedia("(pointer: coarse)").matches; } catch { return false; } })();
  // 027 AC-4: More like this only while Like this exists (Recommendations on, connected to the Bandpass server); the cards follow it.
  const like = watchLikeOn(fanId, () => refreshAll());
  cleanups.push(() => like.stop());
  const cardsHandle = startCards({
    like,
    doc, container: column, cards, view: (c) => viewFor(c as BandCard), ...(hooks.near ? { near: hooks.near } : {}), ...(hooks.trusted ? { trusted: hooks.trusted } : {}), getURL, coarse, closed: true,
    narrow: (c) => { try { return c.li.getBoundingClientRect().width < NARROW_BELOW; } catch { return true; } },
    treat: (card, on) => treatBandCard(card as BandCard, on),
    artPlace: (card) => ({ parent: card.li, box: () => artBox(card as BandCard) }),
    mountPoint: (card) => extrasMountPoint(card as BandCard),
    onPlayTrack: (card, trackId) => playCard(card as BandCard, trackId),
    askPrice: () => askPrice,
    onBuyTrack: (card, trackId, amount) => {
      const st = enrichment.stateFor(card); const t = st.tracks.find((x) => x.id === trackId);
      if (!t || t.price === undefined) return;
      void cartAdd(`t${trackId}`, { itemType: "t", itemId: trackId, bandId: card.bandId, unitPrice: Math.max(t.price, amount ?? t.price), ...(st.currency ? { currency: st.currency } : {}) }, card.key);
    },
    onAddToCart: (card, amount) => {
      const v = viewFor(card as BandCard);
      if (v.price === undefined) return;
      void cartAdd(card.key, { itemType: card.type, itemId: card.tralbumId, bandId: card.bandId, unitPrice: Math.max(v.price, amount ?? v.price), ...(v.currency ? { currency: v.currency } : {}) });
    },
    onCover: (card) => playCard(card as BandCard, 0),
    onChip: () => undefined,
  });
  cleanups.push(interceptBandPlay(column, (card) => playCard(card, 0), { ...(hooks.trusted ? { trusted: hooks.trusted } : {}), cardOf: (li) => cards().find((c) => c.li === li) ?? null }));

  let observed = new Map<string, BandCard>();
  const sync = () => {
    try {
      cardList = bandCards(doc, grid, ctx.origin);
      cardsHandle.scan();
      const present = new Map(cardList.map((c) => [c.key, c] as const));
      for (const [key, c] of observed) if (!present.has(key)) enrichment.unobserve(c);
      for (const c of cardList) enrichment.observe(c);
      observed = present;
      orderSync();
    } catch { /* the page keeps working */ }
  };
  // 017, 026: a row above the grid (a build with a server): Bandcamp's order, Random, and Your taste (in the place of 017's
  // order). The grid's own cards are moved into the chosen order; the takeover is named in the spec, and Bandcamp's order,
  // switch-off and leaving put every node back (BP-1). Your taste is chosen at the press and applied when its scores land, so
  // until then the grid and the mark stay as they were (026 AC-4); a failure leaves them as they were too.
  let orderSync: () => void = () => undefined;
  let tasteApplied: () => boolean = () => false;
  /** 033: whether the scene filter keeps a card; until the row is up, every card. */
  let sceneKeeps: (c: BandCard) => boolean = () => true;
  const tasteDeps = hooks.taste ?? { offered: tasteOffered(), load: loadTaste };
  if (tasteDeps.offered && grid.parentElement) {
    const row = mountRow(doc, grid.parentElement, grid);
    type Order = "bandcamp" | "random" | "taste";
    let chosen: Order = "bandcamp"; let applied: Order = "bandcamp"; let reversed = false; let announce = ""; let seed = 0;
    /** Recommendations off: the row does not offer Your taste, and nothing is asked (026, switch-off). */
    let recommend = false;
    let scores: ReadonlyMap<string, number> = new Map(); let state: "idle" | "asking" | "sorted" | TasteWhy = "idle"; let ctl: AbortController | null = null; let askedKeys = "";
    let restore: (() => void) | null = null; let sortedKeys = ""; let stopArt: (() => void) | null = null;
    // 033: Your scenes, the grid's keys asked as they change; the cards it refuses hidden in place, after the order's move.
    const sf = sceneFilter({ load: hooks.scenes ?? loadScenes, render: () => apply() });
    let unhide: (() => void) | null = null; let sceneKeys = "";
    const listScenes = () => { if (!recommend) return; const k = keysNow(); if (k === sceneKeys) return; sceneKeys = k; sf.list(shownCards().map(tasteKey)); };
    sceneKeeps = (c) => !recommend || sf.keeps(tasteKey(c));
    const shownCards = () => gridCards(grid, ctx.origin);
    const keysNow = () => shownCards().map((c) => c.key).sort().join();
    const scored = () => shownCards().reduce((n, c) => n + (scores.has(tasteKey(c)) ? 1 : 0), 0);
    const BANDCAMP = { forward: "Bandcamp's order", reversed: "Bandcamp's order" };
    const TASTE_NAMES = { forward: TASTE.direction(false), reversed: TASTE.direction(true) };
    const render = () => {
      // Said only once Your taste is the chosen order: a row nobody asked about stays quiet (the live pass, 2026-11-19).
      const line = chosen !== "taste" ? null : state === "asking" ? { text: TASTE.asking } : state === "sorted" ? (scored() ? null : { text: TASTE.noneScored })
        : state === "away" || state === "too-many" ? { text: TASTE.failed(state), action: { label: TASTE.retry, onPress: (e: Event) => { if (!hooks.trusted || hooks.trusted(e)) void ask(); } } }
        : state === "idle" ? null : { text: TASTE.failed(state) };
      row.render({
        orders: [{ id: "bandcamp", label: "Bandcamp's order", names: BANDCAMP }, { id: "random", label: "Random", names: ORDER_NAMES.random, shuffle: true }, ...(recommend ? [{ id: "taste", label: TASTE.label, names: TASTE_NAMES }] : [])],
        order: applied, reversed: applied === "taste" && reversed, announce,
        ...(applied === "taste" && state === "sorted" && scored() ? { status: TASTE.sorted(scored(), shownCards().length) } : {}),
        ...(line ? { lines: [line] } : {}),
        ...(sf.where() && !(applied === "taste" && state === "sorted" && scored()) ? { status: `${shownCards().filter(sceneKeeps).length} of ${shownCards().length} shown ${sf.where()}` } : {}),
        ...(recommend && sf.group() ? { scenes: sf.group()!, onScene: (id: string, on: boolean, e: Event) => { if (!hooks.trusted || hooks.trusted(e)) sf.press(id, on); } } : {}),
        onOrder: (id, e) => {
          if (hooks.trusted && !hooks.trusted(e)) return;
          if (id === "taste") {
            if (!recommend) return;
            // Pressed while it is what the grid is in: the other way round, with no ask. Pressed before it ever applied: asked (again).
            if (applied === "taste") { reversed = !reversed; announce = TASTE.direction(reversed); apply(); return; }
            chosen = "taste"; reversed = false; void ask(); return;
          }
          ctl?.abort(); ctl = null; if (state !== "sorted") state = "idle";
          chosen = applied = id === "random" ? "random" : "bandcamp"; reversed = false;
          if (applied === "random") seed = newSeed();   // pressed, or pressed again: a new shuffle (2026-11-10)
          announce = applied === "bandcamp" ? "Bandcamp's order" : ORDER_NAMES.random.forward;
          apply();
        },
      });
    };
    const apply = () => {
      try {
        unhide?.(); unhide = null; restore?.(); restore = null; sortedKeys = ""; stopArt?.(); stopArt = null;
        const shown = applied === "random" ? shuffled(shownCards(), (c) => c.key, seed) : applied === "taste" ? tasteOrder(shownCards(), tasteKey, scores, reversed) : null;
        if (shown) { restore = reorderGrid(grid, shown.map((c) => c.li)); sortedKeys = keysNow(); }
        if (recommend && sf.active()) unhide = hideGridCards(grid, shownCards().filter((c) => !sceneKeeps(c)).map((c) => c.li));
        // lazyload cannot reach the art of a card moved, or moved up by the cards hidden above it
        if (shown || unhide) stopArt = loadPendingArt(shownCards().filter(sceneKeeps).map((c) => c.li));
      } catch { /* Bandcamp's order stands */ }
      render();
    };
    /** One ask for the grid's cards, by the keys their scores are looked up by; what the worker already holds comes back at once. */
    const ask = async () => {
      if (!recommend) return;
      ctl?.abort(); const mine = new AbortController(); ctl = mine; state = "asking"; announce = TASTE.asking; askedKeys = keysNow(); render();
      const live = () => ctl === mine && !mine.signal.aborted;
      const end = await tasteDeps.load(shownCards().map(tasteKey), (s) => {
        if (!live()) return;
        scores = new Map(s);
        if (scores.size && chosen === "taste") { applied = "taste"; apply(); }
      }, { signal: mine.signal }).catch((): "away" => "away");
      if (!live()) return;
      ctl = null;
      if (end === "cancelled") { state = "idle"; return; }
      if (end === "done") { state = "sorted"; announce = scored() ? TASTE.sorted(scored(), shownCards().length) : TASTE.noneScored; }
      else { state = end; announce = TASTE.failed(end); }
      apply();
    };
    tasteApplied = () => applied === "taste";
    // Cards the grid gains while sorted are sorted in (and, under Your taste, asked for first); our own moves change no keys and pass.
    orderSync = () => {
      listScenes();
      if (applied === "random" && keysNow() !== sortedKeys) apply();
      else if (chosen === "taste" && (applied === "taste" || state === "asking") && keysNow() !== askedKeys) void ask();
    };
    cleanups.push(onSettingsChanged((s) => { const on = s.enabled && s.recommend; if (on === recommend) return; recommend = on; if (!on) { sf.none(); sceneKeys = ""; } else listScenes(); if (!on && chosen === "taste") { ctl?.abort(); ctl = null; state = "idle"; chosen = applied = "bandcamp"; reversed = false; apply(); } else render(); }));
    void getSettings().then((s) => { recommend = s.enabled && s.recommend; listScenes(); render(); }).catch(() => undefined);
    cleanups.push(() => { ctl?.abort(); sf.stop(); stopArt?.(); unhide?.(); unhide = null; restore?.(); restore = null; row.unmount(); });
    render();
  }
  cleanups.push(observeGrid(grid, sync));
  client.start();
  refreshCollection();
  sync();
  if (background) executorOn();
  debug(`mounted with ${cards().length} cards`);

  return {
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
