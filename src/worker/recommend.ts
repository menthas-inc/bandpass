// The recommendations hub in the service worker (009): the graph store's only writer, the
// snapshot builder, Generate through the offscreen document's model worker, the listen log fed
// by the player, and Forget. Holds nothing that must survive: the graph, the result and the
// cursor are in storage (BP-8). Never calls Bandcamp; the pass in the tab does (decisions.md).
import { sweepCopies } from "../collection/store";
import { browser } from "wxt/browser";
import { readCollection } from "../feed/collectionCache";
import { allCollectors, getCollectors } from "../feed/collectorsStore";
import { getRelease, releaseFacets } from "../feed/releaseCache";
import { readWalk } from "../feed/walkStore";
import { allBands } from "../recommend/bandStore";
import { GraphStore, type ListenRow } from "../recommend/graphStore";
import { LocalNote, clearLists, listNote, type LikeAnswer, type Liked } from "../sync/lists";
import { MAX_LIKE_BUYERS, ORIGIN, type SeedId } from "../sync/client";
import { variety } from "../recommend/model";
import { seedHeard } from "../feed/heardStore";
import { LIKE_LISTS, noteEngaged, readLikes, seedId, writeDiag, type LikeRecord } from "../recommend/stores";
import { MODEL_VERSION, noteBuild, noteImpressions } from "../recommend/metrics";
import { setRecommend } from "../storage/settings";
import { SCHEDULER } from "../scheduler/config";
import type { FeedToWorker, GenerateResultMessage, GenerateSettings, LikeSeed, SnapshotMessage, WorkerToFeed, WorkerToOffscreen, WorkerToPopup } from "../messages";
import * as z from "zod/mini";
import { RESEARCH_SERVICE } from "./research";

export interface HubDeps { /** 020: Like this asked of the Bandpass server for the connected fan (src/sync/lists.ts likeSource); null when the sync is not connected as this fan, and 019's walk runs. */ likeServer?(fanId: number, seeds: SeedId[], buyers?: number[]): Promise<Liked | null>; /** 015: Local's list for this fan: the laptop's (GET /api/recs) by default, the Bandpass server's for a connected fan (006, src/sync/lists.ts). */ fetchLocal?(fanId: number): Promise<unknown>; store(): Promise<GraphStore>; toOffscreen(m: WorkerToOffscreen): Promise<void>; broadcastFeeds(m: WorkerToFeed): void; broadcastPopups?(m: WorkerToPopup): void; now(): number; budgetBytes?: number; /** The byte sweep runs every this many fan writes (25). */ sweepEvery?: number }
interface PortOut { postMessage(m: unknown): void }
/** 2026-11-20: a tick names the track that sounds (an album card plays several), its album and length, and the seconds it has sounded. */
type Sounding = { trackId?: number; albumId?: number; duration?: number; played?: number };
export type TrackEvent = ({ kind: "tick"; key: string; position: number; origin?: string } & Sounding) | { kind: "seen"; key: string; fanId?: number; origin?: string; trackId?: number } | { kind: "ended"; key: string };

const Negatives = z.object({ writtenAt: z.number(), items: z.array(z.string()), fans: z.array(z.number()) });
const RESULT = (fanId: number) => `recommend:result:${fanId}`;
/** 019: Like this's list, under the `recommend:` prefix so Forget and the never-sync registry cover it. */
const LIKE = (fanId: number) => `recommend:like:${fanId}`;
type LikeRelease = { key: string; score: number; fans: number; bandId?: number; trackBuyers?: Array<[number, number]> };
const NEGATIVES = (fanId: number) => `recommend:negatives:${fanId}`;
const WEEK = 7 * 86_400_000;
/** 020 AC-11: of the server's 500, what the device keeps (019's 200). */
const LIKE_KEPT = 200;
/** 015: the laptop's recommendations as the service sends them (ml/local/recs.py predict): ids, a score and short reasons. */
const LocalRecsSchema = z.object({ items: z.array(z.object({ album_id: z.number().check(z.int(), z.positive()), band_id: z.nullable(z.optional(z.number().check(z.int(), z.positive()))), score: z.number(), reasons: z.array(z.string().check(z.maxLength(120))).check(z.maxLength(5)),
  /** 021: the server's list carries the album's own words; a card draws them when the graph has never seen the album. Text, drawn as text. */
  title: z.optional(z.string().check(z.maxLength(300))), artist: z.optional(z.nullable(z.string().check(z.maxLength(300)))), art_id: z.optional(z.nullable(z.number().check(z.int(), z.positive()))) })).check(z.maxLength(200)) });
const LOCAL_FAILED = "Local: the service did not answer";
export const fetchLaptopRecs = async (): Promise<unknown> => { const r = await fetch(`${RESEARCH_SERVICE}/api/recs`); if (!r.ok) throw new Error(`status ${r.status}`); return r.json(); };

function debug(message: string): void { if (import.meta.env.DEV) console.debug(`[bandpass] recommend: ${message}`); }

