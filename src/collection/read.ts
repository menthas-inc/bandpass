// Reading a fan's whole collection for sorting (013 AC-4, AC-5, AC-16). Walk-shaped, as 003's
// Rebuild and 008's Look up: one call at a time under the shared lease, each counted in the hour
// and spaced by the scheduler's interval, the shared backoff recorded on a 429 (the lease helper
// does all of that); only while the tab is visible and background fetching is on. Bandcamp's
// cursor is held in memory and never stored (it carries the fan's purchase time). The copy is
// written every five pages and at the end, so a page that goes keeps what landed.
import { SCHEDULER } from "../scheduler/config";
import type { CollectionPage, CollectionPageItem } from "../host/fan";
import type { Result } from "../host/http";
import type { GraphWrite } from "../recommend/pass";
import { mergeNewer, writeCopy, type CollectionCopy, type CollectionItem } from "./store";

export type ReadPlan =
  | { kind: "full"; auto: boolean; dropped?: true }
  | { kind: "refresh"; copy: CollectionCopy; auto: boolean }
  | { kind: "continue"; copy: CollectionCopy; cursor: string | null; auto: boolean }
  | { kind: "press" }
  /** A complete copy, the hour's auto reads spent: shown as it is, nothing asked. */
  | { kind: "none" };

/** What to do on arrival, or on the press (AC-4, AC-5). A falling count means the fan removed or hid something: read anew. */
export function planRead(copy: CollectionCopy | null, count: number | undefined, o: { autoFansInHour: number; pressed: boolean }): ReadPlan {
  const room = o.autoFansInHour < SCHEDULER.fanCollAutoFansPerHour;
  const auto = count !== undefined && count < SCHEDULER.fanCollAutoMax && room;
  const dropped = Boolean(copy && count !== undefined && count < copy.items.length);
  if (copy && !dropped) {
    // A refresh is one or two calls whatever the size, but it is still a read nobody pressed: it counts in the hour's fans (host-page review).
    if (copy.complete) return o.pressed || room ? { kind: "refresh", copy, auto: !o.pressed } : { kind: "none" };
    if (o.pressed || auto) return { kind: "continue", copy, cursor: null, auto: !o.pressed };
    return { kind: "press" };
  }
  if (o.pressed || auto) return { kind: "full", auto: !o.pressed, ...(dropped ? { dropped: true as const } : {}) };
  return { kind: "press" };
}

/** `changed`: Bandcamp's paging stopped making sense (the cursor did not move, or more pages than the count allows). */
export type ReadState = "done" | "stopped" | "failed" | "off" | "private" | "empty" | "error" | "changed";
export interface ReadOutcome { state: ReadState; items: CollectionPageItem[]; complete: boolean; /** Where "Read the rest" goes on from, this page only. */ cursor: string | null; viewerOwned: Set<string> }
export interface ReadProgress { read: number; of: number | undefined }
export interface ReadDeps {
  pageFanId: number;
  viewerId: number;
  /** The page fan's slug from the page's own path, for the recommendations' row; optional. */
  slug?: string;
  fetchPage(cursor: string | null): Promise<Result<CollectionPage>>;
  /** One request under the shared lease, paced and counted (`withLease`). */
  underLease<T>(fn: () => Promise<Result<T>>): Promise<Result<T>>;
  isVisible(): boolean;
  background(): boolean;
  signal?: AbortSignal;
  now(): number;
  sleep(ms: number): Promise<void>;
  owned(): Set<string>;
  recommendOn(): boolean;
  graphWrite(m: GraphWrite): void;
  onProgress(p: ReadProgress): void;
}

const WRITE_EVERY = 5;
/** A refresh that meets nothing it knew in this many pages keeps only what it read: the gap behind it is not guessed at. */
const REFRESH_PAGES = 3;
const dedupe = <T extends { key: string }>(list: T[]): T[] => { const seen = new Set<string>(); return list.filter((i) => (seen.has(i.key) ? false : (seen.add(i.key), true))); };

