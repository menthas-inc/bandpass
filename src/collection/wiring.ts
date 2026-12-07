// The collection tab on any fan's page (013): the row, the read, the order and filters, the buyer
// lists, and Bandpass's grid standing in for Bandcamp's while anything but purchase order with no
// filter is chosen. The cards themselves are the fan page's (005's wiring): the stand-in hands them
// over and they are treated, enriched, bought and played as Bandcamp's are.
import { activeGrid, collectionWrapper, findFanContainer, isCollectionSearchActive, isPrivateGrid, isWishlistSearchActive, observeGrids, wishlistWrapper, type FanItem, type FanPageData, type GridCard } from "../host/fanpage";
import { fetchCollectionPage, fetchWishlistPage, type CollectionPage, type CollectionPageItem } from "../host/fan";
import type { Result } from "../host/http";
import { reflectWishlisted, setWishlisted } from "../host/wishlist";
import { collection, patchCollection } from "../feed/collectionCache";
import { getCollectorsMany } from "../feed/collectorsStore";
import { watchHeard } from "../feed/heardStore";
import { recordRateLimit } from "../recommend/stores";
import { SCHEDULER } from "../scheduler/config";
import { withLease } from "../scheduler/lease";
import { enqueue, remove, taskKey, type Task } from "../scheduler/queue";
import { onStateChanged, readState, updateState } from "../scheduler/store";
import type { FanPageHandles } from "../wishlist/wiring";
import { pickBuyerItems, startBuyers, type BuyersDeps, type BuyersRun } from "./buyers";
import { controlsProps, mountRow, ORDER_NAMES, type RowPhase } from "./controls";
import { newSeed } from "../shuffle";
import { mountStandIn } from "./grid";
import { planRead, readCollection, type ReadPlan } from "./read";
import { DEFAULT_COLL_SELECTION, isDefaultCollSelection, rankCollection, type CollFilter, type CollOrder, type CollRanked, type CollSelection } from "./rank";
import { TASTE, loadScenes, loadTaste, tasteKey, tasteOffered } from "../taste/client";
import { sceneFilter, type SceneLoad } from "../scenes/filter";
import { getSettings, onSettingsChanged } from "../storage/settings";
import type { TasteWhy } from "../sync/lists";
import { getCollSelection, onCollSelectionChanged, setCollSelection } from "./selection";
import { autoFansInHour, dropCopy, noteAutoRead, readCopy, sweepCopies, touchCopy, type CollectionCopy, type CollectionItem } from "./store";

export interface CollectionDeps {
  doc: Document;
  data: FanPageData;
  fan: Pick<FanPageHandles, "setStandIn" | "play">;
  background(): boolean;
  isVisible?(): boolean;
  trusted?(e: Event): boolean;
  now?(): number;
  sleep?(ms: number): Promise<void>;
  fetchPage?(pageFanId: number, cursor: string | null): Promise<Result<CollectionPage>>;
  underLease?<T>(fn: () => Promise<Result<T>>): Promise<Result<T>>;
  buyers?: Omit<BuyersDeps, "onProgress" | "onEnd">;
  /** 026: Your taste: whether this build offers it (it has a server), and the ask over the worker's port; tests hand in a fake. */
  taste?: { offered: boolean; load: typeof loadTaste };
  /** 033: the scenes ask over the worker's port, offered where Your taste is; tests hand in a fake. */
  scenes?: SceneLoad;
  /** 026 C4: the same row and grid on the wishlist tab (`startWishlist`): Date added and Your taste, no filter, the wishlist read on the press of Your
      taste and held for the visit (no copy, no stored selection), and the row drawn only where Your taste is offered. Absent, the collection tab. */
  surface?: "wishlist";
}
/** `mounted: false`: nothing was mounted (no fan page, or no such grid yet); a caller waiting for the grid tries again. */
export interface CollectionHandle { stop(): void; mounted?: false }

function debug(message: string): void { if (import.meta.env.DEV) console.debug(`[bandpass] collection: ${message}`); }
const holderId = () => `c${Math.random().toString(36).slice(2, 10)}`;
const n = (x: number) => x.toLocaleString("en-US");

