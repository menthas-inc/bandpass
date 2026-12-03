// The discover page's glue (007): the layout, the results index, the per-card treatment,
// the enrichment controller, the shared cart flow and 004's player. Nothing of ours reaches
// the page's world (BP-1); selectors and the endpoint live in src/host/discover.ts (BP-4).
import { browser } from "wxt/browser";
import { applyDiscoverLayout, discoverCards, discoverRowAnchor, visualOrder, extrasMountPoint, findCardGrid, findResultsContainer, interceptDiscoverPlay, observeResults, queryFromUrl, treatDiscoverCard, withItem, type DiscoverCard, type DiscoverContext, type DiscoverItem } from "../host/discover";
import { HOST_STORY_COLUMN_WIDTH } from "../host/feed";
import { pauseHostAudio } from "../host/takeover";
import { setWishlisted } from "../host/wishlist";
import { setFollowing } from "../host/follow";
import { albumOf } from "../player/PlayerView";
import { collection, invalidateCollection, patchCollection } from "../feed/collectionCache";
import { getRelease, onReleasesChanged } from "../feed/releaseCache";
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
import { queueNote } from "../wishlist/queueNote";
import { watchHeard } from "../feed/heardStore";
import { startEnrichment, type CardTracks } from "../wishlist/enrichment";
import { startCards, type CardView, type CartState } from "../wishlist/cards";
import { watchLikeOn } from "../recommend/likeOn";
import { createResultsIndex } from "./results";
import { paletteFromColor, type Palette } from "../wishlist/palette";
import { DISCOVER_ORIGIN, TASTE_ORIGIN } from "../recommend/metrics";
import { mountRow, type RowMount } from "../collection/controls";
import { TASTE, loadTaste, tasteOffered, tasteOrder } from "../taste/client";
import type { TasteWhy } from "../sync/lists";

export interface DiscoverHooks {
  alive?(): boolean;
  onDead?(): void;
  connect?(name: string): ClientPort;
  near?(li: HTMLElement): "near" | "far" | "gone";
  trusted?(e: Event): boolean;
  /** The page's url, re-read on every sync (the app navigates with pushState); tests hand in a stub. */
  location?(): URL | Location;
  /** 026: Your taste: whether this build offers the row (it has a server), and the ask over the worker's port; tests hand in a fake. */
  taste?: { offered: boolean; load: typeof loadTaste };
}
export interface DiscoverHandles { stop(): void; setBackground(on: boolean): void }

const holderId = () => `h${Math.random().toString(36).slice(2, 10)}`;
function debug(message: string): void { if (import.meta.env.DEV) console.debug(`[bandpass] discover: ${message}`); }