/** The recommendations' row for an opened fan: the newest hundred as the pass would keep them (012's fields), nothing more. */
function graphRow(d: ReadDeps, first: CollectionPageItem[], count: number | undefined): GraphWrite {
  const now = d.now();
  const newest = first.slice(0, SCHEDULER.fanPageCount);
  const owned = d.owned();
  return {
    viewerId: d.viewerId,
    fans: [{ fanId: d.pageFanId, ...(d.slug ? { slug: d.slug } : {}), fetchedAt: now, items: newest.map((i) => ({ key: i.key, month: i.month })), shared: newest.filter((i) => owned.has(i.key)).length, source: "opened", ...(count !== undefined ? { total: count } : {}) }],
    items: newest.map((i) => ({ key: i.key, type: i.type, id: i.id, bandId: i.bandId, artId: i.artId, title: i.title, artist: i.artist, supporters: Math.max(0, i.supporters), seenAt: now, ...(i.albumId ? { albumId: i.albumId } : {}), ...(i.labelId ? { labelId: i.labelId, labelName: i.labelName } : {}), ...(i.genreId ? { genreId: i.genreId } : {}) })),
  };
}

export async function readCollection(d: ReadDeps, plan: Exclude<ReadPlan, { kind: "press" } | { kind: "none" }>, count: number | undefined): Promise<ReadOutcome> {
  const prior: CollectionItem[] = plan.kind === "full" ? [] : plan.copy.items;
  const startAt = plan.kind === "full" ? d.now() : plan.copy.readAt;
  let cursor: string | null = plan.kind === "continue" ? plan.cursor : null;
  const fromTop = cursor === null;
  const read: CollectionPageItem[] = [];
  const viewerOwned = new Set<string>();
  let pages = 0, more = true, state: ReadState = "done";
  let refreshGap = false;
  // Never more pages than the count allows, with two to spare for purchases made while reading (host-page review: a cursor that stops moving must not loop).
  const maxPages = plan.kind === "refresh" ? REFRESH_PAGES : Math.ceil(Math.max(count ?? 0, prior.length) / SCHEDULER.fanCollPageSize) + 2;

  const assemble = (): CollectionPageItem[] => {
    if (plan.kind === "refresh") return refreshGap ? dedupe(read) : mergeNewer(prior, read).items as CollectionPageItem[];
    if (plan.kind === "continue" && !fromTop) return dedupe([...prior, ...read] as CollectionPageItem[]);
    return dedupe([...read, ...prior] as CollectionPageItem[]);
  };
  const complete = () => (plan.kind === "refresh" ? !refreshGap : !more);
  const save = async () => { await writeCopy(d.pageFanId, { v: 1, readAt: startAt, openedAt: d.now(), complete: complete(), count: count ?? assemble().length, items: assemble() }, d.now()); };

  while (more) {
    if (d.signal?.aborted) { state = "stopped"; break; }
    if (pages >= maxPages) {
      if (plan.kind === "refresh") { refreshGap = true; more = false; break; }
      state = "changed"; break;
    }
    if (!d.background()) { state = pages ? "stopped" : "off"; break; }
    if (!d.isVisible()) { await d.sleep(1_000); continue; }
    const r = await d.underLease(() => d.fetchPage(cursor));
    if (!r.ok) { state = "failed"; break; }
    const page = r.value;
    if (pages === 0 && fromTop) {
      if (page.error) return { state: "error", items: [], complete: false, cursor: null, viewerOwned };
      if (page.private) return { state: "private", items: [], complete: false, cursor: null, viewerOwned };
      if (!page.items.length && !page.more && !prior.length) return { state: "empty", items: [], complete: false, cursor: null, viewerOwned };
      if (d.recommendOn() && page.items.length) d.graphWrite(graphRow(d, page.items, count));
    }
    pages++;
    for (const k of page.viewerOwned) viewerOwned.add(k);
    const before = new Set(read.map((i) => i.key));
    read.push(...page.items.filter((i) => !before.has(i.key)));
    const stuck = page.more && (page.next === cursor || page.items.every((i) => before.has(i.key)));
    cursor = page.next;
    more = page.more && cursor !== null;
    if (stuck) { state = "changed"; break; }
    if (plan.kind === "refresh" && mergeNewer(prior, page.items).reachedKnown) more = false;
    d.onProgress({ read: assemble().length, of: count });
    if (more && pages % WRITE_EVERY === 0) await save();
  }
  if (state !== "off") await save();
  return { state, items: assemble(), complete: complete(), cursor: more ? cursor : null, viewerOwned };
}
