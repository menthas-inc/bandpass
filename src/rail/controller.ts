// The rail's brain: selection, the loaded cards, the walk, the stores, Rebuild.
// It owns every decision about what the feed shows; the kit draws it and the
// reorder adapter moves it. Live filters hide and show in place; only Rebuild
// moves cards, and only after the walk and Bandcamp's own loader are done.
import type { FilterRailProps } from "@kit/FilterRail/FilterRail";
import type { FeedReceiptProps } from "@kit/FeedMarks/FeedMarks";
import { countStories, observeStories, stories, type StoryCard } from "../host/feed";
import { debounce } from "../feed/debounce";
import { applyHidden, applyOrder, matches, restore, snapshot } from "../host/reorder";
import { SCHEDULER } from "../scheduler/config";
import { getRelease, onReleasesChanged } from "../feed/releaseCache";
import type { Task } from "../scheduler/queue";
import { collection as readCollection } from "../feed/collectionCache";
import { getCollectorsMany, onCollectorsChanged } from "../feed/collectorsStore";
import { similarStories as defaultSimilar, type SimilarResult } from "../recommend/slice0";
import type { FeedInfo } from "../feed/info";
import { loadCards as defaultLoadCards, type LoadStop } from "../feed/loadCards";
import { rank, type Ranked } from "../feed/ranking";
import { rebuild as runRebuild } from "../feed/rebuild";
import { markAllSeen, onSeenChanged, readSeen, replaceSeen, type Seen } from "../feed/seenStore";
import { markHeard, readHeard } from "../feed/heardStore";
import { newSeed } from "../shuffle";
import { DEFAULT_SELECTION, getSelection, isDefaultSelection, onSelectionChanged, ORDERS, RANGE_DAYS, RANGE_SECONDS, RANGES, setSelection, type Order, type Range, type Selection } from "../feed/selectionStore";
import { walk as defaultWalk, type WalkStop } from "../feed/walk";
import { readWalk, type Walk } from "../feed/walkStore";
import type { PlayingCard } from "../player/run";
import { heardWithAlbum } from "../feed/heardStore";
import { TASTE, tasteKey, type loadTaste, type TasteEnd } from "../taste/client";
import { sceneFilter, type SceneFilter, type SceneLoad } from "../scenes/filter";

export const ORDER_LABELS: Record<Order, string> = { newest: "Newest first", following: "Bought by fans you follow", supporters: "Supporters", released: "Release date", similar: "Fans like you", taste: TASTE.label, random: "Random" };
/** The order rows' accessible names by direction (2026-10-07): the chosen row says which way it runs. */
export const ORDER_ROW_NAMES: Record<Order, { forward: string; reversed: string }> = {
  newest: { forward: "Newest first", reversed: "Oldest first" },
  following: { forward: "Bought by fans you follow, first", reversed: "Bought by fans you follow, last" },
  supporters: { forward: "Supporters, most first", reversed: "Supporters, fewest first" },
  released: { forward: "Release date, newest first", reversed: "Release date, oldest first" },
  similar: { forward: "Fans like you, most first", reversed: "Fans like you, least first" },
  taste: { forward: TASTE.direction(false), reversed: TASTE.direction(true) },
  random: { forward: "Random order", reversed: "Random order" },
};
/** The receipt's and the announcement's words for each direction (2026-10-07); the default direction keeps the order's own label. */
export const ORDER_DIRECTION_LABELS: Record<Order, { forward: string; reversed: string }> = {
  newest: { forward: "newest first", reversed: "oldest first" },
  following: { forward: "bought by fans you follow", reversed: "bought by fans you follow, last" },
  supporters: { forward: "supporters", reversed: "fewest supporters first" },
  released: { forward: "release date", reversed: "oldest release first" },
  similar: { forward: "fans like you", reversed: "least like you first" },
  // After "Reordered by": "by your taste" and "furthest from your taste first" (026 AC-1).
  taste: { forward: "your taste", reversed: TASTE.by(true) },
  random: { forward: "a shuffle", reversed: "a shuffle" },
};
export const RANGE_LABELS: Record<Range, string> = { "24h": "24h", "3d": "3d", "7d": "7d", "14d": "14d", "30d": "30d" };
const RANGE_LONG: Record<Range, string> = { "24h": "last 24 hours", "3d": "last 3 days", "7d": "last 7 days", "14d": "last 14 days", "30d": "last 30 days" };
const FILTER_LABELS = { notOwned: "Not in my collection", purchasable: "Purchasable", albumsOnly: "Albums only" } as const;
export const DATA_DEBOUNCE_MS = 1_500;

