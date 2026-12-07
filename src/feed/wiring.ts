// Glue inside the content script: the scheduler executor, the art marks, the
// rail, the receipt above the story list, and the seen observer, all behind the two switches.
import { FEED_ORIGIN, TASTE_ORIGIN } from "../recommend/metrics";
import { loadScenes, loadTaste, tasteOffered } from "../taste/client";
import { browser } from "wxt/browser";
import type { PageData } from "../host/pagedata";
import { findStoryList, findNewReleases, newReleases, isShown, containStories } from "../host/feed";
import { observePlayback } from "../host/player";
import { startExecutor } from "../scheduler/executor";
import { clearQueue, enqueue, raise, taskKey, type Task } from "../scheduler/queue";
import { updateState } from "../scheduler/store";
import { startArtMarks } from "../marks/artMarks";
import { fanIdOf, rememberFans } from "./fanDirectory";
import { mountRail, type RailHandle } from "../rail/mount";
import { RailView } from "../rail/RailView";
import { showCurtain } from "../rail/curtain";
import { PlayerClient } from "../player/client";
import { mountBar, type BarHandle } from "../player/bar";
import { albumOf } from "../player/PlayerView";
import { startQueueControls, queuedKeysOf } from "../player/queueControl";
import { interceptPlay, interceptSidebarPlay, pauseHostAudio } from "../host/takeover";
import { setWishlisted, reflectWishlisted, isWishlisted, observeWishlisted, isPurchased } from "../host/wishlist";
import { setFollowing } from "../host/follow";
import { formatMoney } from "../host/cart";
import { CartFlow } from "../player/cartFlow";
import { onStateChanged, readState } from "../scheduler/store";
import { jobRow, trackJob, type Job } from "../scheduler/job";
import { mountReceipt, type ReceiptHandle } from "./receiptMount";
import { startShortcuts } from "../player/shortcuts";
import type { SchedulerState } from "../scheduler/queue";
import { stories } from "../host/feed";
import type { PlayerView, Current } from "../messages";
import { PORT_FEED } from "../messages";
import { RailController } from "../rail/controller";
import { collection, invalidateCollection, patchCollection } from "./collectionCache";
import { getCollectorsMany, onCollectorsChanged } from "./collectorsStore";
import { createFeedInfo } from "./info";
import { getRelease, onReleasesChanged } from "./releaseCache";
import { startStoryTracks } from "./storyTracks";
import { onThumbsChanged, thumbsOf } from "./supportersPreview";
import { startRecommend, type RecommendHandle } from "../recommend/wiring";
import { readSeen, onSeenChanged } from "./seenStore";
import { GraphClient } from "../recommend/client";
import { seedReadDeps } from "../recommend/seedDeps";
import { watchLikeOn } from "../recommend/likeOn";
import { lookupSeed } from "../host/search";
import { cachedBuyers, likeLease, readForSeed } from "../recommend/likeRead";
import { connectedAs, watchConnected } from "../sync/client";
import { setWishlisted as setWishlistedItem } from "../host/wishlist";
import { markSeen } from "./seenStore";
import { markHeard, watchHeard } from "./heardStore";
import { runTask } from "./tasks";
import { getSettings, onSettingsChanged, type Settings } from "../storage/settings";

const holderId = () => `h${Math.random().toString(36).slice(2, 10)}`;

export interface FeedDataHandles { stop(): void; setBackground(on: boolean): void; railMounted(): boolean }

export interface FeedDataHooks {
  /** True while the extension context behind this script is alive; the player client stops reconnecting when it is not. */
  alive?(): boolean;
  /** The context is gone (the extension reloaded or updated under an open tab): the caller tears everything down. */
  onDead?(): void;
  /** Which events count as the person's on the bar; default `isTrusted`. For tests. */
  trusted?(e: Event): boolean;
  /** 026: Your taste: whether this build offers the order (it has a server), and the ask over the worker's port; tests hand in a fake. */
  taste?: { offered: boolean; load: typeof loadTaste };
  /** 033: the scene ask, for tests; absent, the worker's. */
  scenes?: import("../scenes/filter").SceneLoad;
}

