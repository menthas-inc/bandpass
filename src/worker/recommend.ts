// The recommendations hub in the service worker (009): the For you list read from the Bandpass server (023), Like this asked
// of the same server and answered to the tab that asked, with nothing kept (020; 027: the browser's own walk, its graph and
// their writers are gone, and so is the stored list), the listen log fed by the
// player, the graph's one-time cleanup, and Forget. Holds nothing that must survive (BP-8). Never calls Bandcamp.
import { sweepCopies } from "../collection/store";
import { browser } from "wxt/browser";
import { readCollection } from "../feed/collectionCache";
import { getCollectors } from "../feed/collectorsStore";
import { getRelease } from "../feed/releaseCache";
import { readWalk } from "../feed/walkStore";
import { GraphStore, type ListenRow } from "../recommend/graphStore";
import { LocalNote, NOT_CONNECTED, clearLists, listNote, type LikeAnswer, type Liked } from "../sync/lists";
import { MAX_LIKE_BUYERS, type SeedId } from "../sync/client";
import { fuse, variety } from "../recommend/model";
import { tasteOrder } from "../taste/client";
import type { TasteScores } from "./taste";
import { seedHeard } from "../feed/heardStore";
import { MODEL_VERSION, noteBuild, noteImpressions } from "../recommend/metrics";
import { readResult } from "../recommend/stores";
import { setRecommend } from "../storage/settings";
import { SCHEDULER } from "../scheduler/config";
import type { FeedToWorker, GenerateSettings, LikeOrder, LikeSeed, ReleaseEntry, WorkerToFeed, WorkerToPopup } from "../messages";
import * as z from "zod/mini";

export interface HubDeps { /** 020: Like this asked of the Bandpass server for the connected fan (src/sync/lists.ts likeSource); null when the sync is not connected as this fan, absent in a build with no server: the ask then fails as not connected. */ likeServer?(fanId: number, seeds: SeedId[], buyers?: number[], engine?: "walk" | "near"): Promise<Liked | null>; /** 023: the For you list for this fan, from the Bandpass server (src/sync/lists.ts recsSource); absent in a build with no server, and the list then fails as not connected. */ fetchLocal?(fanId: number): Promise<unknown>; /** 027 AC-14: the fan's taste scores for a Like this list's keys, through 026's relay and its one map (src/worker/taste.ts `scores`); absent in a test or a build with no relay, and an order that needs it then cannot answer. */ taste?(keys: string[]): Promise<TasteScores>; /** The listen log's database (it was the graph's, and keeps the name). */ store(): Promise<GraphStore>; broadcastFeeds(m: WorkerToFeed): void; broadcastPopups?(m: WorkerToPopup): void; now(): number }
interface PortOut { postMessage(m: unknown): void }
/** 2026-11-20: a tick names the track that sounds (an album card plays several), its album and length, and the seconds it has sounded. */
type Sounding = { trackId?: number; albumId?: number; duration?: number; played?: number };
export type TrackEvent = ({ kind: "tick"; key: string; position: number; origin?: string } & Sounding) | { kind: "seen"; key: string; origin?: string; trackId?: number } | { kind: "ended"; key: string };

const Negatives = z.object({ writtenAt: z.number(), items: z.array(z.string()), fans: z.array(z.number()) });
const RESULT = (fanId: number) => `recommend:result:${fanId}`;
const NEGATIVES = (fanId: number) => `recommend:negatives:${fanId}`;
const GRAPH_CLEARED = "recommend:graph-cleared";
/** 020 AC-11: of the server's 500, what the device keeps (019's 200). */
const LIKE_KEPT = 200;
/** 027: how many answers the worker's memory holds. */
const HOLD = 3;
/** To one tab's port; a tab that is gone hears nothing. */
function post(port: PortOut, m: WorkerToFeed): void { try { port.postMessage(m); } catch { /* tab gone */ } }
/** 015: the nightly list as the server sends it (ml/local/recs.py predict): ids, a score and short reasons. */
/** 025 AC-18: an item with an album is the album (its `track_id`, if any, is the album's lead track, not read here); one with a track and no album is a track sold on its own. One with neither is no item. */
const LocalRecsSchema = z.object({ items: z.array(z.object({ album_id: z.optional(z.nullable(z.number().check(z.int(), z.positive()))), track_id: z.optional(z.nullable(z.number().check(z.int(), z.positive()))), band_id: z.nullable(z.optional(z.number().check(z.int(), z.positive()))), score: z.number(), reasons: z.array(z.string().check(z.maxLength(120))).check(z.maxLength(5)),
  /** 021: the server's list carries the album's own words; a card draws them when the graph has never seen the album. Text, drawn as text. */
  title: z.optional(z.string().check(z.maxLength(300))), artist: z.optional(z.nullable(z.string().check(z.maxLength(300)))), art_id: z.optional(z.nullable(z.number().check(z.int(), z.positive()))) }).check(z.refine((i) => Boolean(i.album_id || i.track_id)))).check(z.maxLength(200)) });