export interface ControllerDeps {
  /** How long Mark all as seen holds its heard marks while Undo is offered (30 s); a test's own. */
  heardHoldMs?: number;
  doc: Document;
  list: HTMLOListElement;
  fanId: number;
  holder: string;
  newestStoryDate: number;
  info: FeedInfo;
  /** Called after every state change; the caller re-renders rail and receipt. */
  render(): void;
  /** Rebuild running or not: the background queue pauses for the whole of it (one request stream). */
  onBusy?(busy: boolean): void;
  scrollToReceipt(): void;
  /** A full-page curtain while Bandcamp's loader is driven: shown at the load phase, updated with progress, hidden after the apply. */
  curtain?(text: string, onCancel: () => void): { update(text: string): void; hide(): void };
  walk?: typeof defaultWalk;
  loadCards?: typeof defaultLoadCards;
  collection?: typeof readCollection;
  /** The background queue: the release-date order asks it for the dates it lacks (2026-09-08). */
  enqueue?(task: Task): Promise<void>;
  /** How long to let landing lists and releases pile up before one pass. */
  dataDebounceMs?: number;
  now?: () => number;
  /** The card in the Bandpass player, if any: "unheard only" keeps it visible while it plays (tweak 2026-09-09). */
  playing?(): { current: PlayingCard; playing: boolean } | null;
  /** 009 slice 0: the walk over the stored buyer lists for the loaded story keys; the default reads the stores and runs the model. */
  similar?: typeof defaultSimilar;
  /** 026 slice B: Your taste. `offered` is the build having a server and Recommendations being on, read at each use; `load` asks
      the worker for the cards' scores. Absent, the order is not in the rail. */
  taste?: { offered(): boolean; load: typeof loadTaste };
  /** 033: Your scenes over the loaded cards, asked as they load; `offered` as Your taste's. Absent, not drawn. */
  scenes?: { offered(): boolean; load: SceneLoad };
}

interface Progress { label: string; done: number; of: number; paused: boolean }

function debug(message: string): void {
  if (import.meta.env.DEV) console.debug(`[bandpass] rail: ${message}`);
}

export class RailController {
  private selection: Selection = DEFAULT_SELECTION;
  private seen: Seen = {};
  /**
   * 006: what the heard record held when the page loaded, another device's marks among them: "Unheard only" hides those
   * like anything seen here. Read once: a mark that arrives later lights its chip and moves nothing until the next page
   * load (AC-18, BP-1).
   */
  private heardAtLoad: Seen = {};
  /** Mark all as seen's heard marks, held while Undo is offered: once synced a mark cannot be taken back (the record only grows). */
  private heldHeard: { keys: string[]; at: number; timer: ReturnType<typeof setTimeout> } | null = null;
  private flushHeard(): void {
    const h = this.heldHeard; if (!h) return;
    this.heldHeard = null; clearTimeout(h.timer);
    void markHeard(this.d.fanId, h.keys, h.at).catch(() => undefined);
  }
  private walkData: Walk = { oldest: null, newest: null, end: false, stories: [] };
  private owned = new Set<string>();
  /** 009 slice 0: the last Fans like you ranking and its score. */
  private similar: SimilarResult | null = null;
  private followedFans = new Set<number>();
  private collectionLoaded = false;
  private ranked: Ranked | null = null;
  private cards: StoryCard[] = [];
  /** Bandcamp stories that are not a card to us (compact "also bought" notices, band posts, packages): never moved, counted, and hidden only by New releases only. */
  private others = 0;
  private otherEls: HTMLElement[] = [];
  /** Those of them hidden right now (New releases only hides every non-card: none of them is a release). */
  private hiddenOthers(): HTMLElement[] { return this.selection.releasesOnly ? this.otherEls : []; }
  private applyOthers(): void { applyHidden(this.otherEls, new Set(this.hiddenOthers())); }
  private othersShown(): number { return this.others - this.hiddenOthers().length; }
  private snap: HTMLElement[] | null = null;
  private reordered = false;
  /** The order's direction (2026-10-07): pressing the chosen order again flips it; it marks the rail dirty like a change of order,
      Rebuild applies it, and it is never stored: every page load starts in the order's own direction. */
  private reversed = false;
  private applied: { order: Order; range: Range; reversed: boolean; seed?: number } = { order: "newest", range: "24h", reversed: false };
  /** Random's shuffle: a new one per page load and per second press, applied by Rebuild like a direction. */
  private seed = newSeed();
  private listsAtRebuild = 0;
  private datesAtRebuild = 0;
  private releaseDates = new Map<string, number>();
  private progress: Progress | null = null;
  private abort: AbortController | null = null;
  private note: string | null = null;
  private undo: { label: string; previous: Seen } | null = null;
  private announce = "";
  private cleanups: Array<() => void> = [];
  private stopped = false;
  /** Every ranking pass, live or from Rebuild, runs through this chain, one at a time. */
  private chain: Promise<unknown> = Promise.resolve();
  private pending = false;
  /** 026: the scores the last Rebuild in taste order asked for; a live pass reads them and asks nothing. */
  private taste: ReadonlyMap<string, number> = new Map();
  /** 026 AC-4: Rebuild is asking for the scores; its own flag, because `compute()` renders only when it returns. */
  private asking = false;
  private tasteOn(): boolean { return this.d.taste?.offered() === true; }
  /** A stored Your taste where it is not offered reads as Bandcamp's order, range and filters kept; nothing is written. */
  private read(s: Selection): Selection { return s.order === "taste" && !this.tasteOn() ? { ...s, order: "newest" } : s; }
  /** The list is in taste order: its plays carry `feed@026`. */
  tasteApplied(): boolean { return this.reordered && this.applied.order === "taste"; }
  /** Recommendations switched: the order leaves the rail or returns to it, and a list in it goes back to Bandcamp's order. */
  tasteOfferChanged = () => {
    if (this.tasteOn() || this.selection.order !== "taste") { this.d.render(); return; }
    if (this.tasteApplied()) this.restoreOrder();
    this.reversed = false; this.selection = this.read(this.selection);
    void this.recompute();
  };