export function startDiscover(doc: Document, settings: Pick<Settings, "enabled" | "background">, ctx: DiscoverContext, getURL: (p: string) => string = (p) => p, hooks: DiscoverHooks = {}): DiscoverHandles {
  const noop: DiscoverHandles = { stop: () => undefined, setBackground: () => undefined };
  const container = findResultsContainer(doc);
  if (!container) return noop;
  const fanId = ctx.fanId;
  const holder = holderId();
  const cleanups: Array<() => void> = [];
  const where = hooks.location ?? (() => doc.defaultView?.location ?? window.location);
  let background = settings.background;
  let stopExecutor: (() => void) | null = null;
  let playerFetching = false;
  const executorOn = () => { if (!stopExecutor) stopExecutor = startExecutor({ holder, runner: runTask, enabled: () => background && !playerFetching }); };
  const executorOff = () => { stopExecutor?.(); stopExecutor = null; };

  // ---- layout ----
  const relayout = applyDiscoverLayout(doc, true);
  const onResize = () => relayout();
  try { doc.defaultView?.addEventListener("resize", onResize); } catch { /* fine */ }
  cleanups.push(() => { try { doc.defaultView?.removeEventListener("resize", onResize); } catch { /* fine */ } applyDiscoverLayout(doc, false); });

  // ---- the grid, joined to the results ----
  let grid = findCardGrid(doc);
  const index = createResultsIndex({ onChange: () => sync() });
  const items = new Map<string, DiscoverItem>();
  let cardList: DiscoverCard[] = [];
  /** 026: the cards in the order they are drawn, which is Bandcamp's unless Your taste is applied; the player's run follows it. */
  let drawnList: DiscoverCard[] = [];
  const cards = (): DiscoverCard[] => drawnList;
  const cardFor = (key: string | undefined): DiscoverCard | null => (key ? cards().find((c) => c.key === key) ?? null : null);

  // ---- player ----
  let view: PlayerView | null = null;
  let bar: BarHandle | null = null;
  const refreshAll = () => { cardsHandle?.refresh(); };
  // The bar's heart reads the results' own flag (fix 2026-09-10; it always read false). Discover's cards carry no wishlist
  // control of Bandcamp's (the button sits in the focused-result column the layout hides), so there is nothing else to follow.
  // A press on the bar's heart goes to Bandcamp as on the feed (2026-09-14 evening); the override holds until the page reloads.
  let wishlistPending = false;
  let wishlistOverride: { key: string; on: boolean } | null = null;
  const wishlisted = () => { const key = view?.current?.storyKey; if (!key) return false; if (wishlistOverride?.key === key) return wishlistOverride.on; return Boolean(items.get(key)?.wishlisted); };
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
  // The person's collection summary, for the drawer's hearts and the cart's owned check (2026-09-14 evening), as the wishlist page reads it.
  let collectionCache: { wishlisted: string[]; owned: string[] } | null = null;
  const refreshCollection = () => { void collection(fanId).then((c) => { collectionCache = c ? { wishlisted: c.wishlisted, owned: c.owned } : null; if (view) bar?.render(view); }).catch(() => undefined); };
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
  const client = new PlayerClient({
    fanId, holder, connect: (name) => (hooks.connect ? hooks.connect(name) : (browser.runtime.connect({ name }) as never)),
    cards, lookup: (key) => cardFor(key) ?? undefined,
    onBusy: (busy) => { playerFetching = busy; if (!busy) void updateState((s) => s).catch(() => undefined); },
    onView: (v) => { const had = view?.current?.storyKey; view = v; if (v.current) { if (!bar) bar = makeBar(); bar.render(v); if (!collectionCache) refreshCollection(); if (had !== v.current.storyKey) { loadAlbum(); } } else bar?.render(v); refreshAll(); },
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
    const item = items.get(c.storyKey);
    if (kind === "release") return !c.price || item?.owned ? null : { amount: c.price, currency: c.currency };
    // A single track's rows come from its loaded album, as on the feed (parity, 2026-09-14 evening).
    const a = albumOf(c, client.albumOf(c)).release;
    const t = a.tracks.find((x) => x.trackId === trackId);
    return !t || !t.price || item?.owned ? null : { amount: t.price, currency: a.currency ?? c.currency };
  };
  const linkFor = (kind: "track" | "release") => { const key = view?.current?.storyKey; return kind === "release" ? client.releaseUrl(key) ?? cardFor(key)?.itemUrl : cardFor(key)?.itemUrl ?? client.releaseUrl(key); };
  const makeBar = () => mountBar(doc, {
    getURL, ...(hooks.trusted ? { trusted: hooks.trusted } : {}),
    column: () => { const r = grid?.getBoundingClientRect(); return r && r.width > 0 ? { left: r.left + r.width / 2 - HOST_STORY_COLUMN_WIDTH / 2, width: HOST_STORY_COLUMN_WIDTH } : null; },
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
      void cartAdd(key, kind === "release" ? { itemType: (c.releaseType ?? "a") as "a" | "t", itemId: c.releaseType === "t" ? c.trackId : c.albumId, bandId: c.bandId, unitPrice: Math.max(price.amount, amount ?? price.amount), currency: price.currency } : { itemType: "t", itemId: trackId!, bandId: c.bandId, unitPrice: Math.max(price.amount, amount ?? price.amount), currency: price.currency }).then(() => { if (view && cart.inCart(key)) { view = { ...view, note: `Added to your cart · ${formatMoney(amount ?? price.amount, price.currency)}` }; bar?.render(view); } });
    },
    inCart: (kind, trackId) => { const c = view?.current; return Boolean(c && cart.inCart(kind === "release" ? releaseKey(c) : `t${trackId}`)); },
    cartPrice,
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
    featured: (key) => { const it = items.get(key); return it && it.featuredTrackId ? { trackId: it.featuredTrackId, title: it.featuredTitle, num: 0, duration: it.featuredDuration } : undefined; },
    askEnabled: () => background,
    onChange: () => refreshAll(),
  });

  // ---- play ----
  const playCard = (card: DiscoverCard, startTrackId: number) => {
    if (!card.bandId) return; // not joined to a result yet: the release call needs the band id
    bar?.restoreDrawer();
    pauseHostAudio(doc);
    const c = view?.current;
    if (c && playsCard(c, card.key)) {
      if (!startTrackId || startTrackId === c.trackId) { client.command({ command: view!.playing ? "pause" : "resume" }); return; }
      if (c.tracks.some((t) => t.trackId === startTrackId)) { client.command({ command: "playTrack", trackId: startTrackId }); return; }
    }
    void client.play(card, cards(), { expand: true, startTrackId, origin: `${DISCOVER_ORIGIN}${tasteApplied() ? TASTE_ORIGIN : ""}` });
  };

  // ---- views ----
  const cartStateFor = (card: DiscoverCard, item: DiscoverItem | undefined, st: CardTracks): CartState => {
    if (item?.owned) return "owned";
    if (item?.preorder) return "preorder";
    if (item?.purchasable === false || st.purchasable === false) return "unpurchasable";
    if (item?.price === 0 || st.price === 0) return "unpurchasable"; // a zero minimum: a download on Bandcamp, never a cart line (2026-10-08)
    if (cart.inCart(card.key)) return "incart";
    if (cart.pending(card.key)) return "pending";
    return "idle";
  };
  // The page's ground changes with the genre; the extras draw in the card's own text colour, read on every paint:
  // a filter change recolours the page in place (a transition on the cards' text), so a cached colour went stale (fix 2026-09-09).
  const paletteFor = (card: DiscoverCard): Palette | undefined => {
    try { const el = card.header.querySelector<HTMLElement>("div.title") ?? card.header; return paletteFromColor(doc.defaultView?.getComputedStyle(el).color ?? ""); } catch { return undefined; }
  };
  const viewFor = (card: DiscoverCard): CardView => {
    const st = enrichment.stateFor(card);
    const item = items.get(card.key);
    const state = cartStateFor(card, item, st);
    const buyable = state === "idle" || state === "pending" || state === "preorder";
    const trackStates: CardView["trackStates"] = {};
    for (const t of st.tracks) trackStates[String(t.id)] = !buyable || t.price === 0 ? "none" : cart.inCart(`t${t.id}`) ? "incart" : cart.pending(`t${t.id}`) ? "pending" : "idle";
    const cur = view?.current;
    const playing = cur && playsCard(cur, card.key);
    // The results give the minimum before the release call does; the release call wins once it lands (it also knows the tracks).
    const price = st.price ?? item?.price;
    const currency = st.currency ?? item?.currency;
    return {
      tracks: st.tracks, trackCount: st.trackCount ?? item?.trackCount, setPrice: st.setPrice, price, currency, loading: st.status === "loading", status: st.status,
      cartState: state, trackStates, cartError: cartErrors.get(card.key), note: loadingNote(card, st),
      playingTrackId: playing ? cur.trackId : undefined, cover: playing ? { playing: Boolean(view?.playing) } : null,
      supporters: null, artist: card.artist, artistUrl: card.itemUrl ? new URL(card.itemUrl).origin : null, label: st.label, albumTitle: card.title,
      palette: paletteFor(card),
      heard: heard.has(card.key),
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
    treat: (card, on) => treatDiscoverCard(card as DiscoverCard, on),
    mountPoint: (card) => extrasMountPoint(card as DiscoverCard),
    onPlayTrack: (card, trackId) => playCard(card as DiscoverCard, trackId),
    askPrice: () => askPrice,
    onBuyTrack: (card, trackId, amount) => {
      const st = enrichment.stateFor(card); const t = st.tracks.find((x) => x.id === trackId);
      if (!t || t.price === undefined) return;
      void cartAdd(`t${trackId}`, { itemType: "t", itemId: trackId, bandId: card.bandId, unitPrice: Math.max(t.price, amount ?? t.price), ...(st.currency ? { currency: st.currency } : {}) }, card.key);
    },
    onAddToCart: (card, amount) => {
      const v = viewFor(card as DiscoverCard);
      if (v.price === undefined) return;
      void cartAdd(card.key, { itemType: card.type, itemId: card.tralbumId, bandId: card.bandId, unitPrice: Math.max(v.price, amount ?? v.price), ...(v.currency ? { currency: v.currency } : {}) });
    },
    onCover: (card) => playCard(card as DiscoverCard, 0),
    onChip: () => undefined,
  });
  cleanups.push(interceptDiscoverPlay(container, (card) => { const joined = cardFor(card.key); if (joined) playCard(joined, 0); }, { ...(hooks.trusted ? { trusted: hooks.trusted } : {}), within: () => grid }));

  // ---- 026 C6: a row above the results (a build with a server, Recommendations on): Bandcamp's order and Your taste ----
  // The cards are not moved: Vue owns the list, so the order is drawn with CSS `order` on the cards (src/host/discover.ts
  // `visualOrder`) and taken back exactly on Bandcamp's order, switch-off and leaving (BP-1). Your taste is chosen at the press
  // and applied when its scores land; until then, and where none do, the cards and the mark stay as they were (AC-4).
  let tasteApplied: () => boolean = () => false;
  let orderSync: (replaced: boolean) => void = () => { drawnList = cardList; };
  const tasteDeps = hooks.taste ?? { offered: tasteOffered(), load: loadTaste };
  if (tasteDeps.offered) {
    type Order = "bandcamp" | "taste";
    let row: RowMount | null = null;
    let chosen: Order = "bandcamp"; let applied: Order = "bandcamp"; let reversed = false; let announce = "";
    let recommend = false;
    let scores: ReadonlyMap<string, number> = new Map(); let state: "idle" | "asking" | "sorted" | TasteWhy = "idle"; let ctl: AbortController | null = null; let askedKeys = "";
    let restore: (() => void) | null = null;
    const keyOf = (c: DiscoverCard) => c.key;
    const keysNow = () => cardList.map(keyOf).sort().join();
    const scored = () => cardList.reduce((n, c) => n + (scores.has(c.key) ? 1 : 0), 0);
    const BANDCAMP = { forward: "Bandcamp's order", reversed: "Bandcamp's order" };
    const TASTE_NAMES = { forward: TASTE.direction(false), reversed: TASTE.direction(true) };
    /** The row's place is resolved again on every pass: if Bandcamp's app ever drops our node, it goes back above the grid's block. */
    const ensureRow = (): RowMount | null => {
      const anchor = discoverRowAnchor(doc);
      if (!anchor) { debug("no place for the row: the results container or the grid's block is not there"); return row; }
      if (row && row.shadow()?.host.isConnected) return row;
      try { row?.unmount(); } catch { /* gone */ }
      row = mountRow(doc, anchor.parent, anchor.before);
      // The container is a CSS grid: the row takes a whole row of it, whatever its columns are.
      try { (row.shadow()!.host as HTMLElement).style.setProperty("grid-column", "1 / -1"); } catch { /* fine */ }
      return row;
    };
    const render = () => {
      const r = ensureRow(); if (!r) return;
      r.place({ shown: recommend });
      // Said only once Your taste is the chosen order: a row nobody asked about stays quiet.
      const line = chosen !== "taste" ? null : state === "asking" ? { text: TASTE.asking } : state === "sorted" ? (scored() ? null : { text: TASTE.noneScored })
        : state === "away" || state === "too-many" ? { text: TASTE.failed(state), action: { label: TASTE.retry, onPress: (e: Event) => { if (!hooks.trusted || hooks.trusted(e)) void ask(); } } }
        : state === "idle" ? null : { text: TASTE.failed(state) };
      r.render({
        orders: [{ id: "bandcamp", label: "Bandcamp's order", names: BANDCAMP }, { id: "taste", label: TASTE.label, names: TASTE_NAMES }],
        order: applied, reversed: applied === "taste" && reversed, announce,
        ...(applied === "taste" && state === "sorted" && scored() ? { status: TASTE.sorted(scored(), cardList.length) } : {}),
        ...(line ? { lines: [line] } : {}),
        onOrder: (id, e) => {
          if ((hooks.trusted && !hooks.trusted(e)) || !recommend) return;
          if (id === "taste") {
            // Pressed while it is what the grid is drawn in: the other way round, with no ask. Pressed before it ever applied: asked (again).
            if (applied === "taste") { reversed = !reversed; announce = TASTE.direction(reversed); apply(); return; }
            chosen = "taste"; reversed = false; void ask(); return;
          }
          ctl?.abort(); ctl = null; if (state !== "sorted") state = "idle";
          chosen = applied = "bandcamp"; reversed = false; announce = "Bandcamp's order";
          apply();
        },
      });
    };
    const apply = () => {
      try {
        restore?.(); restore = null;
        drawnList = applied === "taste" ? tasteOrder(cardList, keyOf, scores, reversed) : cardList;
        if (applied === "taste" && grid) {
          restore = visualOrder(grid, drawnList.map((c) => c.li));
          // The results no longer lay out as a grid: nothing could move, so the row says nothing of a sort and stays on Bandcamp's order.
          if (!restore) { ctl?.abort(); ctl = null; state = "idle"; chosen = applied = "bandcamp"; reversed = false; drawnList = cardList; announce = "Bandcamp's order"; }
        }
      } catch { drawnList = cardList; /* Bandcamp's order stands */ }
      render();
    };
    /** One ask for the joined cards' keys; what the worker already holds comes back at once. */
    const ask = async () => {
      if (!recommend) return;
      ctl?.abort(); const mine = new AbortController(); ctl = mine; state = "asking"; announce = TASTE.asking; askedKeys = keysNow(); render();
      // No card is joined to the results yet (the page's own results call is still out): nothing to ask, and nothing scored is not "none scored".
      // The row keeps saying it is sorting, and the sync that joins the cards asks (live pass 2026-12-03: an empty ask came back done, and the row
      // said "Nothing here has a score yet." where every surface says the server has built nothing yet).
      if (!cardList.length) { ctl = null; return; }
      const live = () => ctl === mine && !mine.signal.aborted;
      const end = await tasteDeps.load(cardList.map(keyOf), (s) => {
        if (!live()) return;
        scores = new Map(s);
        if (scores.size && chosen === "taste") { applied = "taste"; apply(); }
      }, { signal: mine.signal }).catch((): "away" => "away");
      if (!live()) return;
      ctl = null;
      if (end === "cancelled") { state = "idle"; return; }
      if (end === "done") { state = "sorted"; announce = scored() ? TASTE.sorted(scored(), cardList.length) : TASTE.noneScored; }
      else { state = end; announce = TASTE.failed(end); }
      apply();
    };
    const reset = () => { ctl?.abort(); ctl = null; state = "idle"; chosen = applied = "bandcamp"; reversed = false; scores = new Map(); askedKeys = ""; restore = null; };
    tasteApplied = () => applied === "taste";
    orderSync = (replaced) => {
      // A filter change replaced the grid node: the old sort went with it, and the row is back on Bandcamp's order.
      if (replaced) { reset(); announce = ""; }
      apply();
      // A batch from "View more results": asked for (the cards held are answered from the worker's memory) and ordered in.
      if (chosen === "taste" && (applied === "taste" || state === "asking") && keysNow() !== askedKeys) void ask();
    };
    cleanups.push(onSettingsChanged((s) => { const on = s.enabled && s.recommend; if (on === recommend) return; recommend = on; if (!on) { restore?.(); reset(); } apply(); }));
    void getSettings().then((s) => { recommend = s.enabled && s.recommend; render(); }).catch(() => undefined);
    cleanups.push(() => { ctl?.abort(); restore?.(); restore = null; try { row?.unmount(); } catch { /* gone */ } row = null; });
  }

  let observed = new Map<string, DiscoverCard>();
  let syncing = false;
  let lastGrid: HTMLElement | null = null;
  const sync = () => {
    if (syncing) return; syncing = true;
    try {
      grid = findCardGrid(doc);
      const raw = grid ? discoverCards(grid) : [];
      const query = queryFromUrl(where(), ctx.tables);
      void index.syncTo(query, raw.length).catch(() => undefined);
      // Only cards the results know are Bandpass's: the release call needs the band id, the cart row the price.
      cardList = [];
      items.clear();
      for (const c of raw) { const it = index.get(c.tralbumId); if (it && it.type === c.type) { items.set(c.key, it); cardList.push(withItem(c, it)); } }
      const replaced = lastGrid !== null && grid !== lastGrid; lastGrid = grid;
      orderSync(replaced);
      cardsHandle.scan();
      const present = new Map(cardList.map((c) => [c.key, c] as const));
      for (const [key, c] of observed) if (!present.has(key)) enrichment.unobserve(c);
      for (const c of cardList) enrichment.observe(c);
      observed = present;
      relayout();
    } finally { syncing = false; }
  };
  cleanups.push(observeResults(container, sync));
  // The page's colours settle at the end of Bandcamp's transition; one repaint then, debounced across the cards.
  let recolour: ReturnType<typeof setTimeout> | null = null;
  const onTransition = (e: Event) => {
    const prop = (e as TransitionEvent).propertyName;
    if (prop && !/color/.test(prop)) return;
    if (recolour) clearTimeout(recolour);
    recolour = setTimeout(() => { recolour = null; refreshAll(); }, 100);
  };
  doc.addEventListener("transitionend", onTransition, true);
  cleanups.push(() => { doc.removeEventListener("transitionend", onTransition, true); if (recolour) clearTimeout(recolour); });
  client.start();
  sync();
  if (background) executorOn();
  debug(`mounted with ${cards().length} joined cards`);

  return {
    setBackground: (on) => { background = on; if (on) { executorOn(); enrichment.rearm(); } else executorOff(); },
    stop: () => {
      client.command({ command: "stop" });
      executorOff();
      index.stop();
      for (const c of cleanups.splice(0)) { try { c(); } catch { /* best effort */ } }
      try { enrichment.stop(); } catch { /* fine */ }
      try { cardsHandle.stop(); } catch { /* fine */ }
      try { bar?.unmount(); } catch { /* fine */ }
      bar = null;
      client.stop();
    },
  };
}