const LIST_FAILED = "The list could not be read";
/** 023 tweak: a quiet check a fan a minute at most. The server meters the list's reads a fan, and Refresh list spends the same meter (security review 2026-12-03). */
const CHECK_EVERY_MS = 60_000;
/** 025 AC-18: an item with an album is the album; one with a track and no album is a track sold on its own, keyed `t<id>`. */
type LocalItem = z.infer<typeof LocalRecsSchema>["items"][number];
const localId = (i: LocalItem) => (i.album_id ? { type: "a" as const, id: i.album_id } : { type: "t" as const, id: i.track_id! });
const localKey = (i: LocalItem) => { const x = localId(i); return `${x.type}${x.id}`; };

function debug(message: string): void { if (import.meta.env.DEV) console.debug(`[bandpass] recommend: ${message}`); }

export class RecommendHub {
  private chain: Promise<unknown> = Promise.resolve();
  /** 027: asks of the Bandpass server wait on a queue of their own, one at a time: on the hub's one chain a five-second ask would sit in front of a play's listen row, which is only in memory until it is written. */
  private asks: Promise<unknown> = Promise.resolve();
  /** 023 tweak: the quiet checks wait on a queue of their own. The list's read has no timeout of its own (a list may be large), so one that never
      answers must hold up neither a Like this ask nor a play's listen row (security review 2026-12-03). */
  private looks: Promise<unknown> = Promise.resolve();
  private lookedAt = new Map<number, number>();
  // The listen log's in-flight play: key, last position, and whether it crossed the seen mark.
  private playing: ({ key: string; position: number; seen: boolean; /** 012 */ origin?: string } & Sounding) | null = null;

  constructor(private d: HubDeps) {}

  /** Serialises the hub's work; tests await it. */
  idle(): Promise<void> { return Promise.all([this.chain, this.asks, this.looks]).then(() => undefined, () => undefined); }
  private run(fn: () => Promise<void>): void { this.chain = this.chain.then(fn, fn).catch((e) => debug(`failed: ${(e as Error).name}`)); }