  /** 033: the feed's scene filter; its presses and answers run a live pass. */
  private scene: SceneFilter | null;
  private sceneOn(): boolean { return this.scene !== null && this.d.scenes?.offered() === true; }
  private sceneKey = (key: string): string => tasteKey({ key, albumId: this.d.info.albumIdOf(key) });

  constructor(private d: ControllerDeps) {
    this.scene = d.scenes ? sceneFilter({ load: d.scenes.load, render: () => void this.recompute() }) : null;
  }

  async start(): Promise<void> {
    const [selection, seen, walkData, heard] = await Promise.all([getSelection(this.d.fanId), readSeen(this.d.fanId), readWalk(this.d.fanId), readHeard(this.d.fanId)]);
    this.heardAtLoad = heard;
    if (this.stopped) return;
    this.selection = this.read(selection); this.seen = { ...heard, ...seen }; this.walkData = walkData;
    this.d.info.absorbWalk(walkData);
    this.cleanups.push(onSelectionChanged(this.d.fanId, (s) => { this.selection = this.read(s); void this.recompute(); }));
    this.cleanups.push(onSeenChanged(this.d.fanId, (s) => { this.seen = { ...this.heardAtLoad, ...s }; void this.recompute(); }));
    // Buyer lists land every couple of seconds for a long while; one pass per burst is plenty.
    const onData = debounce(() => void this.recompute(), this.d.dataDebounceMs ?? DATA_DEBOUNCE_MS);
    this.cleanups.push(onCollectorsChanged(onData));
    this.cleanups.push(onReleasesChanged(onData));
    this.cleanups.push(() => onData.cancel());
    this.cleanups.push(observeStories(this.d.list, () => {
      if (this.reordered && this.snap && !matches(this.d.list, this.snap)) {
        this.reordered = false; this.snap = null; this.note = "Bandcamp reset the order";
        this.applied = { order: "newest", range: "24h", reversed: false };
      }
      void this.recompute();
    }));
    await this.recompute();
  }

  stop(): void {
    this.flushHeard();   // a page left before Undo's hold ends keeps its marks
    this.stopped = true;
    this.abort?.abort();
    this.scene?.stop();
    for (const c of this.cleanups.splice(0)) { try { c(); } catch { /* best effort */ } }
    try {
      if (this.snap) restore(this.d.list, this.snap);
      applyHidden(stories(this.d.list).map((c) => c.li), new Set());
      applyHidden(this.otherEls, new Set());
    } catch { /* the page keeps whatever it has */ }
  }

