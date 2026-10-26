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
import { seedHeard } from "../feed/heardStore";
import { noteEngaged, writeDiag } from "../recommend/stores";
import { MODEL_VERSION, noteBuild, noteImpressions } from "../recommend/metrics";
import { setRecommend } from "../storage/settings";
import { SCHEDULER } from "../scheduler/config";
import type { FeedToWorker, GenerateResultMessage, GenerateSettings, SnapshotMessage, WorkerToFeed, WorkerToOffscreen, WorkerToPopup } from "../messages";
import * as z from "zod/mini";
import { RESEARCH_SERVICE } from "./research";

export interface HubDeps { /** 015: the laptop's list (GET /api/recs); the development build's default asks the research service. */ fetchLocal?(): Promise<unknown>; store(): Promise<GraphStore>; toOffscreen(m: WorkerToOffscreen): Promise<void>; broadcastFeeds(m: WorkerToFeed): void; broadcastPopups?(m: WorkerToPopup): void; now(): number; budgetBytes?: number; /** The byte sweep runs every this many fan writes (25). */ sweepEvery?: number }
interface PortOut { postMessage(m: unknown): void }
export type TrackEvent = { kind: "tick"; key: string; position: number; origin?: string } | { kind: "seen"; key: string; fanId?: number; origin?: string } | { kind: "ended"; key: string };

const Negatives = z.object({ writtenAt: z.number(), items: z.array(z.string()), fans: z.array(z.number()) });
const RESULT = (fanId: number) => `recommend:result:${fanId}`;
const NEGATIVES = (fanId: number) => `recommend:negatives:${fanId}`;
const WEEK = 7 * 86_400_000;
/** 015: the laptop's recommendations as the service sends them (ml/local/recs.py predict): ids, a score and short reasons. */
const LocalRecsSchema = z.object({ items: z.array(z.object({ album_id: z.number().check(z.int(), z.positive()), band_id: z.nullable(z.optional(z.number().check(z.int(), z.positive()))), score: z.number(), reasons: z.array(z.string().check(z.maxLength(120))).check(z.maxLength(5)) })).check(z.maxLength(200)) });
const LOCAL_FAILED = "Local: the service did not answer";
const fetchLocalDefault = async (): Promise<unknown> => { const r = await fetch(`${RESEARCH_SERVICE}/api/recs`); if (!r.ok) throw new Error(`status ${r.status}`); return r.json(); };

function debug(message: string): void { if (import.meta.env.DEV) console.debug(`[bandpass] recommend: ${message}`); }