  onFeed(port: PortOut, m: FeedToWorker): boolean {
    switch (m.type) {
      case "recsCheck": { const look = () => this.check(port, m.fanId).catch(() => undefined); this.looks = this.looks.then(look, look); return true; }
      case "generate": this.run(() => this.generate(m.fanId, m.settings).catch((e) => { this.d.broadcastFeeds({ type: "generateState", state: "failed", reason: `${LIST_FAILED} · worker: ${(e as Error).name}` }); })); return true;
      case "like": { const ask = () => this.likeFromServer(port, m).catch((e) => { post(port, { type: "likeState", state: "failed", reason: `worker: ${(e as Error).name}`, id: m.id }); }); this.asks = this.asks.then(ask, ask); return true; }
      case "forget": this.run(() => this.forget()); return true;
      case "impressions": this.run(() => noteImpressions(m.fanId, m.rows, this.d.now())); return true;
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

  private async negatives(fanId: number): Promise<{ items: string[]; fans: number[] }> {
    try { const p = Negatives.safeParse((await browser.storage.local.get(NEGATIVES(fanId)))[NEGATIVES(fanId)]); return p.success ? { items: p.data.items, fans: p.data.fans } : { items: [], fans: [] }; } catch { return { items: [], fans: [] }; }
  }
  /**
   * 023: For you. The one list is the server's nightly one for this fan (src/sync/lists.ts); no model runs here, in any build.
   * A build with no server, a list of another shape or a source that fails keeps the old list and says why.
   */
  private async generate(fanId: number, settings: GenerateSettings): Promise<void> {
    this.d.broadcastFeeds({ type: "generateState", state: "running" });
    let raw: unknown = null; let why = LIST_FAILED;
    try { if (!this.d.fetchLocal) throw new LocalNote(NOT_CONNECTED); raw = await this.d.fetchLocal(fanId); } catch (e) { if (e instanceof LocalNote) why = e.message.slice(0, 200); }
    const parsed = LocalRecsSchema.safeParse(raw);
    if (!parsed.success) {
      // A list of another shape is dropped and the old one stays; the line that says so holds a count, never its words (BP-6).
      if (raw !== null) debug(`list refused: ${parsed.error.issues.length} issues`);
      this.d.broadcastFeeds({ type: "generateState", state: "failed", reason: why }); return;
    }
    // 025 AC-18: a track sold on its own is its own item, keyed `t<id>`, with its own band, words and art.
    const idOf = localId; const keyOf = localKey;
    const list = parsed.data.items.map((i) => ({ key: keyOf(i), score: i.score, neighbours: 0, shared: 0, ...(i.band_id ? { bandId: i.band_id } : {}), reason: { form: "local" as const, text: i.reasons[0] || "from your list" } }));
    // 021: the list's own words by key, for the cards this browser cannot name.
    const words = new Map(parsed.data.items.flatMap((i) => (i.title && i.band_id ? [[keyOf(i), { ...idOf(i), bandId: i.band_id, artId: i.art_id ?? 0, title: i.title.slice(0, 200), artist: (i.artist ?? "").slice(0, 200), supporters: 0 }] as const] : [])));
    const { itemOf } = await this.catalogue(fanId);
    const releases = await Promise.all(list.map(async (r) => {
      const own = await itemOf(r); const w = words.get(r.key);
      // What this browser holds wins where it has the words (027 AC-5: the release cache, since the graph is gone); the list's own fill a row that has none, or stand in for no row at all.
      const item = own ? (w && !own.title ? { ...own, title: w.title, artist: own.artist || w.artist, artId: own.artId || w.artId } : own) : w;
      return item ? { ...r, item } : r;
    }));
    const generatedAt = this.d.now(); const note = listNote(raw, generatedAt);
    try { await browser.storage.local.set({ [RESULT(fanId)]: { v: 3 as const, generatedAt, ...(note ? { note } : {}), settings, releases } }); } catch (e) { debug(`result write failed: ${(e as Error).name}`); }
    // 014 AC-1: the Build log, keyed by the record's own time so impressions join to it. 023: the server's order, no random slot.
    await noteBuild(fanId, { at: generatedAt, version: MODEL_VERSION, what: "local", list: list.map((r) => r.key), slots: [] });
    this.d.broadcastFeeds({ type: "generateState", state: "done" });
  }
  /**
   * 023 tweak (2026-12-03, the person's "Say a newer one is ready"): the For you tab drew a kept list and asks whether the server has a newer one.
   * One read of the server's list, through the same source as Refresh list (a conditional GET: a list that has not changed costs no body, and one
   * that has is kept by the source for the Refresh that follows). The kept record, the Build log and every other tab are left alone, and the answer
   * goes to the tab that asked. Newer is "another list": the items, in order. When it cannot tell (the server away, not connected, a list of another
   * shape) it says nothing; with nothing kept it asks nobody, since the tab reads the list itself then. A minute at least lies between two checks
   * a fan: inside it a tab drawn again hears nothing new and keeps what it was told.
   */
  private async check(port: PortOut, fanId: number): Promise<void> {
    if (!this.d.fetchLocal) return;
    const kept = await readResult(fanId);
    if (!kept) return;
    const last = this.lookedAt.get(fanId);
    if (last !== undefined && this.d.now() - last < CHECK_EVERY_MS) return;
    this.lookedAt.set(fanId, this.d.now());
    const parsed = LocalRecsSchema.safeParse(await this.d.fetchLocal(fanId));
    if (!parsed.success) return;
    post(port, { type: "recsNewer", newer: parsed.data.items.map(localKey).join() !== kept.releases.map((r) => r.key).join() });
  }
  /** 020: a thin first answer, held until the page has read the buyer list and asks again (AC-9). Memory only (BP-8): lost with the worker, and the page's own timer then says the server did not answer. */
  private held: { fanId: number; seeds: string; answer: LikeAnswer } | null = null;
  /** 027 AC-6: the last three answers a list was cut from, by fan and the keys asked by. A cache and nothing more, so a Back moments later draws at once: memory only, gone with the worker, and a miss is an ask. */
  private hold: Array<{ fanId: number; seeds: string; answer: LikeAnswer }> = [];
  /**
   * 020, 027: a list from the server, to the tab that asked and to no other; nothing of it is written anywhere (AC-6). Every state
   * and the list name the list's id, and every failure is a code for the page's own sentences (AC-14), never the server's words.
   * A `like` carrying `buyers` is the second and last ask of a thin seed: its list, or the first answer's when it has none, did
   * not come, or the buyer list could not be read.
   */
  private async likeFromServer(port: PortOut, m: Extract<FeedToWorker, { type: "like" }>): Promise<void> {
    const say = (state: "running" | "failed", reason?: string) => post(port, { type: "likeState", state, ...(reason ? { reason } : {}), id: m.id });
    // 027 slice C: the engine is part of what was asked, so of what is held: a walk held never answers a Nearby ask, nor the other way.
    const engine = m.engine ?? "walk";
    const seeds = `${engine}:${m.seeds.join(",")}`; const same = (h: { fanId: number; seeds: string }) => h.fanId === m.fanId && h.seeds === seeds;
    // One thin answer is held at a time; another seed's ask neither takes it nor drops it.
    const mine = this.held !== null && same(this.held);
    const held = mine ? this.held!.answer : null; if (mine) this.held = null;
    const last = m.buyers !== undefined; const buyers = (m.buyers ?? []).filter((b) => b > 0).slice(0, MAX_LIKE_BUYERS);
    const kept = last ? undefined : this.hold.find(same)?.answer;
    let answer: LikeAnswer;
    if (kept) answer = kept;
    else if (last && !buyers.length && held) answer = held;
    else {
      say("running");
      // The sync gone since the page looked (a disconnect), or a build with no server: said, not walked around.
      const r = this.d.likeServer ? await this.d.likeServer(m.fanId, m.seeds.map((k): SeedId => [k[0] as "a" | "t", Number(k.slice(1))]), engine === "near" || !buyers.length ? undefined : buyers, engine) : null;
      if (r === null) { say("failed", "not-connected"); return; }
      if (r.ok && (r.data.items.length || !held)) answer = r.data;
      else if (held && (r.ok || held.items.length)) answer = held;
      else { say("failed", r.ok ? "empty" : r.why); return; }
    }
    // Nearby albums reads no buyers: a thin flag on its answer means nothing, and a seed with no row is its own sentence.
    if (engine === "walk" && answer.thin && !last && !kept) { this.held = { fanId: m.fanId, seeds, answer }; say("running", "thin"); return; }
    if (!answer.items.length) { say("failed", engine === "near" ? "near-seed" : "empty"); return; }
    this.hold = [{ fanId: m.fanId, seeds, answer }, ...this.hold.filter((h) => !same(h))].slice(0, HOLD);
    const { releases, ...how } = await this.cut(m.fanId, m.like, answer, m.order ?? "list", m.reversed === true, engine);
    // AC-11: nothing left once the person's own and hidden are out: said.
    if (!releases.length) { say("failed", "all-yours"); return; }
    post(port, { type: "likeList", id: m.id, releases, ...(answer.seed ? { seed: answer.seed } : {}), builtAt: this.d.now(), nightAt: answer.built_at * 1000, engine, ...how });
  }
  /** 020 AC-11, in this order: the seed's own band or label out (AC-8); what the person owns and hid out; the order (027 AC-14); three a band and three a label a page; 200 kept. Each entry's card fields are the answer's own: no store read.
      The order is applied to everything kept, before the variety rule and the 200: both depend on it, so a sort of the cut list would keep the engine's top 200 and its pages. List order is the engine's. Your taste is the
      fan's score, unscored last in the engine's order, and it alone reverses. Blended is the two fused by rank. An order that reads the taste asks the relay once for the kept keys; when it cannot answer, the list is the
      engine's and says why. */
  private async cut(fanId: number, like: LikeSeed, a: LikeAnswer, order: LikeOrder, reversed: boolean, engine: "walk" | "near" = "walk"): Promise<{ releases: ReleaseEntry[]; order: LikeOrder; reversed?: true; scored?: number; of?: number; tasteWhy?: Extract<TasteScores, { ok: false }>["why"] }> {
    const c = await readCollection(fanId, this.d.now());
    const out = new Set([...(c?.owned ?? []), ...(await this.negatives(fanId)).items]);
    const own = (i: LikeAnswer["items"][number]) => (like.kind === "band" ? i.band === like.bandId : like.kind === "label" ? i.label === like.bandId || i.band === like.bandId : false);
    // A release with no band cannot be asked of Bandcamp, so its card could neither load nor play: left out.
    // A set walk carries no scores, only an order: each item's place stands in for one.
    const kept = a.items.map((i, rank) => { const score = i.score ?? 1 / (rank + 1); return { score, given: score, band: i.band ?? 0, label: i.label ?? 0, i }; }).filter(({ i }) => i.band && !own(i) && !out.has(`${i.type}${i.id}`)).sort((x, y) => y.score - x.score);
    const keyOf = (x: (typeof kept)[number]) => `${x.i.type}${x.i.id}`;
    let ordered = kept; let how: Omit<Awaited<ReturnType<RecommendHub["cut"]>>, "releases"> = { order: "list" };
    if (order !== "list" && kept.length) {
      const t: TasteScores = this.d.taste ? await this.d.taste(kept.map(keyOf)).catch((): TasteScores => ({ ok: false, why: "away" })) : { ok: false, why: "not-connected" };
      if (!t.ok) how = { order: "list", tasteWhy: t.why };
      else {
        const flip = order === "taste" && reversed;
        const byTaste = tasteOrder(kept, keyOf, t.scores, flip);
        const scored = kept.filter((x) => t.scores.has(keyOf(x))).length;
        // The variety rule fills a page by score: in an order that is not the engine's, an item's place stands in for one, as a set walk's does.
        ordered = (order === "taste" ? byTaste : fuse(kept, byTaste.slice(0, scored))).map((x, place) => ({ ...x, score: 1 / (place + 1) }));
        how = { order, ...(flip ? { reversed: true as const } : {}), scored, of: kept.length };
      }
    }
    const releases = variety(ordered, LIKE_KEPT).map(({ i, given }): ReleaseEntry => ({
      key: `${i.type}${i.id}`, score: given, neighbours: i.k ?? 0, shared: 0, bandId: i.band!, reason: engine === "near" ? { form: "near" as const } : i.k ? { form: "bought" as const, fans: i.k, of: a.looked } : { form: "bought" as const },
      item: { type: i.type, id: i.id, bandId: i.band!, artId: i.art ?? 0, title: i.title.slice(0, 200), artist: (i.artist ?? "").slice(0, 200), supporters: i.fans, ...(i.released !== undefined ? { releasedAt: i.released * 1000 } : {}) },
    }));
    return { releases, ...how };
  }
  /** A For you card's catalogue fields from what this browser holds (027 AC-5): the feed's release cache, else the walk store, else a buyer list's band or the list's own. */
  private async catalogue(fanId: number) {
    // The walk store (003's reduced stories: ids and art, no titles): enough for the block to ask the release and draw the card once it lands.
    const walked = new Map<string, { bandId: number; artId: number; type: "a" | "t"; id: number }>();
    try { for (const w of (await readWalk(fanId)).stories) if (!walked.has(w.key)) walked.set(w.key, { bandId: w.bandId, artId: w.artId, type: w.itemType, id: w.itemId }); } catch { /* none */ }
    const itemOf = async (r: { key: string; bandId?: number }) => {
      // The buyer list's total, when one was read: the count a card shows (usability run 2, 2026-09-14).
      const c = await getCollectors(r.key, this.d.now()).catch(() => null);
      const supporters = c?.total ?? 0;
      const rel = await getRelease(r.key, this.d.now()).catch(() => null);
      if (rel) return { type: rel.type, id: rel.id, bandId: rel.bandId, artId: rel.artId, title: rel.title, artist: rel.artist, supporters };
      const w = walked.get(r.key);
      if (w) return { type: w.type, id: w.id, bandId: w.bandId, artId: w.artId, title: "", artist: "", supporters };
      // Else the buyer list itself, when it kept the item's band: ids alone, and the feed asks for the release.
      // A band id of 0 is none: Bandcamp answers a release call with it "band_id required" (014 review).
      // 015: else the band the list itself named (Local's albums carry theirs).
      const bandId = c?.bandId || r.bandId;
      if (bandId) return { type: r.key[0] as "a" | "t", id: Number(r.key.slice(1)) || 0, bandId, artId: 0, title: "", artist: "", supporters };
      return undefined;
    };
    return { itemOf };
  }
  /** 013 AC-15: at worker start, fan collection copies older than thirty days go, whether or not their fan is opened again. */
  async start(): Promise<void> {
    const t = this.d.now(); const n = await sweepCopies(t); debug(`collection sweep: ${n} removed in ${this.d.now() - t} ms`);
    await this.clearGraph().catch((e) => debug(`graph cleanup failed, tried again at the next start: ${(e as Error).name}`));
  }
  /** 027 AC-3: once, one-way. The graph's four stores, then the keys only strings name (the pass's cursor, driver and lease, the model's stage marker, the lists kept before 027); the mark is written last, so a run that failed is run again. */
  private async clearGraph(): Promise<void> {
    if ((await browser.storage.local.get(GRAPH_CLEARED))[GRAPH_CLEARED] !== undefined) return;
    await (await this.d.store()).clearGraph();
    const old = Object.keys(await browser.storage.local.get(null)).filter((k) => k.startsWith("recommend:pass:") || k.startsWith("recommend:like:") || k === "recommend:driver" || k === "pass" || k === "diag:model");
    if (old.length) await browser.storage.local.remove(old);
    await browser.storage.local.set({ [GRAPH_CLEARED]: this.d.now() });
  }
  /** Forget (AC-5): the listen log, every `recommend:` key and the rate-limit events; says what it freed. */
  private async forget(): Promise<void> {
    this.hold = []; this.held = null;
    const s = await this.d.store();
    let bytes = await s.bytes().catch(() => 0);
    await clearLists();   // 006: the Local list and scene scores kept from the server are this feature's too
    // The switch goes off first, so nothing of the feature is drawn or asked while the stores empty.
    try { await setRecommend({ on: false }); } catch { /* settings gone */ }
    try {
      const all = await browser.storage.local.get(null);
      // The buyer lists too (security review 2026-09-10 night; AC-5 promises every key of the feature).
      // 011: the heard record, seeded from the listen log, goes with it (security review 2026-10-14); its seed flag too, so nothing is re-seeded from an empty log.
      const keys = Object.keys(all).filter((k) => k.startsWith("recommend:") || k.startsWith("collectors:") || k.startsWith("band:") || k.startsWith("heard:") || k.startsWith("metrics:") || k.startsWith("fancoll:") || k === "ratelimit");
      for (const k of keys) bytes += k.length + JSON.stringify(all[k] ?? null).length;
      if (keys.length) await browser.storage.local.remove(keys);
    } catch (e) { debug(`forget keys failed: ${(e as Error).name}`); }
    await s.forget();
    this.d.broadcastFeeds({ type: "forgotten", bytes });
    this.d.broadcastPopups?.({ type: "forgotten", bytes });
  }
}