  // ---- selection handlers (the rail's callbacks) ----
  private async update(patch: Partial<Selection>): Promise<void> {
    this.undo = null; this.note = null;
    this.selection = { ...this.selection, ...patch };
    await setSelection(this.d.fanId, this.selection).catch(() => undefined);
    await this.recompute();
  }
  setOrder = (id: string) => {
    if (!(ORDERS as readonly string[]).includes(id) || (id === "taste" && !this.tasteOn())) return;
    // The chosen order pressed again flips its direction (the person, 2026-10-07); another order starts in its own direction.
    // Random pressed again reshuffles instead (2026-11-10).
    if (id === this.selection.order) { if (id === "random") this.seed = newSeed(); else this.reversed = !this.reversed; this.undo = null; this.note = null; void this.recompute(); return; }
    this.reversed = false; void this.update({ order: id as Order });
  };
  setRange = (id: string) => { if ((RANGES as readonly string[]).includes(id)) void this.update({ range: id as Range }); };
  setFilter = (id: string, on: boolean) => { if (id in FILTER_LABELS) void this.update({ filters: { ...this.selection.filters, [id]: on } }); };
  setNewOnly = (on: boolean) => void this.update({ newOnly: on });
  setReleasesOnly = (on: boolean) => void this.update({ releasesOnly: on });
  setFan = (id: string | number, on: boolean) => {
    const n = Number(id); const off = new Set(this.selection.fansOff);
    if (on) off.delete(n); else off.add(n);
    void this.update({ fansOff: Array.from(off) });
  };
  setFansAll = (on: boolean) => {
    const off = on ? [] : (this.ranked?.fans ?? []).map((f) => f.id);
    void this.update({ fansOff: off, otherOff: !on });
  };
  setFanOnly = (id: string | number) => {
    const keep = Number(id);
    void this.update({ fansOff: (this.ranked?.fans ?? []).map((f) => f.id).filter((f) => f !== keep), otherOff: true });
  };
  setOther = (on: boolean) => void this.update({ otherOff: !on });
  reset = () => {
    this.abort?.abort();
    this.restoreOrder();
    this.scene?.reset();
    void this.update({ ...DEFAULT_SELECTION });
  };
  bandcampOrder = () => {
    this.restoreOrder();
    void this.update({ order: "newest" });
  };
  private restoreOrder(): void {
    if (this.snap) { try { restore(this.d.list, this.snap); } catch { /* keep */ } }
    this.reordered = false; this.snap = null; this.applied = { order: "newest", range: "24h", reversed: false }; this.reversed = false; this.note = null;
  }

  markAll = () => {
    const keys = Array.from(new Set(this.cards.map((c) => c.key)));
    const at = Math.floor((this.d.now ?? Date.now)() / 1000);
    // The person, 2026-11-20: seen and heard are one mark, on every device. The heard marks (which sync) wait out Undo.
    this.flushHeard();
    this.heldHeard = { keys, at, timer: setTimeout(() => this.flushHeard(), this.d.heardHoldMs ?? 30_000) };
    void markAllSeen(this.d.fanId, keys, at).then((previous) => {
      const n = keys.length;
      this.undo = { label: `${n} ${n === 1 ? "story" : "stories"} marked as seen`, previous };
      this.announce = this.undo.label;
      this.d.render();
    }).catch(() => undefined);
  };
  undoMarkAll = () => {
    const u = this.undo; this.undo = null;
    if (this.heldHeard) { clearTimeout(this.heldHeard.timer); this.heldHeard = null; }
    if (u) void replaceSeen(this.d.fanId, u.previous).then(() => { this.announce = "Undone"; this.d.render(); }).catch(() => undefined);
  };
  cancel = () => { this.abort?.abort(); };
  /** The player moved to another card: a card that was kept visible while it played may now hide. */
  playingChanged = () => { void this.recompute(); };
  rerank = () => { void this.recompute(true).then(() => { this.listsAtRebuild = this.ranked?.knownLists ?? 0; this.datesAtRebuild = this.ranked?.knownDates ?? 0; this.d.render(); }); };