/** The queue's storage record, for the buyer-list run. */
const queueBuyers = (): Omit<BuyersDeps, "onProgress" | "onEnd"> => ({
  enqueue: async (tasks: Task[]) => { await updateState((s) => tasks.reduce((st, t) => (st.queue.some((q) => taskKey(q) === taskKey(t)) ? st : enqueue(st, t)), s)); },
  remove: async (keys: string[]) => { await updateState((s) => keys.reduce((st, k) => remove(st, k), s)); },
  queuedKeys: async () => new Set((await readState()).queue.map((t) => taskKey(t))),
  onQueueChanged: (cb) => onStateChanged(() => cb()),
});

export function startCollection(d: CollectionDeps): CollectionHandle {
  const noop: CollectionHandle = { stop: () => undefined, mounted: false };
  const container = findFanContainer(d.doc);
  const wish = d.surface === "wishlist";
  const parts = container ? (wish ? wishlistWrapper(container) : collectionWrapper(container)) : null;
  if (!container || !parts) return noop;
  const viewer = d.data.fanId;
  const pageFan = d.data.pageFanId;
  const count = wish ? d.data.counts.wishlist : d.data.collectionCount;
  const now = d.now ?? Date.now;
  const visible = d.isVisible ?? (() => d.doc.visibilityState === "visible");
  const trusted = d.trusted ?? ((e: Event) => e.isTrusted);
  /** Every press on the row and on our cards: the person's own, or nothing (security review). */
  const gate = (fn: () => void) => (e: Event) => { if (trusted(e)) fn(); };
  const holder = holderId();
  /** 026: this row's name for the fan page's one stand-in slot. */
  const slot = d.surface ?? "collection";
  const cleanups: Array<() => void> = [];
  let stopped = false;

  // ---- state ----
  let selection: CollSelection = DEFAULT_COLL_SELECTION;
  let items: CollectionPageItem[] = [];
  let complete = false;
  let phase: RowPhase = "idle";
  let readCount = 0;
  let cursor: string | null = null;
  let reading: AbortController | null = null;
  /** Set synchronously before any await in `decide`: one read per fan, never two racing (code and host-page reviews). */
  let busy = false;
  let shownCount: number = SCHEDULER.fanCollShowStep;
  let ranked: CollRanked<CollectionPageItem> | null = null;
  let lists = new Map<string, number[]>();
  let buyers: { run: BuyersRun | null; running: boolean; done: number; of: number } | null = null;
  let announce = "";
  let standInUp = false;
  const owned = new Set<string>(d.data.viewerOwned);
  let wishlisted = new Set<string>();
  let followedFans = new Set<number>();
  // 006: a mark that came from another device filters nothing: the card stays until the next filter change (BP-1); the fan
  // page's own cards light their chip for it (wishlist/wiring.ts).
  const heard = watchHeard(viewer, (fromSync) => { if (!fromSync && selection.filters.unheard) apply(); });
  cleanups.push(() => heard.stop());
  // ---- 033: Your scenes, over what is read: asked as it is held, applied as any filter, never stored and never a reason to read ----
  const sf = sceneFilter({ load: d.scenes ?? loadScenes, render: () => apply() });
  cleanups.push(() => sf.stop());

  const collectionActive = () => (wish ? activeGrid(container)?.tab === "wishlist" && !isWishlistSearchActive(container) : activeGrid(container)?.tab === "collection" && !isCollectionSearchActive(container));

  // ---- mounts ----
  const row = mountRow(d.doc, parts.inner, parts.before ?? parts.inner.firstElementChild);
  const standIn = mountStandIn({
    doc: d.doc, parts, ...(wish ? { label: "Bandpass's wishlist grid" } : {}),
    owned: (k) => owned.has(k),
    wishlisted: (k) => wishlisted.has(k),
    onPlay: (card, e) => { if (trusted(e)) d.fan.play(card); },
    onWishlist: (card, e) => { if (trusted(e)) void toggleWishlist(card); },
    onShowHost: gate(() => { sf.reset(); setSelection(DEFAULT_COLL_SELECTION, true); }),
    onMore: gate(() => {
      shownCount += SCHEDULER.fanCollShowStep;
      const total = ranked?.shown ?? 0;
      announce = `${n(Math.min(shownCount, total))} of ${n(total)} shown`;
      // The last "Show more" goes with its button: focus lands on the grid's end, not on the page (UX review).
      apply(shownCount >= total ? "end" : undefined);
    }),
  });

  const fanItems = (list: CollectionItem[]): FanItem[] => list.map((i) => {
    let sub: string | undefined;
    try { const h = i.url ? new URL(i.url).hostname : ""; sub = /^([a-z0-9-]{1,63})\.bandcamp\.com$/.exec(h)?.[1]; } catch { sub = undefined; }
    return { key: i.key, type: i.type, tralbumId: i.id, albumId: i.albumId, bandId: i.bandId, featuredTrackId: i.featuredTrackId, supporters: i.supporters, artId: i.artId, purchasable: i.purchasable, preorder: i.preorder, owned: false, packageOnly: false, ...(sub ? { subdomain: sub } : {}), ...(i.trackCount !== undefined ? { trackCount: i.trackCount } : {}) };
  });

  /** The wishlist's row and grid sit beside the tab's own grid, so nothing of Bandcamp's hides them: they are drawn only on the wishlist tab, out of its search,
      and only where Your taste is offered (a row with one order is no row). At the width of Bandcamp's own block, centred as it is. */
  /** Bandcamp's block's width, measured while it lays out: once our grid stands in it is hidden and measures nothing (host-page review 5). */
  let blockWidth = 0;
  const place = () => {
    if (!wish) return;
    try { const w = parts.items.getBoundingClientRect().width; if (w > 0) blockWidth = w; } catch { /* the last width stands */ }
    const width = blockWidth;
    row.place({ shown: tasteOn() && collectionActive(), width });
    const box = standIn.box(); if (box && width > 0) Object.assign(box.style, { width: `${width}px`, maxWidth: "100%", marginLeft: "auto", marginRight: "auto" });
  };
  const renderRow = () => {
    if (stopped) return;
    try {
      place();
      row.render(controlsProps({
        ...(wish ? { surface: "wishlist" as const } : {}),
        selection, applied, ...(tasteOn() ? { taste: { state: taste.state, scored: scoredCount(), of: items.length } } : {}), count, read: phase === "reading" ? readCount : items.length, complete, shown: ranked?.shown ?? items.length, counts: ranked?.counts ?? null, phase,
        buyers: buyers ? { running: buyers.running, done: buyers.done, of: buyers.of } : null, knownLists: ranked?.knownLists ?? 0, announce,
        ...(tasteOn() ? { scenes: sf.group(), where: sf.where() } : {}),
      }, {
        onOrder: (id, e) => gate(() => pressOrder(id))(e), onFilter: (id, on, e) => gate(() => pressFilter(id, on))(e),
        onRead: gate(() => { void decide(true); }), onStop: gate(() => { reading?.abort(); }),
        onBuyers: gate(() => { void askBuyers(); }), onStopBuyers: gate(() => { void buyers?.run?.stop(); }),
        onClear: gate(() => { sf.reset(); setSelection({ ...selection, filters: { ...DEFAULT_COLL_SELECTION.filters } }, true); }),
        onScene: (id, on, e) => gate(() => { sf.press(id, on); })(e),
        onTaste: gate(() => { void askTaste(); }),
      }));
    } catch (e) { debug(`row render failed: ${(e as Error).name}`); }
  };

  // ---- 026: Your taste ----
  const tasteDeps = d.taste ?? { offered: tasteOffered(), load: loadTaste };
  /** Offered in a build with a server while Recommendations is on (026, switch-off): off, no row offers it and nothing is asked. */
  let recommend = false;
  const tasteOn = () => tasteDeps.offered && recommend;
  /** The owner, 2026-12-03: on another fan's collection a stored Your taste sends nothing on arrival; the ask waits for this visit's press. On the
      person's own collection (and on the wishlist, which starts on Date added every visit) a stored choice may ask on arrival. */
  let pressedTaste = d.data.ownPage || wish;
  /** The scores so far (the worker holds them for the night; nothing of them is stored here), and where the ask stands. */
  const taste: { scores: ReadonlyMap<string, number>; state: "idle" | "asking" | "sorted" | TasteWhy; ctl: AbortController | null } = { scores: new Map(), state: "idle", ctl: null };
  /** AC-4: the order the grid is in. Any other order is applied as it is chosen; Your taste when its scores land, so until then the mark and the grid stay as they were. */
  let applied: { order: CollOrder; reversed: boolean } = { order: "purchase", reversed: false };
  const effective = (): CollSelection => ({ ...selection, order: applied.order, reversed: applied.reversed });
  const scoredCount = () => items.reduce((c, i) => c + (taste.scores.has(tasteKey(i)) ? 1 : 0), 0);
  /** After the selection changed: what the grid is in now. True when Your taste was chosen and is still to be asked for. */
  const settle = (): boolean => {
    if (selection.order !== "taste" || !tasteOn() || !pressedTaste) {
      taste.ctl?.abort(); taste.ctl = null; if (taste.state !== "sorted") taste.state = "idle";
      // A build with no server does not offer the order; a stored choice of it draws the list's own (States).
      applied = selection.order === "taste" ? { order: "purchase", reversed: false } : { order: selection.order, reversed: selection.reversed };
      return false;
    }
    if (applied.order === "taste") { applied = { order: "taste", reversed: selection.reversed }; return false; }
    return items.length > 0 && taste.state !== "asking";
  };
  /** One ask for everything held, by the keys the scores are looked up by. The list stays as it is until scores land, and where none do (BP-1). */
  const askTaste = async () => {
    if (stopped || !tasteOn() || !pressedTaste || !items.length || selection.order !== "taste") return;
    taste.ctl?.abort(); const ctl = new AbortController(); taste.ctl = ctl; taste.state = "asking"; announce = TASTE.asking; renderRow();
    const mine = () => !stopped && taste.ctl === ctl && !ctl.signal.aborted;
    const end = await tasteDeps.load(items.map(tasteKey), (s) => {
      if (!mine()) return;
      taste.scores = new Map(s);
      if (taste.scores.size && selection.order === "taste") { applied = { order: "taste", reversed: selection.reversed }; apply(); }
    }, { signal: ctl.signal }).catch((): "away" => "away");
    if (!mine()) return;
    taste.ctl = null;
    if (end === "cancelled") { taste.state = "idle"; return; }
    if (end === "done") { taste.state = "sorted"; announce = scoredCount() ? TASTE.sorted(scoredCount(), items.length) : TASTE.noneScored; }
    else { taste.state = end; announce = TASTE.failed(end); }
    apply(scoredCount() && end === "done" ? "head" : undefined);
  };
  const rankCtx = () => ({ owned, heard, followedFans, lists, taste: taste.scores, scene: sf.keeps });
  const headingFor = (r: CollRanked<CollectionPageItem>) => `${n(r.shown)} of ${n(items.length)}, sorted by ${ORDER_NAMES[applied.order][applied.reversed ? "reversed" : "forward"].toLowerCase()}${applied.order === "taste" ? `; ${n(scoredCount())} of ${n(items.length)} scored` : ""}`;

  /** Ranks what is held and puts the right grid up: Bandcamp's for purchase order with no filter, Bandpass's otherwise. Fenced: a throw gives Bandcamp's grid back. */
  function apply(focus?: "head" | "host" | "end"): void {
    if (stopped) return;
    try {
      if (tasteOn() && items.length) sf.list(items.map(tasteKey));
      ranked = rankCollection(items, rankCtx(), effective());
      // Only with something read: Bandcamp's grid is never swapped for an empty block while a read runs (live pass 2026-10-15).
      // The wishlist's grid stands only while its tab is the one shown (Bandcamp's own hiding does not reach it), and gives the block back when it is not.
      const wantStandIn = (!isDefaultCollSelection(effective()) || sf.active()) && items.length > 0 && (!wish || collectionActive());
      if (wantStandIn) {
        place();   // the block's width, before it is hidden
        const shown = ranked.ordered.slice(0, shownCount);
        const rest = ranked.ordered.length - shown.length;
        const f = focus === "head" && !standInUp ? "head" as const : focus === "end" ? "end" as const : undefined;
        standIn.show(shown, { moreLabel: rest > 0 ? `Show ${n(Math.min(rest, SCHEDULER.fanCollShowStep))} more` : null, heading: headingFor(ranked), ...(f ? { focus: f } : {}) });
        standInUp = true;
        const r = ranked;
        // The fan page treats one set of cards: ours only while our tab is the one shown, and the slot is ours by name (host-page review, Stop 3).
        if (collectionActive()) d.fan.setStandIn({ cards: () => standIn.cards(), box: () => standIn.box(), following: (k) => r.following.get(k), ...(applied.order === "taste" ? { taste: true as const } : {}) }, fanItems(shown), slot);
      } else if (standInUp) {
        standIn.hide({ focus: focus === "host" });
        standInUp = false;
        d.fan.setStandIn(null, [], slot);
      }
    } catch (e) {
      debug(`apply failed: ${(e as Error).name}`);
      try { standIn.hide({ focus: false }); } catch { /* fine */ }
      if (standInUp) { standInUp = false; d.fan.setStandIn(null, [], slot); }
    }
    renderRow();
  }

  const setSelection = (s: CollSelection, byPerson: boolean) => {
    const wasDefault = isDefaultCollSelection(effective());
    selection = s;
    const asks = settle();
    shownCount = SCHEDULER.fanCollShowStep;
    const next = rankCollection(items, rankCtx(), effective());
    const nowDefault = isDefaultCollSelection(effective());
    announce = asks ? TASTE.asking : `${ORDER_NAMES[applied.order][applied.reversed ? "reversed" : "forward"]}${items.length ? `, ${n(next.shown)} shown` : ""}`;
    // In the press phase the announcement says what the order is waiting for (UX review).
    if (!items.length && !isDefaultCollSelection(s) && phase === "press") announce = `${announce}. ${count !== undefined ? `Read all ${n(count)} to sort` : `Read the whole ${wish ? "wishlist" : "collection"} to sort`}`;
    if (!wish) void setCollSelection(viewer, s);
    apply(byPerson && wasDefault !== nowDefault ? (nowDefault ? "host" : "head") : undefined);
    if (!items.length && !isDefaultCollSelection(s) && phase !== "reading") void decide(false);
    if (asks) void askTaste();
  };
  const pressOrder = (id: CollOrder) => {
    // 026 AC-1: Bandcamp's own order, where a row offers it by name, does not reverse.
    if (wish && id === "purchase" && selection.order === "purchase") return;
    // Random pressed, or pressed again, draws a new shuffle; the others flip (2026-11-10).
    // 026: Your taste pressed again before it was ever applied (it was asking, or could not answer) asks again; it reverses only what is on screen.
    const next = id === "random" ? { ...selection, order: id, reversed: false, seed: newSeed() }
      : id === "taste" && applied.order !== "taste" ? { ...selection, order: id, reversed: false }
      : id === selection.order ? { ...selection, reversed: !selection.reversed } : { ...selection, order: id, reversed: false };
    if (id === "taste") pressedTaste = true;
    if (id === "taste" && applied.order !== "taste" && selection.order === "taste") { void askTaste(); return; }
    const asks = id === "following" && selection.order !== "following";
    setSelection(next, true);
    if (asks) void askBuyers();
  };
  const pressFilter = (id: CollFilter, on: boolean) => setSelection({ ...selection, filters: { ...selection.filters, [id]: on } }, true);

  // ---- buyer lists ----
  const loadLists = async () => {
    if (wish) return;   // no order or filter here reads the buyer lists
    const keys = new Set<string>();
    for (const i of items) { keys.add(i.key); if (i.type === "t" && i.albumId > 0) keys.add(`a${i.albumId}`); }
    const got = await getCollectorsMany([...keys], now());
    lists = new Map([...got].map(([k, v]) => [k, v.fanIds]));
  };
  const askBuyers = async () => {
    if (!items.length || buyers?.running || !d.background()) return;
    const pick = pickBuyerItems(items, (k) => lists.has(k));
    if (!pick.length) return;
    buyers = { run: null, running: true, done: 0, of: pick.length };
    renderRow();
    buyers.run = await startBuyers(pick, {
      ...(d.buyers ?? queueBuyers()),
      onProgress: (done, of) => { if (buyers) { buyers.done = done; buyers.of = of; renderRow(); } },
      onEnd: () => { if (buyers) buyers.running = false; void loadLists().then(() => { announce = "Buyer lists updated"; apply(); }); },
    });
    if (stopped) void buyers.run.stop();
  };

  // ---- the read ----
  const fetchPage = (c: string | null) => (d.fetchPage ? d.fetchPage(pageFan, c) : wish ? fetchWishlistPage(pageFan, c) : fetchCollectionPage(pageFan, c));

  const run = async (plan: Exclude<ReadPlan, { kind: "press" } | { kind: "none" }>) => {
    if (!d.background()) { phase = "off"; renderRow(); return; }
    if (plan.auto) await noteAutoRead(now());
    if (stopped) return;
    const ac = new AbortController();
    reading = ac;
    // A refresh of a complete copy is silent: the copy is shown and sorted already, nothing waits on it (live pass).
    const silent = plan.kind === "refresh";
    if (!silent) { phase = "reading"; readCount = plan.kind === "full" ? 0 : plan.copy.items.length; apply(); }
    const out = await readCollection({
      pageFanId: pageFan,
      fetchPage, underLease: d.underLease ?? (<T,>(fn: () => Promise<Result<T>>) => withLease(holder, fn)),
      // Visibility only: leaving the collection tab aborts the read (below); it does not leave it waiting (host-page review).
      isVisible: visible, background: d.background, signal: ac.signal, now,
      sleep: d.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))),
      onProgress: (p) => { if (!silent) { readCount = p.read; renderRow(); } },
      ...(wish ? { keep: false as const } : {}),
    }, plan, count).catch(() => ({ state: "failed" as const, items: [] as CollectionPageItem[], complete: false, cursor: null, viewerOwned: new Set<string>() }));
    reading = null;
    if (stopped) return;
    for (const k of out.viewerOwned) owned.add(k);
    if (out.state === "private") {
      // A collection gone private is neither drawn nor kept, whatever an older copy held (security review; AC-6).
      items = []; complete = false; if (!wish) await dropCopy(pageFan);
    } else if (out.items.length) { items = out.items; complete = out.complete; }
    // Bandcamp's paging stopped making sense: the popup's "page changed" line says so (host-page review).
    if (out.state === "changed") void recordRateLimit({ at: now(), kind: "changed", runsInHour: 0, intervalMs: SCHEDULER.minIntervalMs, pass: "collection" }).catch(() => undefined);
    cursor = out.cursor;
    // The line follows the copy and how the read ended, never "a read was asked for" (live pass): a whole copy is whole however a
    // refresh ended; a Stop or a tab switch with nothing read offers the read again; only a refusal says it could not read.
    const ended = out.state === "done" || out.state === "stopped" || out.state === "failed" || out.state === "changed";
    phase = !ended ? out.state as RowPhase
      : complete && items.length ? "idle"
        : items.length ? "partial"
          : out.state === "stopped" ? "press"
            : "error";
    if (!silent) announce = phase === "idle" ? `${wish ? "Wishlist" : "Collection"} read, ${n(items.length)} items` : phase === "partial" ? `Read stopped at ${n(items.length)}` : announce;
    debug(`read ${out.state}, ${items.length} items, complete ${complete}`);
    await loadLists();
    apply();
    // 026: what was just read is asked for too, when Your taste is the chosen order (keys already held are answered from the worker's memory).
    if (selection.order === "taste" && items.length) void askTaste();
  };

  /** On arrival and on the press: what the copy, the count and the hour allow. `copy` is the one the start already read. */
  const decide = async (pressed: boolean, copy?: CollectionCopy | null) => {
    if (stopped || busy || reading) return;
    busy = true;
    try {
      if (wish ? d.data.wishlistHidden === true : isPrivateGrid(container)) { phase = "private"; items = []; apply(); return; }
      if (pressed && cursor && items.length) { await run({ kind: "continue", copy: { v: 1, readAt: now(), openedAt: now(), complete: false, count: count ?? items.length, items }, cursor, auto: false }); return; }
      const c = wish ? null : copy !== undefined ? copy : await readCopy(pageFan, now());
      const plan = planRead(c, count, { autoFansInHour: await autoFansInHour(now()), pressed });
      if (plan.kind === "none") return;
      if (plan.kind === "press") { phase = items.length ? "partial" : "press"; renderRow(); return; }
      if (!collectionActive()) return;
      await run(plan);
    } finally { busy = false; }
  };

  // ---- the wishlist on Bandpass's own card ----
  const toggleWishlist = async (card: GridCard) => {
    const on = !card.collect?.classList.contains("wishlisted");
    const r = await setWishlisted({ fanId: viewer, itemId: card.tralbumId, itemType: card.type, bandId: card.bandId }, on, d.doc).catch(() => ({ ok: false as const }));
    if (!r.ok) { announce = "Could not change the wishlist"; renderRow(); return; }
    reflectWishlisted(card.collect, on);
    if (on) wishlisted.add(card.key); else wishlisted.delete(card.key);
    await patchCollection(viewer, card.key, on).catch(() => undefined);
  };

  // ---- start ----
  void (async () => {
    try {
      if (!wish) { await sweepCopies(now()); selection = await getCollSelection(viewer); }
      recommend = await getSettings().then((s) => s.enabled && s.recommend).catch(() => false);
      const summary = await collection(viewer).catch(() => null);
      if (summary) { for (const k of summary.owned) owned.add(k); wishlisted = new Set(summary.wishlisted); followedFans = new Set(summary.following); }
      // The wishlist: nothing kept, nothing read on arrival; the press of Your taste starts it.
      if (wish) { apply(); return; }
      const copy = await readCopy(pageFan, now());
      if (copy) { items = copy.items as CollectionPageItem[]; complete = copy.complete; await touchCopy(pageFan, now()); await loadLists(); }
      const asks = settle();
      apply();
      if (asks) void askTaste();
      await decide(false, copy);
    } catch (e) { debug(`start failed: ${(e as Error).name}`); }
  })();
  cleanups.push(onSettingsChanged((s) => { const on = s.enabled && s.recommend; if (on === recommend) return; recommend = on; const asks = settle(); apply(); if (asks) void askTaste(); }));
  if (!wish) cleanups.push(onCollSelectionChanged(viewer, (s) => { if (JSON.stringify(s) !== JSON.stringify(selection)) { selection = s; const asks = settle(); apply(); if (asks) void askTaste(); } }));
  // The collection tab shown later (the page opened on the wishlist) starts the read that waited; another tab or a search stops one in flight.
  let wasActive = collectionActive();
  cleanups.push(observeGrids(container, () => {
    if (stopped) return;
    // The wishlist: its tab shown or left, its search opened or closed: the row and the grid follow, and a read in flight stops with the tab.
    if (wish) { if (!collectionActive()) reading?.abort(); apply(); return; }
    // The fan page treats one set of cards. While another tab is shown they are that tab's own (026: the wishlist has a grid of ours too); back here, ours again.
    const active = collectionActive();
    if (active !== wasActive && standInUp) { if (active) apply(); else d.fan.setStandIn(null, [], slot); }
    wasActive = active;
    if (!collectionActive()) { reading?.abort(); return; }
    if (!reading && !busy && phase === "idle" && !complete) void decide(false);
  }));

  return {
    stop() {
      stopped = true;
      reading?.abort(); taste.ctl?.abort();
      void buyers?.run?.stop();
      for (const c of cleanups.splice(0)) { try { c(); } catch { /* best effort */ } }
      try { standIn.unmount(); } catch { /* fine */ }
      try { row.unmount(); } catch { /* fine */ }
      if (standInUp) { standInUp = false; d.fan.setStandIn(null, [], slot); }
    },
  };
}

/** 026 C4: the wishlist tab's row. Another fan's wishlist is drawn by Bandcamp only when its tab is opened (research/fan: `#wishlist-grid` is empty until
    then), so this waits for the wrapper's shape and starts once; on the person's own wishlist tab that is at once. */
export function startWishlist(d: CollectionDeps): CollectionHandle {
  const container = findFanContainer(d.doc);
  if (!container) return { stop: () => undefined };
  let inner: CollectionHandle | null = null; let stopped = false;
  // A handle that did not mount is not kept, so the next change of the grids tries again (host-page review 7).
  const tryStart = () => { if (stopped || inner || !wishlistWrapper(container)) return; const h = startCollection({ ...d, surface: "wishlist" }); if (h.mounted !== false) inner = h; };
  tryStart();
  const unobserve = observeGrids(container, tryStart);
  return { stop() { stopped = true; unobserve(); inner?.stop(); inner = null; } };
}