export class RecommendHub {
  private chain: Promise<unknown> = Promise.resolve();
  /** One build at a time, tagged (019): a Recs Build or a Like, each answering on its own channel. */
  private pending: { kind: "generate"; fanId: number; settings: GenerateSettings ; /** 010: the snapshot's band and label counts, for the record. */ bands?: number; labels?: number } | { kind: "like"; fanId: number; like: LikeSeed; /** 020: Use this browser instead, said on the record. */ source?: "browser" } | null = null;
  // The listen log's in-flight play: key, last position, and whether it crossed the seen mark.
  private playing: ({ key: string; position: number; seen: boolean; /** 012 */ origin?: string } & Sounding) | null = null;
  private writes = 0;

  constructor(private d: HubDeps) {}

  /** Serialises the hub's work; tests await it. */
  idle(): Promise<void> { return this.chain.then(() => undefined, () => undefined); }
  private run(fn: () => Promise<void>): void { this.chain = this.chain.then(fn, fn).catch((e) => debug(`failed: ${(e as Error).name}`)); }

  onFeed(port: PortOut, m: FeedToWorker): boolean {
    switch (m.type) {
      case "graphWrite": this.run(() => this.write(m)); return true;
      case "graphRead": this.run(() => this.read(port, m)); return true;
      case "generate": this.run(() => this.generate(m.fanId, m.settings, m.followedBands).catch((e) => { this.pending = null; this.d.broadcastFeeds({ type: "generateState", state: "failed", reason: `worker: ${(e as Error).name}` }); })); return true;
      case "like": this.run(() => this.like(m).catch((e) => { if (this.pending?.kind === "like") this.pending = null; this.d.broadcastFeeds({ type: "likeState", state: "failed", reason: `worker: ${(e as Error).name}` }); })); return true;
      case "cancelLike": this.run(async () => { if (this.pending?.kind !== "like") return; this.pending = null; await this.d.toOffscreen({ type: "model", command: "cancel" }); this.d.broadcastFeeds({ type: "likeState", state: "cancelled" }); }); return true;
      case "cancelGenerate": this.run(async () => { if (this.pending?.kind === "like") return; this.pending = null; await this.d.toOffscreen({ type: "model", command: "cancel" }); this.d.broadcastFeeds({ type: "generateState", state: "cancelled" }); }); return true;
      case "forget": this.run(() => this.forget()); return true;
      case "impressions": this.run(() => noteImpressions(m.fanId, m.rows, this.d.now())); return true;
      default: return false;
    }
  }
  /** The offscreen document reconnected (a worker restart or a reload): a Generate in flight is lost, and the tabs must not wait forever. */
  onOffscreenReset(): void { const p = this.pending; if (p) { this.pending = null; this.d.broadcastFeeds({ type: p.kind === "like" ? "likeState" : "generateState", state: "failed" }); } }
  onOffscreen(m: { type: string } & Record<string, unknown>): boolean {
    switch (m.type) {
      // A build's three steps (live pass 2026-11-19): reading what Bandpass holds, ranking (the model's own mark), saving the list.
      case "modelProgress": this.d.broadcastFeeds({ type: "generateState", state: "running", progress: { done: 1, of: 3 } }); return true;
      case "modelResult": this.run(() => this.finish(m.result as GenerateResultMessage)); return true;
      case "modelError": { const reason = typeof m.reason === "string" ? m.reason : undefined; this.run(async () => { const like = this.pending?.kind === "like"; this.pending = null; this.d.broadcastFeeds({ type: like ? "likeState" : "generateState", state: "failed", ...(reason !== undefined ? { reason } : {}) }); }); return true; }
      case "likeResult": this.run(() => this.finishLike(m.releases as LikeRelease[], m.graph as { fans: number; items: number })); return true;
      default: return false;
    }
  }

  /** 011: the heard record is seeded once per fan from the listen log's plays (every row crossed the seen mark); the store's flag keeps it once across restarts. */
  private seeded = new Set<number>();
  seedHeard(fanId: number): void {
    if (!Number.isInteger(fanId) || fanId <= 0 || this.seeded.has(fanId)) return;
    this.seeded.add(fanId);
    this.run(async () => { const s = await this.d.store(); const rows = await s.listens(0); await seedHeard(fanId, rows.map((r) => r.key), Math.floor(this.d.now() / 1000)); });
  }