  // ---- Rebuild ----
  rebuild = () => { void this.runRebuild(); };
  private async runRebuild(): Promise<void> {
    if (this.progress) return;
    this.undo = null; this.note = null;
    const ac = new AbortController(); this.abort = ac;
    const now = this.d.now ?? Date.now;
    const { order, range } = this.selection; const reversed = this.reversed;
    const until = Math.floor(now() / 1000) - RANGE_SECONDS[range];
    const days = RANGE_DAYS[range];
    this.progress = { label: "Scanning", done: 0, of: days, paused: false };
    this.d.onBusy?.(true);
    this.d.render();
    const walkFn = this.d.walk ?? defaultWalk;
    const loadFn = this.d.loadCards ?? defaultLoadCards;
    let walkStopped = "covered" as WalkStop; let loadStopped = "covered" as LoadStop; let tasteEnd = "done" as TasteEnd;
    // A holder, not a let: the closures below assign it and TypeScript would otherwise narrow it to null.
    // The curtain goes up at the press (fix 2026-09-10): the scan used to run for ten silent seconds before anything took the page.
    const curtain: { current: { update(text: string): void; hide(): void } | null } = { current: this.d.curtain?.(`Scanning · 0 of ${days} days`, this.cancel) ?? null };
    const result = await runRebuild({
      walk: async () => {
        const r = await walkFn({
          fanId: this.d.fanId, holder: this.d.holder, untilSeconds: until, daysAsked: days, newestOnPage: this.d.newestStoryDate, signal: ac.signal,
          onProgress: (p) => { this.progress = { label: p.paused ? "Waiting for Bandcamp" : "Scanning", done: Math.min(days, Math.floor(p.daysDone)), of: days, paused: p.paused }; curtain.current?.update(`${this.progress.label} · ${this.progress.done} of ${days} days`); this.d.render(); },
        });
        this.walkData = r.walk; this.d.info.absorbWalk(r.walk); walkStopped = r.stopped;
        return { stopped: r.stopped, inRange: r.inRange };
      },
      loadCards: async (wanted) => {
        const of = Math.min(wanted, SCHEDULER.renderCap);
        this.progress = { label: "Loading cards", done: 0, of, paused: false }; this.d.render();
        if (curtain.current) curtain.current.update(`Loading cards · 0 of ${of}`); else curtain.current = this.d.curtain?.(`Loading cards · 0 of ${of}`, this.cancel) ?? null;
        loadStopped = await loadFn({ list: this.d.list, wanted, cap: SCHEDULER.renderCap, signal: ac.signal, onProgress: (p) => { this.progress = { label: "Loading cards", done: p.loaded, of: p.wanted, paused: false }; curtain.current?.update(`Loading cards · ${p.loaded} of ${p.wanted}`); this.d.render(); } });
        curtain.current?.update("Reordering");
        return loadStopped;
      },
      matches: () => (this.snap ? matches(this.d.list, this.snap) : true),
      rank: async () => {
        // 026: the one place the scores are asked for. The line is rendered before the ask; a failure throws, so nothing is applied.
        if (order === "taste") {
          this.asking = true; this.announce = TASTE.asking; curtain.current?.update(TASTE.asking); this.d.render();
          const keys = Array.from(new Set(stories(this.d.list).map((c) => tasteKey({ key: c.key, albumId: this.d.info.albumIdOf(c.key) }))));
          let scores: ReadonlyMap<string, number> = new Map();
          tasteEnd = await this.d.taste!.load(keys, (m) => { scores = new Map(m); }, { signal: ac.signal }).catch((): TasteEnd => "away");
          this.asking = false;
          if (tasteEnd !== "done") throw new Error("taste");
          this.taste = scores;
        }
        return this.serialized(async () => {
        const current = snapshot(this.d.list);
        this.snap = this.snap ? [...this.snap, ...current.filter((el) => !this.snap!.includes(el))] : current;
        await this.compute();
        return { shown: this.ranked?.shown ?? 0, total: this.ranked?.total ?? 0 };
        });
      },
      apply: () => {
        if (!this.ranked) return;
        applyOrder(this.d.list, this.ranked.ordered, this.ranked.hidden);
        this.applyOthers();
        this.reordered = true; this.applied = { order, range, reversed, seed: this.seed }; this.listsAtRebuild = this.ranked.knownLists; this.datesAtRebuild = this.ranked.knownDates;
        if (order === "released") void this.askForDates();
      },
      scrollToReceipt: () => this.d.scrollToReceipt(),
    });
    curtain.current?.hide();
    this.progress = null; this.abort = null; this.asking = false;
    this.d.onBusy?.(false);
    if (!result.ok && tasteEnd !== "done") {
      // The list keeps the order it is in and the rail stays dirty: Rebuild feed is the way to try again.
      this.note = tasteEnd === "cancelled" ? "Scan cancelled" : TASTE.failed(tasteEnd); this.announce = this.note;
    } else if (!result.ok) {
      this.note = result.reason === "cancelled" ? "Scan cancelled" : result.reason === "rate-limited" ? "Bandcamp asked us to slow down; try again in a few minutes" : result.reason === "network" ? "Lost the connection; what was scanned is kept" : result.reason === "reset" ? "Bandcamp reset the order" : "Something went wrong; nothing was changed";
    } else {
      const notes: string[] = [];
      if (walkStopped === "end") notes.push("the feed ended before the range");
      if (loadStopped === "cap") notes.push(`Bandcamp's page holds ${SCHEDULER.renderCap} stories at most`);
      if (loadStopped === "stalled") notes.push("Bandcamp stopped loading");
      this.note = notes.length ? notes.join("; ") : null;
      this.announce = `Reordered by ${ORDER_DIRECTION_LABELS[order][reversed ? "reversed" : "forward"]}, ${result.shown} of ${result.total} stories`;
      // 026 AC-12: the share scored, by count only, for the live pass to read.
      if (order === "taste") debug(`taste: ${this.ranked?.scored ?? 0} of ${result.shown} shown scored`);
    }
    this.d.render();
  }