export function startFeedData(doc: Document, settings: Pick<Settings, "enabled" | "background">, pageData: PageData, getURL: (p: string) => string = (p) => p, hooks: FeedDataHooks = {}): FeedDataHandles {
  let background = settings.background;
  let stopExecutor: (() => void) | null = null;
  const holder = holderId();
  const fanId = pageData.fanId;
  const info = createFeedInfo(pageData);
  rememberFans((pageData.thumbFans ?? []).map((f) => ({ id: f.fanId, slug: f.slug })));
  const cleanups: Array<() => void> = [];

  // The queue pauses for the whole of a Rebuild: the walk holds the lease, but Bandcamp's own
  // loader in the load phase does not, and two Bandpass streams at once is what we avoid.
  let rebuilding = false;
  const executorOn = () => {
    if (!stopExecutor) stopExecutor = startExecutor({ holder, runner: runTask, enabled: () => background && !rebuilding && !playerFetching });
  };
  const executorOff = () => { stopExecutor?.(); stopExecutor = null; };

  const onDataChange = (cb: () => void) => {
    type Listener = Parameters<typeof browser.storage.onChanged.addListener>[0];
    const writtenAt = (v: unknown) => (v && typeof v === "object" ? (v as { writtenAt?: number }).writtenAt : undefined);
    const listener: Listener = (changes, area) => {
      if (area !== "local") return;
      if (Object.entries(changes).some(([k, c]) => k.startsWith("release:") && writtenAt(c.newValue) !== writtenAt(c.oldValue))) cb();
    };
    browser.storage.onChanged.addListener(listener);
    const offCollectors = onCollectorsChanged(cb);
    return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* gone */ } offCollectors(); };
  };

  // Followed fans come from the collection summary, one request per six hours per fan; until it
  // has answered the badge shows supporters only rather than a false zero.
  // ---- 004: the player on the feed ----
  const list0 = findStoryList(doc);
  let view: PlayerView | null = null;
  const viewListeners = new Set<() => void>();
  const notify = () => { for (const cb of viewListeners) { try { cb(); } catch { /* ours */ } } };
  const cards = () => (list0 ? stories(list0) : []);
  const sidebar = findNewReleases(doc);
  const tiles = () => (sidebar ? newReleases(sidebar) : []);
  const cardFor = (key: string | undefined) => (key ? cards().find((c) => c.key === key) ?? tiles().find((c) => c.key === key) ?? null : null);
  /** A Preview press opens the album drawer once its release is in the bar. */
  let drawerFor: string | null = null;
  let bar: BarHandle | null = null;
  let recommend: RecommendHandle | null = null;
  /** 026: a play from the feed in taste order carries the feed's origin with the spec's number. */
  let tasteApplied: () => boolean = () => false;
  const feedOrigin = () => `${FEED_ORIGIN}${tasteApplied() ? TASTE_ORIGIN : ""}`;
  let wishlistPending = false;
  let wishlistOverride: { key: string; on: boolean } | null = null;
  const currentKey = () => view?.current?.storyKey;
  /** A wishlist change made elsewhere on the page (a recommendation card) for the playing release: the bar's heart follows (2026-09-10 night). */
  const noteWishlisted = (key: string, on: boolean) => { if (currentKey() === key) wishlistOverride = { key, on }; void invalidateCollection(fanId).catch(() => undefined); collectionCache = null; refreshCollection(); };
  const wishlisted = () => {
    const key = currentKey(); if (!key) return false;
    if (wishlistOverride?.key === key) return wishlistOverride.on;
    return collectionCache?.wishlisted.includes(key) ?? false;
  };
  // The bar's heart follows Bandcamp's own control on the playing card (fix 2026-09-10): a press there changes the card's class, not our cache.
  let unwatchCard: () => void = () => undefined;
  const watchCard = (key: string | undefined) => {
    unwatchCard(); unwatchCard = () => undefined;
    const collect = key ? cardFor(key)?.collect : null;
    if (!collect || !key) return;
    if (isWishlisted(collect) !== wishlisted()) wishlistOverride = { key, on: isWishlisted(collect) };
    unwatchCard = observeWishlisted(collect, (on) => { wishlistOverride = { key, on }; void invalidateCollection(fanId).catch(() => undefined); collectionCache = null; if (view) bar?.render(view); });
  };
  cleanups.push(() => unwatchCard());
  // A single track's album is fetched the moment it starts (fix 2026-09-10): the pill has its count and an open drawer fills, no press needed.
  const loadAlbumNow = (c: Current | null | undefined) => {
    if (!c || albumOf(c, client.albumOf(c)).known) return;
    void client.loadAlbum(c).then((a) => { if (a && view) bar?.render(view); });
  };
  // Followed artists: the page's own list at load, then whatever the person toggled here.
  let followPending = false;
  const followOverrides = new Map<number, boolean>();
  const following = (): boolean | null => {
    const bandId = view?.current?.bandId; if (!bandId) return null;
    return followOverrides.get(bandId) ?? pageData.followingBands[String(bandId)] ?? cardFor(view?.current?.storyKey)?.following ?? false;
  };
  let collectionCache: { wishlisted: string[]; owned: string[] } | null = null;
  const refreshCollection = () => { void collection(fanId).then((c) => { collectionCache = c ? { wishlisted: c.wishlisted, owned: c.owned } : null; bar?.render(view!); }).catch(() => undefined); };
  // The cart (2026-09-08, review 2026-09-08): the shared flow (src/player/cartFlow.ts)
  // throttles posts, guards per key in this tab and across tabs, and remembers what was
  // added for the session.
  const cart = new CartFlow({ fanId, doc });
  cleanups.push(cart.onChange(() => bar?.render(view!)));
  void cart.load();
  const releaseKey = (c: NonNullable<PlayerView["current"]>) => (c.releaseType === "t" ? `t${c.trackId}` : `a${c.albumId}`);
  /** The release the bar's Album pill stands for: the current one, or a single track's album once loaded (2026-09-09). */
  const albumRelease = (c: NonNullable<PlayerView["current"]>) => albumOf(c, client.albumOf(c)).release;
  const cartPrice = (kind: "track" | "release", trackId?: number): { amount: number; currency: string } | null => {
    const c = view?.current; if (!c || c.purchasable === false || !c.currency) return null;
    // A zero minimum has no cart line (2026-10-08): Bandcamp hands it out as a download and refused a $0 line at checkout.
    if (kind === "release") { if (!c.price || collectionCache?.owned.includes(releaseKey(c))) return null; return { amount: c.price, currency: c.currency }; }
    const a = albumRelease(c);
    const t = a.tracks.find((x) => x.trackId === trackId);
    if (!t || !t.price || collectionCache?.owned.includes(`t${t.trackId}`)) return null;
    return { amount: t.price, currency: a.currency ?? c.currency };
  };
  const inCart = (kind: "track" | "release", trackId?: number) => { const c = view?.current; return Boolean(c && cart.inCart(kind === "release" ? releaseKey(c) : `t${trackId}`)); };
  // "Buy at the minimum" (2026-09-14): off, the bar's cart press opens the picker and the amount arrives here.
  let askPrice = false;
  void getSettings().then((s) => { askPrice = !s.buyAtMinimum; }).catch(() => undefined);
  cleanups.push(onSettingsChanged((s) => { askPrice = !s.buyAtMinimum; }));
  const toggleCart = async (kind: "track" | "release", trackId?: number, amount?: number) => {
    const c = view?.current; if (!c) return;
    const key = kind === "release" ? releaseKey(c) : `t${trackId}`;
    if (cart.pending(key)) return;
    if (cart.inCart(key)) { if (view) { view = { ...view, note: "Already in your cart" }; bar?.render(view); } return; }
    const price = cartPrice(kind, trackId); if (!price) return;
    const item = kind === "release" ? { itemType: (c.releaseType ?? "a") as "a" | "t", itemId: c.releaseType === "t" ? c.trackId : c.albumId, bandId: c.bandId, unitPrice: Math.max(price.amount, amount ?? price.amount), currency: price.currency } : { itemType: "t" as const, itemId: trackId!, bandId: c.bandId, unitPrice: Math.max(price.amount, amount ?? price.amount), currency: price.currency };
    bar?.setCartPending(kind === "release" ? "release" : trackId!);
    const r = await cart.add({ key, ...item });
    bar?.setCartPending(null);
    if (import.meta.env.DEV) console.debug(`[bandpass] cart add ${item.itemType}: ${r.ok ? "ok" : `failed (${r.reason})`}`);
    if (view) {
      view = { ...view, note: r.ok ? `Added to your cart · ${formatMoney(amount ?? price.amount, price.currency)}` : r.reason === "inCart" ? "Already in your cart" : r.reason === "rate-limited" ? "Bandcamp asked us to wait a moment" : "Could not add to the cart" };
      bar?.render(view);
    }
  };
  let playerFetching = false;
  const client = new PlayerClient({
    fanId, holder, connect: (name) => browser.runtime.connect({ name }) as never,
    cards,
    lookup: (key) => cardFor(key) ?? undefined,
    alive: hooks.alive, onDead: hooks.onDead,
    onBusy: (busy) => { playerFetching = busy; if (!busy) void updateState((s) => s).catch(() => undefined); },
    onView: (v) => {
      const had = view?.current?.storyKey; view = v;
      if (v.current) { if (!bar) bar = makeBar(); bar.render(v); if (!collectionCache) refreshCollection(); } else bar?.render(v);
      if (had !== v.current?.storyKey) { wishlistOverride = null; watchCard(v.current?.storyKey); loadAlbumNow(v.current); }
      if (drawerFor && v.current?.storyKey === drawerFor) { drawerFor = null; if (v.current.tracks.length > 1) bar?.setDrawer("album"); }
      notify();
    },
    onPosition: (p) => { if (view) { view = { ...view, ...p }; bar?.render(view); } },
    onNote: (note) => { if (view) { view = { ...view, note }; bar?.render(view); } },
  });
  const makeBar = () => mountBar(doc, {
    getURL, ...(hooks.trusted ? { trusted: hooks.trusted } : {}),
    onCommand: (c) => client.command(c),
    onWishlist: (kind) => { void toggleWishlist(kind); },
    onFollow: () => { void toggleFollow(); },
    onCart: (kind, trackId, amount) => { void toggleCart(kind, trackId, amount); },
    askPrice: () => askPrice && !view?.current?.setPrice,
    inCart, cartPrice,
    owned: (key) => Boolean(collectionCache?.owned.includes(key)),
    // The track link is the card's own; the release link comes with the release call and lives in the client's memory.
    onOpen: (kind) => { const url = kind === "release" ? client.releaseUrl(currentKey()) ?? cardFor(currentKey())?.itemUrl : cardFor(currentKey())?.itemUrl ?? client.releaseUrl(currentKey()); if (url) { try { window.open(url, "_blank", "noopener"); } catch { /* blocked */ } } },
    trackWishlisted: (id) => trackWishOverrides.get(id) ?? collectionCache?.wishlisted.includes(`t${id}`) ?? false,
    onWishlistTrack: (id) => { void toggleTrackWishlist(id); },
    // A single track's album (2026-09-09): loaded once when its drawer opens, a press in it plays in the album.
    album: (c) => client.albumOf(c),
    onAlbumOpen: () => { const c = view?.current; if (!c || albumOf(c, client.albumOf(c)).known) return; void client.loadAlbum(c).then((a) => { if (a && view) bar?.render(view); }); },
    onPlayIn: (trackId) => { const c = view?.current; if (c) void client.playIn(c, trackId); },
    wishlisted,
    following,
    hasLink: (kind) => Boolean(kind === "release" ? client.releaseUrl(currentKey()) ?? cardFor(currentKey())?.itemUrl : cardFor(currentKey())?.itemUrl ?? client.releaseUrl(currentKey())),
  });
  // A track's own wishlist state from the drawer's rows (2026-09-14): the collection cache knows `t<id>` keys, a press overrides until it refreshes.
  const trackWishOverrides = new Map<number, boolean>();
  const toggleTrackWishlist = async (trackId: number) => {
    const c = view?.current; if (!c) return;
    const on = !(trackWishOverrides.get(trackId) ?? collectionCache?.wishlisted.includes(`t${trackId}`) ?? false);
    const r = await setWishlisted({ fanId, itemId: trackId, itemType: "t", bandId: c.bandId }, on, doc).catch(() => ({ ok: false as const }));
    if (r.ok) { trackWishOverrides.set(trackId, on); await patchCollection(fanId, `t${trackId}`, on).catch(() => undefined); collectionCache = null; refreshCollection(); }
    else if (view) { view = { ...view, note: "Could not change the wishlist" }; }
    if (view) bar?.render(view);
  };
  const toggleWishlist = async (kind: "track" | "release") => {
    const c = view?.current; const card = cardFor(currentKey());
    if (!c || wishlistPending) return;
    if (isPurchased(card?.collect ?? null)) { if (view) { view = { ...view, note: "You own this one" }; bar?.render(view); } return; }
    const on = !wishlisted();
    const item = kind === "release" && c.albumId ? { fanId, itemId: c.albumId, itemType: "a" as const, bandId: c.bandId } : { fanId, itemId: card?.tralbumId ?? c.trackId, itemType: (card?.type ?? "t") as "a" | "t", bandId: c.bandId };
    wishlistPending = true; bar?.setWishlistPending(true);
    const r = await setWishlisted(item, on, doc).catch(() => ({ ok: false as const }));
    wishlistPending = false;
    if (import.meta.env.DEV) console.debug(`[bandpass] wishlist ${on ? "add" : "remove"} ${item.itemType}: ${r.ok ? "ok" : `failed (${"failure" in r ? r.failure.kind : "thrown"})`}`);
    if (r.ok) { wishlistOverride = { key: c.storyKey, on }; reflectWishlisted(card?.collect ?? null, on); await invalidateCollection(fanId).catch(() => undefined); collectionCache = null; refreshCollection(); recommend?.noteWishlisted(c.storyKey, on); }
    else if (view) { view = { ...view, note: "Could not change the wishlist" }; }
    bar?.setWishlistPending(false);
    if (view) bar?.render(view);
  };
  const toggleFollow = async () => {
    const c = view?.current;
    if (!c?.bandId || followPending) return;
    const on = !following();
    followPending = true; bar?.setFollowPending(true);
    const r = await setFollowing({ fanId, bandId: c.bandId }, on, doc).catch(() => ({ ok: false as const }));
    followPending = false;
    if (import.meta.env.DEV) console.debug(`[bandpass] ${on ? "follow" : "unfollow"} artist: ${r.ok ? `ok (following=${String(r.value)})` : `failed (${"failure" in r ? r.failure.kind : "thrown"})`}`);
    if (r.ok) followOverrides.set(c.bandId, r.value);
    else if (view) view = { ...view, note: on ? "Could not follow this artist" : "Could not unfollow this artist" };
    bar?.setFollowPending(false);
    if (view) bar?.render(view);
  };
  client.start();
  cleanups.push(() => { client.stop(); bar?.unmount(); bar = null; });
  cleanups.push(startShortcuts(doc, { view: () => view, command: (c) => client.command(c), album: (c) => client.albumOf(c), playIn: (id) => { const c = view?.current; if (c) void client.playIn(c, id); } }));
  if (list0) {
    cleanups.push(interceptPlay(list0, (card) => { bar?.restoreDrawer(); pauseHostAudio(doc); void client.play(card, undefined, { expand: true, featured: true, origin: feedOrigin() }); }));
  }
  if (sidebar) {
    // A tile's run is the tiles Bandcamp shows, in their order; a hidden one is only in it when it was pressed.
    cleanups.push(interceptSidebarPlay(sidebar, (tile, how) => {
      bar?.restoreDrawer();
      pauseHostAudio(doc);
      drawerFor = how === "preview" ? tile.key : null;
      void client.play(tile, tiles().filter((t) => t.li === tile.li || isShown(t.li)), { expand: true, featured: true, origin: FEED_ORIGIN });
    }));
  }
  if (list0) {
    cleanups.push(startQueueControls(doc, {
      onQueue: async (card) => (await client.queue(card, feedOrigin())) !== null,
      queuedKeys: () => queuedKeysOf(view?.queue ?? []),
      onQueueChange: (cb) => { viewListeners.add(cb); return () => viewListeners.delete(cb); },
    }));
  }
  const playingNow = () => (view?.current ? { current: view.current, playing: view.playing } : null);

  let followed: Set<number> | null = null;
  let followedPending: Promise<Set<number> | null> | null = null;
  const followedFans = () => {
    if (followed) return Promise.resolve(followed);
    if (!followedPending) followedPending = collection(fanId).then((c) => { if (c) followed = new Set(c.following); return followed; }).catch(() => null).finally(() => { followedPending = null; });
    return followedPending;
  };
  // 009 slice 0: the Fans like you reason per story, read from the rail controller once it exists; the controller's render tells the marks to re-scan.
  let reasonOf: (key: string) => string | undefined = () => undefined;
  const reasonListeners = new Set<() => void>();
  // 011: the play-only heard record, followed live; the marks re-scan when it changes.
  const heardListeners = new Set<() => void>();
  const heard = watchHeard(fanId, () => { for (const cb of heardListeners) cb(); });
  cleanups.push(() => heard.stop());
  // 2026-11-17: the person marks a story heard by hand, to correct the record: the chip lights and "Unheard only" hides it, as a play would.
  const markHeardByHand = (key: string) => { const at = Math.floor(Date.now() / 1000); void markSeen(fanId, key, at).catch(() => undefined); void markHeard(fanId, [key], at).catch(() => undefined); };
  // Off-screen cards are skipped by the browser, not by us (2026-10-06); the rule goes with the feature.
  containStories(doc, true); cleanups.push(() => containStories(doc, false));
  cleanups.push(startArtMarks(doc, {
    reason: (key) => reasonOf(key),
    onReasonsChange: (cb) => { reasonListeners.add(cb); return () => { reasonListeners.delete(cb); }; },
    enqueue: async (task) => { await updateState((s) => (s.queue.some((t) => taskKey(t) === taskKey(task)) ? raise(s, taskKey(task), task.priority) : enqueue(s, task))); },
    getRelease: (key) => getRelease(key),
    getCollectors: (keys) => getCollectorsMany(keys),
    followedFans,
    fanIdOf,
    owned: () => collection(fanId).then((c) => (c ? new Set(c.owned) : null)).catch(() => null),
    info,
    onDataChange,
    playing: playingNow,
    onPlayingChange: (cb) => { viewListeners.add(cb); return () => viewListeners.delete(cb); },
    tiles,
    heard: (key) => heard.has(key),
    onHeardChange: (cb) => { heardListeners.add(cb); return () => { heardListeners.delete(cb); }; },
    markHeard: (card) => markHeardByHand(card.key),
  }));
  // Every story lists its album's tracks (2026-11-10); a row plays the card from that track, as the run's own start.
  // 027 AC-4: a story's More like this only while Like this exists; the lists are drawn again when that changes.
  const likeListeners = new Set<() => void>();
  const like = watchLikeOn(fanId, () => { for (const cb of likeListeners) cb(); });
  cleanups.push(() => like.stop());
  cleanups.push(startStoryTracks(doc, {
    like,
    getRelease: (key) => getRelease(key), info, onDataChange: (cb) => { const off = onDataChange(cb); likeListeners.add(cb); return () => { off(); likeListeners.delete(cb); }; }, playing: playingNow,
    onPlayingChange: (cb) => { viewListeners.add(cb); return () => viewListeners.delete(cb); },
    onPlay: (card, trackId) => { bar?.restoreDrawer(); pauseHostAudio(doc); void client.play(card, undefined, { expand: true, featured: true, startTrackId: trackId, origin: feedOrigin() }); },
  }));

  // The rail, the receipt above the story list, and the seen observer.
  const list = findStoryList(doc);
  let rail: RailHandle | null = null;
  let receipt: ReceiptHandle | null = null;
  if (list) {
    // 026: Your taste is offered where the build has a server and Recommendations is on; the switch is read before the rail starts,
    // so a stored choice is not mistaken for one that is not offered.
    const tasteDeps = hooks.taste ?? { offered: tasteOffered(), load: loadTaste };
    let recommendOn = false;
    const controller = new RailController({
      doc, list, fanId, holder, newestStoryDate: pageData.newestStoryDate, info,
      playing: playingNow,
      render: () => { rail?.refresh(); receipt?.refresh(); for (const cb of reasonListeners) { try { cb(); } catch { /* a mark's own error stays its own */ } } },
      onBusy: (busy) => { rebuilding = busy; if (!busy) void updateState((s) => s).catch(() => undefined); /* wakes the executor */ },
      // After a Rebuild the page has scrolled to the bottom loading cards; go all the way back up.
      scrollToReceipt: () => { try { window.scrollTo(0, 0); } catch { /* fine */ } },
      curtain: (text, onCancel) => showCurtain(doc, text, onCancel),
      collection,
      enqueue: async (task) => { await updateState((s) => (s.queue.some((t) => taskKey(t) === taskKey(task)) ? raise(s, taskKey(task), task.priority) : enqueue(s, task))); },
      taste: { offered: () => tasteDeps.offered && recommendOn, load: tasteDeps.load },
      // 033: Your scenes, under the same gate: a build with a server and Recommendations on.
      scenes: { offered: () => tasteDeps.offered && recommendOn, load: hooks.scenes ?? loadScenes },
    });
    tasteApplied = () => controller.tasteApplied();
    cleanups.push(onSettingsChanged((s) => { const on = s.enabled && s.recommend; if (on === recommendOn) return; recommendOn = on; controller.tasteOfferChanged(); }));
    // The background queue's size and progress, as one job in the rail (2026-09-08).
    let job: Job | null = null;
    let schedulerState: SchedulerState | null = null;
    const onScheduler = (st: SchedulerState) => { schedulerState = st; job = trackJob(job, st); rail?.refresh(); };
    cleanups.push(onStateChanged(onScheduler));
    void readState().then(onScheduler).catch(() => undefined);
    // The X on the row: every waiting task goes; a task in flight finishes; cards without cached data stay bare until they are asked again.
    const clear = () => { void updateState(clearQueue).catch(() => undefined); };
    const backgroundRow = () => { const row = schedulerState && job ? jobRow(schedulerState, job, { background, now: Date.now(), visible: doc.visibilityState === "visible" }) : null; return row ? { ...row, onClear: clear } : null; };
    const onVisible = () => rail?.refresh();
    doc.addEventListener("visibilitychange", onVisible);
    cleanups.push(() => doc.removeEventListener("visibilitychange", onVisible));
    // The playing card changed: the card that was kept visible while it played may now hide under "unheard only".
    let lastPlayingKey: string | undefined;
    const onPlayingForRail = () => { const key = view?.current?.storyKey; if (key !== lastPlayingKey) { lastPlayingKey = key; controller.playingChanged(); } };
    viewListeners.add(onPlayingForRail);
    cleanups.push(() => { viewListeners.delete(onPlayingForRail); });
    // 009 (2026-09-10 rework): the feed's two sources. The rail's tabs, and in the recommendations tab its controls, filters
    // and footer action, come from the recommend wiring; the receipt belongs to the feed tab only. The block's announcements
    // ride the rail's live region for a moment.
    // (declared at the top of startFeedData: the bar's wishlist toggle reaches it too)
    let recAnnounce: { text: string; at: number } | null = null;
    const likeHolder = holderId();
    const graphClient = new GraphClient(() => browser.runtime.connect({ name: PORT_FEED }) as never);
    const railProps = (width: number) => {
      const slice = recommend?.rail();
      const base = controller.railProps();
      const announce = recAnnounce && Date.now() - recAnnounce.at < 5_000 ? recAnnounce.text : base.announce;
      const rail = slice?.recsActive
        ? { width, background: backgroundRow(), tabs: slice.tabs, recs: slice.recs, like: slice.like, accent: slice.accent, applyLabel: slice.applyLabel, applyDisabled: slice.applyDisabled, ...(slice.undo ? { undo: slice.undo } : {}), onApply: slice.onApply, onCancel: slice.onCancel, onReset: slice.onReset, filters: slice.filters, onFilter: slice.onFilter, newOnly: slice.newOnly, newCount: slice.newCount, onNewOnly: slice.onNewOnly, shown: slice.shown, total: slice.total, dirty: slice.dirty,
            // 026 C1, 027 AC-14: the Like this tab's own Order group; For you's slice carries none.
            ...(slice.orders ? { orders: slice.orders, order: slice.order, orderReversed: slice.orderReversed, onOrder: slice.onOrder, orderGroup: slice.orderGroup } : {}),
            // 033: For you's and Like this's Your scenes.
            ...(slice.scenes ? { scenes: slice.scenes, onScene: slice.onScene } : {}) }
        : { ...base, width, background: backgroundRow(), tabs: slice?.tabs ?? null, accent: null, applyLabel: "Rebuild feed" as const };
      return { rail: { ...rail, ...(announce !== undefined ? { announce } : {}) } };
    };
    rail = mountRail(doc, RailView, railProps, getURL);
    recommend = startRecommend({
      doc, fanId, getURL,
      scenes: { offered: () => tasteDeps.offered && recommendOn, load: hooks.scenes ?? loadScenes },
      // The run keeps every shown recommendation, loaded or not; each plays from its first track (2026-09-10 night).
      play: (card, source, origin, startTrackId) => client.play(card, source, { expand: true, featured: true, anyTrack: true, ...(origin ? { origin } : {}), ...(startTrackId ? { startTrackId } : {}) }), playing: () => (view?.current && view.playing ? view.current : undefined), current: () => view?.current ?? undefined, releaseUrl: (key) => client.releaseUrl(key),
      pause: () => client.command({ command: "pause" }),
      onPlayingChange: (cb) => { viewListeners.add(cb); return () => { viewListeners.delete(cb); }; },
      getRelease: (key) => getRelease(key), onReleasesChanged: (cb) => onReleasesChanged(cb),
      // Priority 0 is a list's first cards (spaced like any ask of the person's, taken before the rest of the queue).
      enqueueRelease: async (c) => { const priority = c.first ? 0 : 1; const task: Task = { kind: "release", tralbumType: c.type, tralbumId: c.tralbumId, bandId: c.bandId, priority }; await updateState((s) => (s.queue.some((t) => taskKey(t) === taskKey(task)) ? raise(s, taskKey(task), priority) : enqueue(s, task))); },
      enqueueCollectors: async (c) => { const task: Task = { kind: "collectors", tralbumType: c.type, tralbumId: c.tralbumId, bandId: c.bandId, priority: 1 }; await updateState((s) => (s.queue.some((t) => taskKey(t) === taskKey(task)) ? raise(s, taskKey(task), 1) : enqueue(s, task))); },
      thumbsOf: (key) => thumbsOf(key), onThumbsChanged: (cb) => onThumbsChanged(cb),
      bandFollowed: (bandId) => followOverrides.get(bandId) ?? pageData.followingBands[String(bandId)] ?? false,
      followBand: async (bandId, on) => { const r = await setFollowing({ fanId, bandId }, on, doc).catch(() => ({ ok: false as const })); if (r.ok) followOverrides.set(bandId, r.value); if (import.meta.env.DEV) console.debug(`[bandpass] ${on ? "follow" : "unfollow"} artist (recs): ${r.ok ? `ok (following=${String(r.value)})` : "failed"}`); return r.ok ? r.value : null; },
      cart: { add: (item) => cart.add(item), inCart: (key) => cart.inCart(key), pending: (key) => cart.pending(key) },
      // A wishlist press on a recommendation card reaches the bar's heart when that release plays (2026-09-10 night).
      wishlist: async (item, on) => { const r = await setWishlistedItem(item, on, doc); if (r.ok) noteWishlisted(`${item.itemType}${item.itemId}`, on); return r; },
      client: graphClient, impressions: (rows) => graphClient.impressions(fanId, rows),
      // 019: Like this. Every call, the search included, goes one at a time under the shared lease with a holder of its own
      // (host-page review: the page's holder is the executor's and the player's, and a lease never blocks its own holder).
      like: {
        lookup: (link) => lookupSeed(link, likeLease(likeHolder)),
        read: (seed, o) => readForSeed(seed, {
          ...seedReadDeps({ signal: o.signal }),
          fanId, underLease: likeLease(likeHolder),
          // 020: a track's album from the release cache alone, never a call.
          albumOf: async (key) => (await getRelease(key).catch(() => null))?.albumId || null,
        }, o.upTo),
        // 020: the sync's standing, read without the token (src/sync/client.ts); false in a build with no server.
        connected: () => connectedAs(fanId),
        // 027 AC-8: a load never calls Bandcamp: a thin seed's buyers only from the lists already kept.
        cachedBuyers: (keys) => cachedBuyers(keys, { fanId, getMany: (k) => getCollectorsMany(k) }),
      },
      likeLinks: like,
      // 023: the same standing decides whether the For you tab is drawn at all; 027: and Like this, kept current while the page is open.
      connected: () => connectedAs(fanId), onConnectedChange: (cb) => watchConnected(fanId, cb),
      announce: (text) => { recAnnounce = { text, at: Date.now() }; rail?.refresh(); },
      onRailChange: () => { rail?.refresh(); receipt?.refresh(); },
      seen: () => readSeen(fanId), onSeenChanged: (cb) => onSeenChanged(fanId, cb),
      heard: (key) => heard.has(key), onHeardChange: (cb) => { heardListeners.add(cb); return () => { heardListeners.delete(cb); }; },
      markHeard: markHeardByHand,
    });
    cleanups.push(() => { recommend?.stop(); recommend = null; graphClient.close(); });
    // In the Recommendations tab the same mount, above "Fan Activity", carries that tab's one line in moss (2026-09-10 night).
    receipt = mountReceipt(doc, () => { const r = recommend?.rail(); return r?.recsActive ? r.receipt : controller.receiptProps(); }, getURL);
    void getSettings().then((s) => { recommendOn = s.enabled && s.recommend; }).catch(() => undefined).then(() => controller.start()).catch((e) => { if (import.meta.env.DEV) console.debug(`[bandpass] rail start failed: ${(e as Error).name}: ${(e as Error).message}`); });
    reasonOf = (key) => controller.reasonFor(key);
    cleanups.push(() => { controller.stop(); rail?.unmount(); receipt?.unmount(); });
    // Bandcamp's own player: its plays still mark seen unless Bandpass owns play; and when it starts, Bandpass pauses.
    cleanups.push(observePlayback(doc, (key) => { const at = Math.floor(Date.now() / 1000); void markSeen(fanId, key, at).catch(() => undefined); void markHeard(fanId, [key], at).catch(() => undefined); }, {
      seenEnabled: () => !(view?.current && view.playing),
      onStart: () => client.hostPlaying(),
    }));
  }

  if (background) executorOn();

  return {
    setBackground: (on) => { background = on; if (on) executorOn(); else executorOff(); rail?.refresh(); },
    stop: () => { client.command({ command: "stop" }); executorOff(); for (const c of cleanups.splice(0)) { try { c(); } catch { /* best effort */ } } },
    railMounted: () => rail?.mounted() ?? false,
  };
}