  /** The player's events, in order; a row is written only for a play that crossed the seen mark. */
  track(ev: TrackEvent): void {
    const p = this.playing;
    const same = (e: { key: string; trackId?: number }) => p !== null && p.key === e.key && (e.trackId === undefined || p.trackId === undefined || p.trackId === e.trackId);
    const sounding = (e: Sounding): Sounding => ({ ...(e.trackId ? { trackId: e.trackId } : {}), ...(e.albumId ? { albumId: e.albumId } : {}), ...(e.duration ? { duration: e.duration } : {}), ...(e.played !== undefined ? { played: e.played } : {}) });
    if (ev.kind === "tick") {
      if (p && same(ev)) { Object.assign(p, { position: ev.position }, sounding(ev)); if (ev.origin) p.origin = ev.origin; return; }
      if (p?.seen) this.log(p, "skipped");
      this.playing = { key: ev.key, position: ev.position, seen: false, ...sounding(ev), ...(ev.origin ? { origin: ev.origin } : {}) };
      return;
    }
    if (ev.kind === "seen") {
      if (p && same(ev)) { p.seen = true; if (ev.origin) p.origin = ev.origin; } else this.playing = { key: ev.key, position: 0, seen: true, ...(ev.trackId ? { trackId: ev.trackId } : {}), ...(ev.origin ? { origin: ev.origin } : {}) };
      // A play past the seen mark is an engagement: its buyers join the graph at the pass's next tick (AC-3).
      if (ev.fanId !== undefined) this.run(() => noteEngaged(ev.fanId!, ev.key, this.d.now()).catch(() => undefined));
      return;
    }
    if (p && p.key === ev.key) { if (p.seen) this.log(p, "ended"); this.playing = null; }
  }
  /** Seconds are the seconds sounded when the player said so (a seek adds none), else the last position, as rows before 2026-11-20. */
  private log(p: NonNullable<RecommendHub["playing"]>, outcome: ListenRow["outcome"]): void {
    const row: ListenRow = { key: p.key, at: this.d.now(), seconds: Math.max(0, Math.round(p.played ?? p.position)), outcome, ...(p.origin ? { origin: p.origin } : {}),
      ...(p.trackId ? { track: p.trackId } : {}), ...(p.albumId ? { album: p.albumId } : {}), ...(p.duration ? { duration: Math.round(p.duration) } : {}) };
    this.run(async () => { const s = await this.d.store(); await s.putListen(row, { cap: SCHEDULER.listenCap, maxAgeMs: SCHEDULER.listenMaxAgeMs }); });
  }