export class RecommendHub {
  private chain: Promise<unknown> = Promise.resolve();
  private pending: { fanId: number; settings: GenerateSettings ; /** 010: the snapshot's band and label counts, for the record. */ bands?: number; labels?: number } | null = null;
  // The listen log's in-flight play: key, last position, and whether it crossed the seen mark.
  private playing: { key: string; position: number; seen: boolean; /** 012 */ origin?: string } | null = null;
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
      case "cancelGenerate": this.run(async () => { this.pending = null; await this.d.toOffscreen({ type: "model", command: "cancel" }); this.d.broadcastFeeds({ type: "generateState", state: "cancelled" }); }); return true;
      case "forget": this.run(() => this.forget()); return true;
      case "impressions": this.run(() => noteImpressions(m.fanId, m.rows, this.d.now())); return true;
      default: return false;
    }
  }
  /** The offscreen document reconnected (a worker restart or a reload): a Generate in flight is lost, and the tabs must not wait forever. */
  onOffscreenReset(): void { if (this.pending) { this.pending = null; this.d.broadcastFeeds({ type: "generateState", state: "failed" }); } }
  onOffscreen(m: { type: string } & Record<string, unknown>): boolean {
    switch (m.type) {
      case "modelProgress": this.d.broadcastFeeds({ type: "generateState", state: "running", progress: { done: m.done as number, of: m.of as number } }); return true;
      case "modelResult": this.run(() => this.finish(m.result as GenerateResultMessage)); return true;
      case "modelError": { const reason = typeof m.reason === "string" ? m.reason : undefined; this.run(async () => { this.pending = null; this.d.broadcastFeeds({ type: "generateState", state: "failed", ...(reason !== undefined ? { reason } : {}) }); }); return true; }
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
    if (ev.kind === "tick") {
      if (p && p.key === ev.key) { p.position = ev.position; if (ev.origin) p.origin = ev.origin; return; }
      if (p?.seen) this.log(p.key, p.position, "skipped", p.origin);
      this.playing = { key: ev.key, position: ev.position, seen: false, ...(ev.origin ? { origin: ev.origin } : {}) };
      return;
    }
    if (ev.kind === "seen") {
      if (p && p.key === ev.key) { p.seen = true; if (ev.origin) p.origin = ev.origin; } else this.playing = { key: ev.key, position: 0, seen: true, ...(ev.origin ? { origin: ev.origin } : {}) };
      // A play past the seen mark is an engagement: its buyers join the graph at the pass's next tick (AC-3).
      if (ev.fanId !== undefined) this.run(() => noteEngaged(ev.fanId!, ev.key, this.d.now()).catch(() => undefined));
      return;
    }
    if (p && p.key === ev.key) { if (p.seen) this.log(p.key, p.position, "ended", p.origin); this.playing = null; }
  }
  private log(key: string, seconds: number, outcome: ListenRow["outcome"], origin?: string): void {
    const row: ListenRow = { key, at: this.d.now(), seconds: Math.max(0, Math.round(seconds)), outcome, ...(origin ? { origin } : {}) };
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
    if (settings.what === "local") return this.generateLocal(fanId, settings);
    const s = await this.d.store();
    await this.lookForward(fanId, s).catch(() => undefined);
    const t0 = this.d.now();
    const snapshot = await this.snapshot(fanId, followedBands);
    const ids = Object.values(snapshot.buyers).reduce((n, l) => n + l.length, 0);
    const sizes = `${snapshot.fans.length} fans, ${Object.keys(snapshot.items).length} items, ${Object.keys(snapshot.buyers).length} lists holding ${ids} ids, ~${Math.round(JSON.stringify(snapshot).length / 1e6)} MB, built in ${this.d.now() - t0} ms`;
    debug(`snapshot: ${sizes}`);
    await writeDiag("sent to the offscreen document", sizes, this.d.now());
    this.pending = { fanId, settings, bands: Object.keys(snapshot.bands ?? {}).length, labels: new Set(Object.values(snapshot.labels ?? {})).size };
    this.d.broadcastFeeds({ type: "generateState", state: "running" });
    await this.d.toOffscreen({ type: "model", command: "generate", snapshot, settings, now: this.d.now(), seed: this.d.now() % 2_147_483_647 });
  }
  /** 015: Local runs no model here; the laptop's service has the list (development build only). A bad answer keeps the old list. */
  private async generateLocal(fanId: number, settings: GenerateSettings): Promise<void> {
    if (!import.meta.env.DEV) { this.d.broadcastFeeds({ type: "generateState", state: "failed", reason: LOCAL_FAILED }); return; }
    this.d.broadcastFeeds({ type: "generateState", state: "running" });
    const parsed = LocalRecsSchema.safeParse(await (this.d.fetchLocal ?? fetchLocalDefault)().catch(() => null));
    if (!parsed.success) { this.d.broadcastFeeds({ type: "generateState", state: "failed", reason: LOCAL_FAILED }); return; }
    this.pending = { fanId, settings };
    await this.finish({
      releases: parsed.data.items.map((i) => ({ key: `a${i.album_id}`, score: i.score, neighbours: 0, shared: 0, ...(i.band_id ? { bandId: i.band_id } : {}), reason: { form: "local" as const, text: i.reasons[0] || "from your local model" } })),
      fans: [], score: null, graph: { fans: 0, items: 0 },
    });
  }
  private async finish(result: GenerateResultMessage): Promise<void> {
    const p = this.pending; if (!p) return;
    this.pending = null;
    debug(`result received: ${result.releases.length} releases, ${result.fans.length} fans`);
    await writeDiag("result received by the worker", `${result.releases.length} releases, ${result.fans.length} fans`, this.d.now());
    const s = await this.d.store();
    const fans = await s.allFans();
    const extendedAt = fans.reduce((m, f) => Math.max(m, f.fetchedAt), 0) || this.d.now();
    // A card's catalogue fields: the graph's item store, else the feed's release cache (the feed's own items are the whole universe until fan pages land).
    const lists = [...result.releases, ...(result.newToMe ?? [])];
    const items = new Map((await s.getItems([...lists.map((r) => r.key), ...lists.flatMap((r) => (r.via ? [r.via] : []))])).map((i) => [i.key, i]));
    // 012: a band or label reason's name from the graph's rows (the model carries ids only); the band store for a label known by its discography.
    const bandNames = new Map<number, string>(); for (const [id, b] of await allBands(this.d.now())) if (b.name) bandNames.set(id, b.name);
    const named = (r: (typeof result.releases)[number]): (typeof result.releases)[number] => {
      const why = r.reason; if (!why || (why.form !== "band" && why.form !== "label") || why.name) return r;
      const row = items.get(r.key) ?? (r.via ? items.get(r.via) : undefined);
      const name = why.form === "band" ? row?.artist || (r.bandId ? bandNames.get(r.bandId) : "") || "" : row?.labelName || (row?.labelId ? bandNames.get(row.labelId) : "") || "";
      return { ...r, reason: name ? { ...why, name: name.slice(0, 120) } : { form: "walk", fans: r.neighbours } };
    };
    // Else the walk store (003's reduced stories: ids and art, no titles): enough for the block to ask the release and draw the card once it lands.
    const walked = new Map<string, { bandId: number; artId: number; type: "a" | "t"; id: number }>();
    try { for (const w of (await readWalk(p.fanId)).stories) if (!walked.has(w.key)) walked.set(w.key, { bandId: w.bandId, artId: w.artId, type: w.itemType, id: w.itemId }); } catch { /* none */ }
    const resolve = (list: typeof result.releases) => Promise.all(list.map(named).map(async ({ via, ...r }) => {
      const i = items.get(r.key);
      // 012: an album never seen as an item is drawn by one of its tracks: its band, art and artist; the feed asks for its title and tracks.
      const v = !i && via ? items.get(via) : undefined;
      if (v) return { ...r, item: { type: "a" as const, id: Number(r.key.slice(1)) || 0, bandId: v.bandId, artId: v.artId, title: "", artist: v.artist, supporters: Math.max(v.supporters, (await getCollectors(r.key, this.d.now()).catch(() => null))?.total ?? 0) } };
      // The larger of the item store's count (a fan page's, often 0) and the buyer list's total (usability run 2, 2026-09-14).
      const supporters = (await getCollectors(r.key, this.d.now()).catch(() => null))?.total ?? 0;
      if (i) return { ...r, item: { type: i.type, id: i.id, bandId: i.bandId, artId: i.artId, title: i.title, artist: i.artist, supporters: Math.max(i.supporters, supporters), ...(i.source ? { source: i.source } : {}), ...(i.releasedAt !== undefined ? { releasedAt: i.releasedAt } : {}) } };
      const rel = await getRelease(r.key, this.d.now()).catch(() => null);
      if (rel) return { ...r, item: { type: rel.type, id: rel.id, bandId: rel.bandId, artId: rel.artId, title: rel.title, artist: rel.artist, supporters } };
      const w = walked.get(r.key);
      if (w) return { ...r, item: { type: w.type, id: w.id, bandId: w.bandId, artId: w.artId, title: "", artist: "", supporters } };
      // Else the buyer list itself, when it kept the item's band: ids alone, and the feed asks for the release.
      const c = await getCollectors(r.key, this.d.now()).catch(() => null);
      // A band id of 0 is none: Bandcamp answers a release call with it "band_id required" (014 review).
      // 015: else the band the list itself named (Local's albums carry theirs).
      const bandId = c?.bandId || r.bandId;
      if (bandId) return { ...r, item: { type: r.key[0] as "a" | "t", id: Number(r.key.slice(1)) || 0, bandId, artId: 0, title: "", artist: "", supporters } };
      return r;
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
    const record = { v: 3 as const, generatedAt, settings: p.settings, graph: { fans: result.graph.fans, items: result.graph.items, lists: listCount, extendedAt, bands: p.bands, labels: p.labels }, score: result.score, releases, ...(newToMe ? { newToMe } : {}), fans: fanItems };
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