  /** The release-date order: one release task per card without a cached date, at the background priority; a track asks for its album when the page knows it. */
  private async askForDates(): Promise<void> {
    if (!this.d.enqueue) return;
    const seen = new Set<string>();
    for (const c of this.cards) {
      if (this.releaseDates.has(c.key)) continue;
      const albumId = c.type === "t" ? this.d.info.albumIdOf(c.key) : undefined;
      const task: Task = albumId ? { kind: "release", tralbumType: "a", tralbumId: albumId, bandId: c.bandId, priority: 2 } : { kind: "release", tralbumType: c.type, tralbumId: c.tralbumId, bandId: c.bandId, priority: 2 };
      const key = `${task.tralbumType}${task.tralbumId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      try { await this.d.enqueue(task); } catch { /* the queue is best effort */ }
    }
  }

  // ---- ranking ----
  private serialized<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.chain.then(fn, fn);
    this.chain = run.catch(() => undefined);
    return run;
  }

  /** Reads everything, then assigns cards and ranking together at the end. Only ever called through `serialized`. */
  private async compute(): Promise<void> {
    const s = this.selection;
    const cards = stories(this.d.list);
    if ((s.filters.notOwned || s.order === "following" || s.order === "similar") && !this.collectionLoaded) {
      const c = await (this.d.collection ?? readCollection)(this.d.fanId).catch(() => null);
      if (c) { this.owned = new Set(c.owned); this.followedFans = new Set(c.following); this.collectionLoaded = true; }
    }
    const keys = new Set<string>();
    for (const c of cards) {
      keys.add(c.key);
      const albumId = c.type === "t" ? this.d.info.albumIdOf(c.key) : undefined;
      if (albumId) keys.add(`a${albumId}`);
    }
    // Release dates only matter to the release-date order; a track's date is its own release's, else its album's.
    const dates = new Map<string, number>();
    if (s.order === "released" || this.applied.order === "released") {
      for (const c of cards) {
        const own = await getRelease(c.key).catch(() => null);
        const albumId = !own && c.type === "t" ? this.d.info.albumIdOf(c.key) : undefined;
        const viaAlbum = albumId ? await getRelease(`a${albumId}`).catch(() => null) : null;
        const r = own ?? viaAlbum;
        if (r && r.releaseDate > 0) dates.set(c.key, r.releaseDate);
      }
    }
    this.releaseDates = dates;
    const stored = await getCollectorsMany(Array.from(keys));
    const collectors = new Map<string, { fanIds: number[]; known: boolean }>();
    for (const [k, v] of stored) collectors.set(k, { fanIds: v.fanIds, known: true });
    const now = Math.floor((this.d.now ?? Date.now)() / 1000);
    // The range is Rebuild's: without one, nothing is hidden for being older than the range.
    const untilSeconds = this.reordered ? now - RANGE_SECONDS[this.applied.range] : 0;
    const playing = this.d.playing?.()?.current;
    if (s.order === "similar" || this.applied.order === "similar") {
      try { this.similar = await (this.d.similar ?? defaultSimilar)(cards.map((c) => c.key), this.d.fanId, (this.d.now ?? Date.now)()); } catch { this.similar = null; }
    }
    const similar = this.similar ? new Map(this.similar.order.map((k, i) => [k, i])) : undefined;
    const sceneOn = this.sceneOn();
    if (sceneOn) this.scene!.list(cards.map((c) => this.sceneKey(c.key)));
    const ranked = rank(cards, this.walkData.stories, s, { ...(sceneOn ? { scene: (k: string) => this.scene!.keeps(this.sceneKey(k)) } : {}), nowSeconds: now, untilSeconds, owned: this.owned, followedFans: this.followedFans, collectors, seen: this.seen, albumOf: (k) => this.d.info.albumIdOf(k), releaseDates: dates, ...(playing ? { playing } : {}), ...(similar ? { similar } : {}), ...(s.order === "taste" || this.applied.order === "taste" ? { taste: this.taste } : {}) }, { reversed: this.reversed, seed: this.seed });
    const cardLis = new Set(cards.map((c) => c.li));
    this.otherEls = Array.from(this.d.list.querySelectorAll<HTMLElement>(":scope > li.story:has(> .story-innards)")).filter((li) => !cardLis.has(li));
    this.cards = cards; this.ranked = ranked; this.others = Math.max(0, countStories(this.d.list) - cards.length);
  }

  /** Recompute and apply live: hidden always, order only when a rebuild is in effect. Coalesces bursts. */
  private recompute(reapplyOrder = false): Promise<void> {
    if (this.stopped) return Promise.resolve();
    if (this.pending) return this.chain.then(() => undefined);
    this.pending = true;
    return this.serialized(async () => {
      this.pending = false;
      try {
        await this.compute();
        if (!this.ranked || this.stopped) return;
        if (this.reordered && reapplyOrder) applyOrder(this.d.list, this.ranked.ordered, this.ranked.hidden);
        else applyHidden(this.cards.map((c) => c.li), this.ranked.hidden);
        this.applyOthers();
        this.d.render();
        debug(`ranked ${this.ranked.shown} of ${this.ranked.total}`);
      } catch (e) { debug(`recompute failed: ${(e as Error).name}: ${(e as Error).message}`); }
    });
  }

  // ---- props ----
  get dirty(): boolean {
    return this.selection.order !== this.applied.order || this.selection.range !== this.applied.range || this.reversed !== this.applied.reversed ||
      (this.selection.order === "random" && this.seed !== this.applied.seed);
  }
  private liveFiltersActive(): boolean {
    const s = this.selection;
    return s.filters.notOwned || s.filters.purchasable || s.filters.albumsOnly || s.fansOff.length > 0 || s.otherOff || s.newOnly || Boolean(s.releasesOnly) || (this.sceneOn() && this.scene!.active());
  }
  railProps(): FilterRailProps {
    const s = this.selection; const r = this.ranked;
    const seenCount = this.cards.filter((c) => heardWithAlbum((k) => this.seen[k] !== undefined, c.key, this.d.info.albumIdOf(c.key))).length;
    return {
      orders: ORDERS.filter((id) => id !== "taste" || this.tasteOn()).map((id) => ({ id, label: ORDER_LABELS[id], names: ORDER_ROW_NAMES[id], ...(id === "random" ? { shuffle: true } : {}) })), order: s.order, orderReversed: this.reversed,
      ranges: RANGES.map((id) => ({ id, label: RANGE_LABELS[id] })), range: s.range,
      // A switch's count is what the page shows with it on: the rows it cannot judge (a fan's activity, a band post) stay, so they
      // count; only New releases only hides them (live pass 2026-11-19: "Unheard only 9" beside "10 stories").
      filters: (Object.keys(FILTER_LABELS) as Array<keyof typeof FILTER_LABELS>).map((id) => ({ id, label: FILTER_LABELS[id], on: s.filters[id], count: (r?.counts[id] ?? this.cards.length) + this.others })),
      newOnly: s.newOnly, newCount: this.cards.length - seenCount + this.others, onNewOnly: this.setNewOnly,
      releasesOnly: Boolean(s.releasesOnly), releasesCount: r?.releases ?? 0, onReleasesOnly: this.setReleasesOnly,
      fans: r?.fans ?? [], otherFans: r?.otherFans ?? 0, otherCount: r?.otherCount ?? 0, otherOn: !s.otherOff,
      shown: (r?.shown ?? this.cards.length) + this.othersShown(), total: (r?.total ?? this.cards.length) + this.others,
      dirty: this.dirty,
      scanning: this.progress ? { label: this.progress.label, done: this.progress.done, of: this.progress.of } : undefined,
      onCancel: this.cancel,
      undo: this.undo ? { label: this.undo.label, onUndo: this.undoMarkAll } : undefined,
      onMarkAllSeen: this.markAll,
      announce: this.announce,
      onOrder: this.setOrder, onRange: this.setRange, onFilter: this.setFilter, onFan: this.setFan, onFansAll: this.setFansAll, onFanOnly: this.setFanOnly, onOther: this.setOther,
      onReset: this.reset, onApply: this.rebuild,
      ...(this.sceneOn() && this.scene!.group() ? { scenes: this.scene!.group()!, onScene: (id: string, on: boolean) => this.scene!.press(id, on) } : {}),
    };
  }
  receiptProps(): FeedReceiptProps | null {
    const s = this.selection; const r = this.ranked;
    if (this.progress) return { ...(this.asking ? { message: TASTE.asking } : {}), orderLabel: ORDER_LABELS[s.order].toLowerCase(), progress: { label: this.progress.label, done: this.progress.done, of: this.progress.of }, onCancel: this.cancel };
    // Duplicates hide in Bandcamp's own order too (2026-09-14), and the receipt says so even with nothing else on.
    if (!this.reordered && !this.liveFiltersActive() && !this.note && !r?.duplicates) return null;
    // Cards older than the range are not part of the count: "30 stories · 80 older hidden".
    const older = this.reordered ? (r?.olderHidden ?? 0) : 0;
    const filters = (Object.keys(FILTER_LABELS) as Array<keyof typeof FILTER_LABELS>).filter((k) => s.filters[k]).map((k) => FILTER_LABELS[k].toLowerCase());
    if (s.fansOff.length) filters.push(`${s.fansOff.length} ${s.fansOff.length === 1 ? "fan" : "fans"} hidden`);
    if (s.otherOff) filters.push("everyone else hidden");
    if (s.newOnly) filters.push("unheard only");
    if (s.releasesOnly) filters.push("new releases only");
    // 033 AC-9: the receipt says the counts already; the scenes add where.
    const where = this.sceneOn() ? this.scene!.where() : null;
    if (where) filters.push(where);
    const moreLists = this.applied.order === "following" && r && r.knownLists > this.listsAtRebuild;
    const moreDates = this.applied.order === "released" && r && r.knownDates > this.datesAtRebuild;
    const rerank = this.reordered && (moreLists || moreDates);
    // 026 AC-3: a list in taste order says how many of the cards it shows were scored, live with the filters.
    const scored = this.tasteApplied() && r ? (r.scored ? `${r.scored.toLocaleString()} of ${r.shown.toLocaleString()} scored` : TASTE.noneScored) : null;
    const note = [scored, this.note].filter(Boolean).join(" · ");
    return {
      orderLabel: this.reordered ? ORDER_DIRECTION_LABELS[this.applied.order][this.applied.reversed ? "reversed" : "forward"] : undefined,
      rangeLabel: this.reordered ? RANGE_LONG[this.applied.range] : undefined,
      filtersLabel: filters.length ? filters.join(", ") : undefined,
      shown: (r?.shown ?? 0) + this.othersShown(), total: (r?.total ?? 0) + this.others - older,
      olderHidden: older || undefined,
      duplicatesHidden: r?.duplicates || undefined,
      note: note || undefined,
      onRerank: rerank ? this.rerank : undefined,
      rerankLabel: r ? (this.applied.order === "released" ? `Re-rank (${r.knownDates} of ${r.knownDates + r.unknownDates} dates known)` : `Re-rank (${r.knownLists} of ${r.knownLists + r.unknownLists} lists known)`) : undefined,
      onReset: this.reordered ? this.bandcampOrder : undefined,
    };
  }
  /** 009 slice 0: the held-out score as the receipt's note. */
  /** 009 slice 0: the reason line for a story key under the Fans like you order, for the badge. */
  reasonFor(key: string): string | undefined {
    const r = this.similar?.reasons.get(key);
    if (!r || !this.reordered || this.applied.order !== "similar") return undefined;
    return `${r.neighbours} ${r.neighbours === 1 ? "fan" : "fans"} who own ${r.shared} of yours`;
  }
  /** For the popup and tests. */
  state() { return { reordered: this.reordered, dirty: this.dirty, scanning: this.progress !== null, shown: this.ranked?.shown ?? 0, total: this.ranked?.total ?? 0, defaultSelection: isDefaultSelection(this.selection) }; }
}