  private async write(m0: Extract<FeedToWorker, { type: "graphWrite" }>): Promise<void> {
    // 013: the person's own collection reaches the graph through 012's weekly read only, never as another fan's row.
    const m = m0.viewerId !== undefined && m0.fans ? { ...m0, fans: m0.fans.filter((f) => f.fanId !== m0.viewerId) } : m0;
    const s = await this.d.store();
    if (m.items?.length) await s.putItems(m.items);
    for (const f of m.fans ?? []) await s.putFan(f);
    for (const f of m.follows ?? []) await s.putFollows(f);
    if (m.fanImages?.length) {
      // A photo id for a fan already in the graph: patched in place, nothing new written for fans the graph does not hold.
      const rows = await s.getFans(m.fanImages.map((f) => f.fanId));
      for (const row of rows) { const img = m.fanImages.find((f) => f.fanId === row.fanId)?.imageId; if (img && row.imageId !== img) await s.putFan({ ...row, imageId: img }); }
    }
    if (m.fetch) await s.putFetch(m.fetch.fanId, m.fetch.fetchedAt, m.fetch.state);
    if (m.fans?.length) {
      // The cap by a count, the byte sweep every twenty-fifth fan write: both scan the store, neither needs to run per fan.
      this.writes += m.fans.length;
      const { fans } = await s.counts();
      const capped = m.fanCap !== undefined && fans > m.fanCap ? await s.capFans(m.fanCap) : [];
      const every = this.d.sweepEvery ?? 25;
      const gone = this.writes >= every ? await s.sweep(this.d.budgetBytes ?? SCHEDULER.graphBudgetBytes) : [];
      if (this.writes >= every) this.writes = 0;
      if (capped.length || gone.length) debug(`evicted ${capped.length + gone.length} fans`);
    }
  }
  private async read(port: PortOut, m: Extract<FeedToWorker, { type: "graphRead" }>): Promise<void> {
    const s = await this.d.store();
    const out: WorkerToFeed = { type: "graph", requestId: m.requestId };
    if (m.kind === "fetchStates") out.fetchStates = await s.allFetches();
    else if (m.kind === "fans") out.fans = (await s.allFans()).map((f) => ({ fanId: f.fanId, shared: f.shared, fetchedAt: f.fetchedAt, source: f.source }));
    else if (m.kind === "bands") out.bands = await this.neighbourBands(s);
    else { const c = await s.counts(); out.counts = { ...c, bands: (await allBands(this.d.now())).size }; }
    try { port.postMessage(out); } catch { /* tab gone */ }
  }
  /** 010: the bands fans like you buy from, weighted by those fans' shared items; the pass asks their discographies after the fan pages. */
  private async neighbourBands(s: Awaited<ReturnType<HubDeps["store"]>>): Promise<Array<{ bandId: number; weight: number }>> {
    const fans = (await s.allFans()).filter((f) => f.shared > 0);
    const keys = new Set<string>(); for (const f of fans) for (const i of f.items) keys.add(i.key);
    const bandOf = new Map((await s.getItems([...keys])).map((i) => [i.key, i.bandId]));
    const weight = new Map<number, number>();
    for (const f of fans) { const seen = new Set<number>(); for (const i of f.items) { const b = bandOf.get(i.key); if (!b || seen.has(b)) continue; seen.add(b); weight.set(b, (weight.get(b) ?? 0) + f.shared); } }
    return [...weight].map(([bandId, w]) => ({ bandId, weight: w })).sort((a, b) => b.weight - a.weight || a.bandId - b.bandId).slice(0, 200);
  }
  private async negatives(fanId: number): Promise<{ items: string[]; fans: number[] }> {
    try { const p = Negatives.safeParse((await browser.storage.local.get(NEGATIVES(fanId)))[NEGATIVES(fanId)]); return p.success ? { items: p.data.items, fans: p.data.fans } : { items: [], fans: [] }; } catch { return { items: [], fans: [] }; }
  }
  /** The graph, 003's buyer lists, the person's collection and the negatives, as the model reads them. */
  private async snapshot(fanId: number, followedBands: number[] = []): Promise<SnapshotMessage> {
    const s = await this.d.store();
    const c = await readCollection(fanId, this.d.now());
    const fans = (await s.allFans()).map((f) => ({ fanId: f.fanId, ...(f.slug ? { slug: f.slug } : {}), items: f.items, ...(f.total !== undefined ? { total: f.total } : {}) }));
    // A seed's list goes whole (the walk starts there and normalises by its length); every other list, the feed's stories among them, only the buyers the graph holds a page for, with the full count beside it. The whole lists, up to a thousand buyers each over hundreds of stories, put the extension process out of memory (2026-09-14).
    const seeds = new Set([...(c?.owned ?? []), ...(c?.wishlisted ?? [])]);
    const paged = new Set(fans.map((f) => f.fanId));
    const buyers: Record<string, number[]> = {}; const buyerCounts: Record<string, number> = {};
    for (const [k, v] of await allCollectors(this.d.now())) { if (seeds.has(k)) { buyers[k] = v.fanIds; buyerCounts[k] = v.total || v.fanIds.length; } else { buyers[k] = v.fanIds.filter((id) => paged.has(id)); buyerCounts[k] = v.total || v.fanIds.length; } }
    const items: SnapshotMessage["items"] = {};
    // 012: the album, label and genre ride along; titles and artists only for the person's own items (the model reads them nowhere else).
    const own = new Set([...(c?.owned ?? []), ...(c?.wishlisted ?? [])]);
    for (const i of await s.allItems()) items[i.key] = { key: i.key, type: i.type, id: i.id, bandId: i.bandId, artId: i.artId, ...(own.has(i.key) ? { title: i.title, artist: i.artist } : {}), supporters: i.supporters, ...(i.releasedAt !== undefined ? { releasedAt: i.releasedAt } : {}), ...(i.albumId ? { albumId: i.albumId } : {}), ...(i.labelId ? { labelId: i.labelId } : {}), ...(i.genreId ? { genreId: i.genreId } : {}) };
    const follows: Record<string, number[]> = {}; for (const f of await s.allFollows()) follows[String(f.fanId)] = f.ids;
    // 010: the person's seller bands from the summary; label ids and tags for every cached release among the person's items and the candidates; the cached discographies; the page's followed bands.
    const bandIds: Record<string, number> = {}; for (const k of [...(c?.owned ?? []), ...(c?.wishlisted ?? [])]) { const b = c?.bandIds?.[k]; if (b) bandIds[k] = b; }
    const bands: NonNullable<SnapshotMessage["bands"]> = {};
    for (const [id, b] of await allBands(this.d.now())) bands[String(id)] = { id, name: b.name, kind: b.kind, releases: b.releases.map((r) => ({ key: `${r.type}${r.itemId}`, releasedAt: r.releasedAt })) };
    const facetKeys = new Set<string>([...(c?.owned ?? []), ...(c?.wishlisted ?? []), ...Object.keys(items), ...Object.values(bands).flatMap((b) => b.releases.map((r) => r.key))]);
    const labels: Record<string, number> = {}; const tags: Record<string, string[]> = {};
    for (const [k, f] of await releaseFacets([...facetKeys].slice(0, 20_000))) { if (f.labelId) labels[k] = f.labelId; if (f.tags) tags[k] = f.tags.slice(0, 20); }
    return { fanId, owned: c?.owned ?? [], purchasedAt: c?.purchasedAt ?? {}, wished: c?.wishlisted ?? [], followed: c?.following ?? [], negatives: await this.negatives(fanId), buyers, buyerCounts, fans, items, bandIds, labels, tags, bands, followedBands: followedBands.slice(0, 5_000), follows };
  }
  /** The listen log's look-forward: a week after a play, was the item wishlisted or bought? Once per row, no call. */
  private async lookForward(fanId: number, s: GraphStore): Promise<void> {
    const c = await readCollection(fanId, this.d.now()); if (!c) return;
    const owned = new Set(c.owned), wished = new Set(c.wishlisted); const now = this.d.now();
    for (const row of await s.listens(0)) {
      if (row.checkedAt !== undefined || now - row.at < WEEK) continue;
      await s.updateListen({ ...row, checkedAt: now, followed: owned.has(row.key) ? "purchase" : wished.has(row.key) ? "wishlist" : "none" });
    }
  }
  private async generate(fanId: number, settings: GenerateSettings, followedBands?: number[]): Promise<void> {
    if (this.pending?.kind === "like") { this.d.broadcastFeeds({ type: "generateState", state: "failed", reason: "like-running" }); return; }
    if (settings.what === "local") return this.generateLocal(fanId, settings);
    this.d.broadcastFeeds({ type: "generateState", state: "running", progress: { done: 0, of: 3 } });
    const s = await this.d.store();
    await this.lookForward(fanId, s).catch(() => undefined);
    const t0 = this.d.now();
    const snapshot = await this.snapshot(fanId, followedBands);
    const ids = Object.values(snapshot.buyers).reduce((n, l) => n + l.length, 0);
    const sizes = `${snapshot.fans.length} fans, ${Object.keys(snapshot.items).length} items, ${Object.keys(snapshot.buyers).length} lists holding ${ids} ids, ~${Math.round(JSON.stringify(snapshot).length / 1e6)} MB, built in ${this.d.now() - t0} ms`;
    debug(`snapshot: ${sizes}`);
    await writeDiag("sent to the offscreen document", sizes, this.d.now());
    this.pending = { kind: "generate", fanId, settings, bands: Object.keys(snapshot.bands ?? {}).length, labels: new Set(Object.values(snapshot.labels ?? {})).size };
    this.d.broadcastFeeds({ type: "generateState", state: "running", progress: { done: 1, of: 3 } });
    await this.d.toOffscreen({ type: "model", command: "generate", snapshot, settings, now: this.d.now(), seed: this.d.now() % 2_147_483_647 });
  }
  /** 006: the Local list's standing, carried from the fetch to the record it is written with. */
  private note: string | null = null;
  /** 021: the Local list's own words by key, for the cards the graph cannot name; set for the one `finish` that follows. */
  private words = new Map<string, { type: "a"; id: number; bandId: number; artId: number; title: string; artist: string; supporters: number }>();
  /** 015: Local runs no model here; the laptop's service has the list (development build only). A bad answer keeps the old list. */
  private async generateLocal(fanId: number, settings: GenerateSettings): Promise<void> {
    if (!import.meta.env.DEV) { this.d.broadcastFeeds({ type: "generateState", state: "failed", reason: LOCAL_FAILED }); return; }
    this.d.broadcastFeeds({ type: "generateState", state: "running" });
    let raw: unknown = null; let why = LOCAL_FAILED;
    try { raw = await (this.d.fetchLocal ?? fetchLaptopRecs)(fanId); } catch (e) { if (e instanceof LocalNote) why = e.message.slice(0, 200); }
    const parsed = LocalRecsSchema.safeParse(raw);
    if (!parsed.success) {
      // A list of another shape is dropped and the old one stays; the line that says so holds a count, never its words (BP-6).
      if (raw !== null) debug(`local list refused: ${parsed.error.issues.length} issues`);
      this.d.broadcastFeeds({ type: "generateState", state: "failed", reason: why }); return;
    }
    this.pending = { kind: "generate", fanId, settings };
    this.note = listNote(raw, this.d.now());
    this.words = new Map(parsed.data.items.flatMap((i) => (i.title && i.band_id ? [[`a${i.album_id}`, { type: "a" as const, id: i.album_id, bandId: i.band_id, artId: i.art_id ?? 0, title: i.title.slice(0, 200), artist: (i.artist ?? "").slice(0, 200), supporters: 0 }]] : [])));
    try {
      await this.finish({
        releases: parsed.data.items.map((i) => ({ key: `a${i.album_id}`, score: i.score, neighbours: 0, shared: 0, ...(i.band_id ? { bandId: i.band_id } : {}), reason: { form: "local" as const, text: i.reasons[0] || "from your local model" } })),
        fans: [], score: null, graph: { fans: 0, items: 0 },
      });
    } finally { this.words = new Map(); }   // another list never borrows these
  }
  /** 019: Find similar. The tab resolved the link and read what it needed; the snapshot is the Build's, unchanged (the tech-lead review). */
  private async like(m: Extract<FeedToWorker, { type: "like" }>): Promise<void> {
    // 020 AC-12: the server's list for a connected fan, and nothing of 019's then (no model, no pending build, AC-19).
    // A page that sent keys chose the server: it gets the server's list or a reason, never the browser's walk in its place (AC-14).
    if (m.source !== "browser" && m.seeds?.length) return this.likeFromServer(m);
    const { fanId, like } = m;
    if (this.pending?.kind === "generate") { this.d.broadcastFeeds({ type: "likeState", state: "refused", reason: "build-running" }); return; }
    const snapshot = await this.snapshot(fanId);
    this.pending = { kind: "like", fanId, like, ...(m.source ? { source: m.source } : {}) };
    this.d.broadcastFeeds({ type: "likeState", state: "running" });
    await this.d.toOffscreen({ type: "model", command: "like", snapshot, like, now: this.d.now() });
  }
  /** 019: the Like list in the Recs entry's shape (reached fans as neighbours, a walk reason), so the tab draws it with the same code; no Build record. */
  private async finishLike(list: LikeRelease[], graph: { fans: number; items: number }): Promise<void> {
    const p = this.pending; if (!p || p.kind !== "like") return;
    this.pending = null;
    // AC-13: a walk that reached nothing keeps the previous list.
    if (!list.length) { this.d.broadcastFeeds({ type: "likeState", state: "failed", reason: "empty" }); return; }
    const { itemOf } = await this.catalogue(p.fanId, list);
    const releases = await Promise.all(list.map(async (r) => {
      const e = { key: r.key, score: r.score, neighbours: r.fans, shared: 0, ...(r.bandId ? { bandId: r.bandId } : {}), reason: { form: "walk" as const, fans: r.fans }, ...(r.trackBuyers ? { trackBuyers: r.trackBuyers } : {}) };
      const item = await itemOf(e);
      return item ? { ...e, item } : e;
    }));
    await this.keepLike(p.fanId, { v: 1 as const, builtAt: this.d.now(), seed: p.like, ...(p.source ? { source: p.source } : {}), graph, releases });
  }
  /** The kept record, one per seed, newest first: the same for the browser's list and the server's (020). */
  private async keepLike(fanId: number, record: LikeRecord, seed?: string): Promise<void> {
    try { await browser.storage.local.set({ [LIKE(fanId)]: [record, ...(await readLikes(fanId)).filter((r) => seedId(r.seed) !== seedId(record.seed))].slice(0, LIKE_LISTS) }); } catch (e) { debug(`like write failed: ${(e as Error).name}`); }
    this.d.broadcastFeeds({ type: "likeState", state: "done", ...(seed !== undefined ? { seed } : {}) });
  }
  /** 020: a thin first answer, held until the page has read the buyer list and asks again (AC-9). Memory only (BP-8): lost with the worker, and the page's own timer then says the server did not answer. */
  private held: { fanId: number; seed: string; answer: LikeAnswer } | null = null;
  /**
   * 020: the server's list. Every state names the seed, so only the tab that asked acts on it, and every failure is a code for the
   * page's own sentences (AC-14), never the server's words. A `like` carrying `buyers` is the second and last ask of a thin
   * seed: its list, or the first answer's when it has none, did not come, or the buyer list could not be read.
   */
  private async likeFromServer(m: Extract<FeedToWorker, { type: "like" }>): Promise<void> {
    const id = seedId(m.like);
    const say = (state: "running" | "done" | "failed", reason?: string) => this.d.broadcastFeeds({ type: "likeState", state, ...(reason ? { reason } : {}), seed: id });
    // One answer is held at a time; another seed's ask neither takes it nor drops it.
    const mine = this.held?.fanId === m.fanId && this.held.seed === id;
    const held = mine ? this.held!.answer : null; if (mine) this.held = null;
    const last = m.buyers !== undefined; const buyers = (m.buyers ?? []).filter((b) => b > 0).slice(0, MAX_LIKE_BUYERS);
    let answer: LikeAnswer;
    if (last && !buyers.length && held) answer = held;
    else {
      say("running");
      // The sync gone since the page looked (a disconnect), or a build with no server: said, not walked around.
      const r = this.d.likeServer ? await this.d.likeServer(m.fanId, m.seeds!.map((k): SeedId => [k[0] as "a" | "t", Number(k.slice(1))]), buyers.length ? buyers : undefined) : null;
      if (r === null) { say("failed", "not-connected"); return; }
      if (r.ok && (r.data.items.length || !held)) answer = r.data;
      else if (held && (r.ok || held.items.length)) answer = held;
      else { say("failed", r.ok ? "empty" : r.why); return; }
    }
    if (answer.thin && !last) { this.held = { fanId: m.fanId, seed: id, answer }; say("running", "thin"); return; }
    if (!answer.items.length) { say("failed", "empty"); return; }
    const releases = await this.cut(m.fanId, m.like, answer);
    // AC-11: nothing left once the person's own and hidden are out: said, and the previous list stays.
    if (!releases.length) { say("failed", "all-yours"); return; }
    await this.keepLike(m.fanId, { v: 1 as const, builtAt: this.d.now(), seed: m.like, source: "server", nightAt: answer.built_at * 1000, ...(ORIGIN.test(answer.version) ? { version: answer.version } : {}), graph: { fans: answer.looked, items: releases.length }, releases }, id);
  }
  /** 020 AC-11, in this order: the seed's own band or label out (AC-8); what the person owns and hid out; three a band and three a label a page; 200 kept. Each entry's card fields are the answer's own: no store read. */
  private async cut(fanId: number, like: LikeSeed, a: LikeAnswer): Promise<LikeRecord["releases"]> {
    const c = await readCollection(fanId, this.d.now());
    const out = new Set([...(c?.owned ?? []), ...(await this.negatives(fanId)).items]);
    const own = (i: LikeAnswer["items"][number]) => (like.kind === "band" ? i.band === like.bandId : like.kind === "label" ? i.label === like.bandId || i.band === like.bandId : false);
    // A release with no band cannot be asked of Bandcamp, so its card could neither load nor play: left out.
    // A set walk carries no scores, only an order: each item's place stands in for one.
    const kept = a.items.map((i, rank) => ({ score: i.score ?? 1 / (rank + 1), band: i.band ?? 0, label: i.label ?? 0, i })).filter(({ i }) => i.band && !own(i) && !out.has(`${i.type}${i.id}`)).sort((x, y) => y.score - x.score);
    return variety(kept, LIKE_KEPT).map(({ i, score }) => ({
      key: `${i.type}${i.id}`, score, neighbours: i.k ?? 0, shared: 0, bandId: i.band!, reason: i.k ? { form: "bought" as const, fans: i.k, of: a.looked } : { form: "bought" as const },
      item: { type: i.type, id: i.id, bandId: i.band!, artId: i.art ?? 0, title: i.title.slice(0, 200), artist: (i.artist ?? "").slice(0, 200), supporters: i.fans, ...(i.released !== undefined ? { releasedAt: i.released * 1000 } : {}) },
    }));
  }
  /** A card's catalogue fields: the graph's item store, else the feed's release cache, the walk store, a buyer list's band (shared by the Recs result and the Like list, 019). */
  private async catalogue(fanId: number, list: ReadonlyArray<{ key: string; via?: string }>) {
    const s = await this.d.store();
    const items = new Map((await s.getItems([...list.map((r) => r.key), ...list.flatMap((r) => (r.via ? [r.via] : []))])).map((i) => [i.key, i]));
    // Else the walk store (003's reduced stories: ids and art, no titles): enough for the block to ask the release and draw the card once it lands.
    const walked = new Map<string, { bandId: number; artId: number; type: "a" | "t"; id: number }>();
    try { for (const w of (await readWalk(fanId)).stories) if (!walked.has(w.key)) walked.set(w.key, { bandId: w.bandId, artId: w.artId, type: w.itemType, id: w.itemId }); } catch { /* none */ }
    const itemOf = async (r: { key: string; via?: string; bandId?: number }) => {
      const i = items.get(r.key);
      // 012: an album never seen as an item is drawn by one of its tracks: its band, art and artist; the feed asks for its title and tracks.
      const v = !i && r.via ? items.get(r.via) : undefined;
      if (v) return { type: "a" as const, id: Number(r.key.slice(1)) || 0, bandId: v.bandId, artId: v.artId, title: "", artist: v.artist, supporters: Math.max(v.supporters, (await getCollectors(r.key, this.d.now()).catch(() => null))?.total ?? 0) };
      // The larger of the item store's count (a fan page's, often 0) and the buyer list's total (usability run 2, 2026-09-14).
      const supporters = (await getCollectors(r.key, this.d.now()).catch(() => null))?.total ?? 0;
      if (i) return { type: i.type, id: i.id, bandId: i.bandId, artId: i.artId, title: i.title, artist: i.artist, supporters: Math.max(i.supporters, supporters), ...(i.source ? { source: i.source } : {}), ...(i.releasedAt !== undefined ? { releasedAt: i.releasedAt } : {}) };
      const rel = await getRelease(r.key, this.d.now()).catch(() => null);
      if (rel) return { type: rel.type, id: rel.id, bandId: rel.bandId, artId: rel.artId, title: rel.title, artist: rel.artist, supporters };
      const w = walked.get(r.key);
      if (w) return { type: w.type, id: w.id, bandId: w.bandId, artId: w.artId, title: "", artist: "", supporters };
      // Else the buyer list itself, when it kept the item's band: ids alone, and the feed asks for the release.
      const c = await getCollectors(r.key, this.d.now()).catch(() => null);
      // A band id of 0 is none: Bandcamp answers a release call with it "band_id required" (014 review).
      // 015: else the band the list itself named (Local's albums carry theirs).
      const bandId = c?.bandId || r.bandId;
      if (bandId) return { type: r.key[0] as "a" | "t", id: Number(r.key.slice(1)) || 0, bandId, artId: 0, title: "", artist: "", supporters };
      return undefined;
    };
    return { items, itemOf };
  }
  private async finish(result: GenerateResultMessage): Promise<void> {
    const p = this.pending; if (!p || p.kind !== "generate") return;
    this.pending = null;
    this.d.broadcastFeeds({ type: "generateState", state: "running", progress: { done: 2, of: 3 } });
    debug(`result received: ${result.releases.length} releases, ${result.fans.length} fans`);
    await writeDiag("result received by the worker", `${result.releases.length} releases, ${result.fans.length} fans`, this.d.now());
    const s = await this.d.store();
    const fans = await s.allFans();
    const extendedAt = fans.reduce((m, f) => Math.max(m, f.fetchedAt), 0) || this.d.now();
    // A card's catalogue fields: the graph's item store, else the feed's release cache (the feed's own items are the whole universe until fan pages land).
    const lists = [...result.releases, ...(result.newToMe ?? [])];
    const { items, itemOf } = await this.catalogue(p.fanId, lists);
    // 012: a band or label reason's name from the graph's rows (the model carries ids only); the band store for a label known by its discography.
    const bandNames = new Map<number, string>(); for (const [id, b] of await allBands(this.d.now())) if (b.name) bandNames.set(id, b.name);
    const named = (r: (typeof result.releases)[number]): (typeof result.releases)[number] => {
      const why = r.reason; if (!why || (why.form !== "band" && why.form !== "label") || why.name) return r;
      const row = items.get(r.key) ?? (r.via ? items.get(r.via) : undefined);
      const name = why.form === "band" ? row?.artist || (r.bandId ? bandNames.get(r.bandId) : "") || "" : row?.labelName || (row?.labelId ? bandNames.get(row.labelId) : "") || "";
      return { ...r, reason: name ? { ...why, name: name.slice(0, 120) } : { form: "walk", fans: r.neighbours } };
    };
    const resolve = (list: typeof result.releases) => Promise.all(list.map(named).map(async ({ via, ...r }) => {
      const own = await itemOf({ ...r, ...(via ? { via } : {}) });
      const w = this.words.get(r.key);
      // The graph's row wins where it has the words; the list's own fill a row that has none, or stand in for no row at all.
      const item = own ? (w && !own.title ? { ...own, title: w.title, artist: own.artist || w.artist, artId: own.artId || w.artId } : own) : w;
      return item ? { ...r, item } : r;
    }));
    const releases = await resolve(result.releases);
    const newToMe = result.newToMe ? await resolve(result.newToMe) : undefined;
    // A person card plays their known purchases: the catalogue of each fan's page items, from the item store.
    const fanRows = new Map((await s.getFans(result.fans.map((f) => f.fanId))).map((r) => [r.fanId, r]));
    const fanItems = await Promise.all(result.fans.map(async (f) => {
      const rows = await s.getItems(f.items.slice(0, 20));
      const img = fanRows.get(f.fanId)?.imageId;
      return { ...f, ...(img ? { imageId: img } : {}), items: rows.map((i) => ({ key: i.key, type: i.type, id: i.id, bandId: i.bandId, artId: i.artId, title: i.title, artist: i.artist })) };
    }));
    const listCount = (await allCollectors(this.d.now())).size;
    const generatedAt = this.d.now();
    const note = p.settings.what === "local" ? this.note : null; this.note = null;
    const record = { v: 3 as const, generatedAt, ...(note ? { note } : {}), settings: p.settings, graph: { fans: result.graph.fans, items: result.graph.items, lists: listCount, extendedAt, bands: p.bands, labels: p.labels }, score: result.score, releases, ...(newToMe ? { newToMe } : {}), fans: fanItems };
    try { await browser.storage.local.set({ [RESULT(p.fanId)]: record }); } catch (e) { debug(`result write failed: ${(e as Error).name}`); }
    // 014 AC-1: the Build log, keyed by the record's own time so impressions join to it.
    if (p.settings.what !== "fans") await noteBuild(p.fanId, { at: generatedAt, version: MODEL_VERSION, what: p.settings.what, list: result.releases.map((r) => r.key), ...(result.newToMe ? { newToMe: result.newToMe.map((r) => r.key) } : {}), slots: result.slots ?? [] });
    this.d.broadcastFeeds({ type: "generateState", state: "done" });
  }
  /** 013 AC-15: at worker start, fan collection copies older than thirty days go, whether or not their fan is opened again. */
  async start(): Promise<void> { const t = this.d.now(); const n = await sweepCopies(t); debug(`collection sweep: ${n} removed in ${this.d.now() - t} ms`); }
  /** Forget (AC-5): the graph, every `recommend:` key and the rate-limit events; says what it freed. */
  private async forget(): Promise<void> {
    this.pending = null;
    const s = await this.d.store();
    let bytes = await s.bytes().catch(() => 0);
    await clearLists();   // 006: the Local list and scene scores kept from the server are this feature's too
    // The switches go off first, so a pass in flight is cancelled by its own settings subscription before the stores empty.
    try { await setRecommend({ on: false, explore: "normal" }); } catch { /* settings gone */ }
    try {
      const all = await browser.storage.local.get(null);
      // The buyer lists too: the pass is what filled them (security review 2026-09-10 night; AC-5 promises every key of the feature).
      // 011: the heard record, seeded from the listen log, goes with it (security review 2026-10-14); its seed flag too, so nothing is re-seeded from an empty log.
      const keys = Object.keys(all).filter((k) => k.startsWith("recommend:") || k.startsWith("collectors:") || k.startsWith("band:") || k.startsWith("heard:") || k.startsWith("metrics:") || k.startsWith("fancoll:") || k === "ratelimit" || k === "pass");
      for (const k of keys) bytes += k.length + JSON.stringify(all[k] ?? null).length;
      if (keys.length) await browser.storage.local.remove(keys);
    } catch (e) { debug(`forget keys failed: ${(e as Error).name}`); }
    await s.forget();
    this.d.broadcastFeeds({ type: "forgotten", bytes });
    this.d.broadcastPopups?.({ type: "forgotten", bytes });
  }
}
