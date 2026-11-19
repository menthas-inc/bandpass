// The seed read (019 AC-12): before a Like build, a seed the graph barely knows has its buyers read, one call at a
// time under the shared lease, twenty fans at most, fresh ones skipped, written as `like` fans with their true shared count.
import { describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { likeLease, readForSeed, type LikeReadDeps } from "./likeRead";
import { emptyState } from "../scheduler/queue";
import { writeState } from "../scheduler/store";
import type { Result } from "../host/http";
import type { FanPage } from "../host/fan";
import type { GraphWrite } from "./pass";

const NOW = 1_762_000_000_000;
const DAY = 86_400_000;
const page = (keys: string[]): FanPage => ({ items: keys.map((key) => ({ key, type: "a", id: Number(key.slice(1)), bandId: 5, artId: 1, title: key, artist: "x", supporters: 1, month: 202610, albumId: 0, labelId: 0, labelName: "", genreId: 0 })), dropped: 0, private: false, more: false, token: null });

function world(o: { lists?: Record<string, number[]>; fresh?: number[]; old?: number[]; band?: { releases: Array<{ key: string; releasedAt: number }> } | null; bandToday?: number; nextRunAt?: number; fail?: Record<number, Result<FanPage>> } = {}) {
  const calls: string[] = []; const writes: GraphWrite[] = []; const lists = { ...(o.lists ?? {}) };
  let bandCalls = o.bandToday ?? 0;
  const d: LikeReadDeps = {
    fanId: 9, now: () => NOW,
    owned: async () => new Set(["a100"]),
    collectors: {
      getMany: async (keys) => new Map(keys.filter((k) => lists[k]).map((k) => [k, { v: 1, writtenAt: NOW, fanIds: lists[k]!, total: lists[k]!.length, complete: true } as never])),
      fetch: async (key, bandId) => { calls.push(`buyers ${key}${bandId ? ` @${bandId}` : ""}`); lists[key] = lists[key] ?? [101, 102]; return { ok: true, value: { fanIds: lists[key]!, total: lists[key]!.length, complete: true } }; },
    },
    fetchFanPage: async (fanId) => { calls.push(`page ${fanId}`); return o.fail?.[fanId] ?? { ok: true, value: page(["a100", `a${fanId}0`]) }; },
    fetchBand: async (bandId) => { calls.push(`band ${bandId}`); return { ok: true, value: { id: bandId, name: "B", kind: "artist", releases: (o.band?.releases ?? []).map((r) => ({ key: r.key, type: "a" as const, title: r.key, artist: "B", artId: 1, bandId, releasedAt: r.releasedAt })), dropped: 0 } }; },
    bands: { all: async () => new Map(), put: async () => undefined, tombstone: async () => undefined },
    graph: { fetchStates: async () => [...(o.fresh ?? []).map((fanId) => ({ fanId, fetchedAt: NOW - DAY, state: "ok" as const })), ...(o.old ?? []).map((fanId) => ({ fanId, fetchedAt: NOW - 40 * DAY, state: "ok" as const }))], write: async (m) => { writes.push(m); } },
    scheduler: { bandCallsToday: async () => bandCalls, recordBandCall: async () => { bandCalls++; }, nextRunAt: async () => o.nextRunAt ?? NOW },
    underLease: async (fn) => { calls.push("lease"); return fn(); },
    onRateLimit: async () => undefined,
  };
  return { d, calls, writes };
}
const release = { kind: "release" as const, key: "a1", bandId: 5, title: "T", artist: "A" };
const buyers = (n: number, from = 1000) => Array.from({ length: n }, (_, i) => from + i);

describe("readForSeed", () => {
  it("a warm seed, twenty or more of its buyers read fresh, makes no call", async () => {
    const w = world({ lists: { a1: buyers(25) }, fresh: buyers(20) });
    expect(await readForSeed(release, w.d)).toEqual({ stopped: "done", calls: 0 });
    expect(w.calls).toEqual([]);
  });
  it("a cold release: its buyer list, then up to twenty unread buyers in the list's order, skipping fans read in thirty days, each under the lease, written as like fans with the true shared count", async () => {
    const w = world({ lists: { a1: buyers(30) }, fresh: [1000, 1001], old: [1002] });
    const progress: Array<[number, number]> = [];
    const r = await readForSeed(release, { ...w.d, report: (done, of) => progress.push([done, of]) });
    expect(r).toEqual({ stopped: "done", calls: 20 });
    const pages = w.calls.filter((c) => c.startsWith("page")).map((c) => Number(c.slice(5)));
    expect(pages).toEqual(buyers(20, 1002));
    expect(w.calls.filter((c) => c === "lease").length).toBe(20);
    expect(w.writes[0]!.fans).toEqual([{ fanId: 1002, fetchedAt: NOW, items: [{ key: "a100", month: 202610 }, { key: "a10020", month: 202610 }], shared: 1, source: "like" }]);
    expect(progress[0]).toEqual([0, 20]); // the plan, before the first page (UX review)
    expect(progress.at(-1)).toEqual([20, 20]);
  });
  it("reads the seed's buyer list first when it is not stored", async () => {
    const w = world();
    await readForSeed(release, w.d);
    expect(w.calls.slice(0, 4)).toEqual(["lease", "buyers a1 @5", "lease", "page 101"]);
  });
  it("an artist: its discography under the band cap, then the buyer lists of its three newest releases", async () => {
    const w = world({ band: { releases: [{ key: "a7", releasedAt: 3 }, { key: "a8", releasedAt: 9 }, { key: "a6", releasedAt: 1 }, { key: "a9", releasedAt: 5 }] } });
    await readForSeed({ kind: "band", key: null, bandId: 5, title: "B", artist: "B" }, w.d);
    expect(w.calls.filter((c) => !c.startsWith("page") && c !== "lease")).toEqual(["band 5", "buyers a8 @5", "buyers a9 @5", "buyers a7 @5"]);
    expect(w.writes.some((m) => m.items?.some((i) => i.key === "a8" && i.source === "band"))).toBe(true);
    const capped = world({ bandToday: 300 });
    expect(await readForSeed({ kind: "band", key: null, bandId: 5, title: "B", artist: "B" }, capped.d)).toEqual({ stopped: "band-cap", calls: 0 });
    expect(capped.calls).toEqual([]);
  });
  it("Cancel stops before the next call and keeps what was read", async () => {
    const ctl = new AbortController();
    const w = world({ lists: { a1: buyers(30) } });
    let n = 0;
    const r = await readForSeed(release, { ...w.d, signal: ctl.signal, report: () => { if (++n === 4) ctl.abort(); } }); // the plan (0 of 20), then three pages
    expect(r).toEqual({ stopped: "cancelled", calls: 3 });
    expect(w.writes.length).toBe(3);
  });
  it("a backoff in the scheduler stops the read with its wait; a 429 stops it and is recorded", async () => {
    const w = world({ lists: { a1: buyers(30) }, nextRunAt: NOW + 4 * 60_000 });
    expect(await readForSeed(release, w.d)).toEqual({ stopped: "rate-limited", calls: 0, waitMs: 4 * 60_000 });
    const events: unknown[] = [];
    const x = world({ lists: { a1: buyers(30) }, fail: { 1001: { ok: false, failure: { kind: "rate-limited", status: 429 } } } });
    expect(await readForSeed(release, { ...x.d, onRateLimit: async (e) => { events.push(e); } })).toMatchObject({ stopped: "rate-limited", calls: 2 });
    expect(events).toMatchObject([{ kind: "429", pass: "recommend" }]);
    // A network answer (or our own lease not coming in time) is not Bandcamp's limit: no event; withLease records a real failure itself.
    const y = world({ lists: { a1: buyers(30) }, fail: { 1000: { ok: false, failure: { kind: "network" } } } });
    const ev2: unknown[] = [];
    expect(await readForSeed(release, { ...y.d, onRateLimit: async (e) => { ev2.push(e); } })).toMatchObject({ stopped: "network" });
    expect(ev2).toEqual([]);
  });
  it("a private page writes a no-data record; a page of another shape stops the read", async () => {
    const w = world({ lists: { a1: [1, 2] }, fail: { 1: { ok: true, value: { ...page([]), private: true, dropped: 2 } }, 2: { ok: false, failure: { kind: "shape" } } } });
    expect(await readForSeed(release, w.d)).toMatchObject({ stopped: "changed" });
    expect(w.writes[0]).toEqual({ fetch: { fanId: 1, fetchedAt: NOW, state: "nodata" } });
  });

  // 020: a connected device asks the server, so the read stops early: at the keys to ask by, or at the buyers of a thin seed.
  describe("020: for the server", () => {
    const releases = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `a${i + 1}`, releasedAt: i + 1 }));
    it("keys: a release is asked by its own key, a track by its album where the cache knows it; no call at all", async () => {
      const w = world();
      expect(await readForSeed(release, w.d, "keys")).toEqual({ stopped: "done", calls: 0, keys: ["a1"] });
      const track = { ...release, key: "t5" };
      expect((await readForSeed(track, w.d, "keys")).keys).toEqual(["t5"]);
      expect((await readForSeed(track, { ...w.d, albumOf: async (k) => (k === "t5" ? 77 : null) }, "keys")).keys).toEqual(["a77"]);
      expect((await readForSeed(track, { ...w.d, albumOf: async () => null }, "keys")).keys).toEqual(["t5"]);
      // 019's own read never folds: it reads the track's list, as before.
      const old = world(); await readForSeed(track, { ...old.d, albumOf: async () => 77 });
      expect(old.calls[1]).toBe("buyers t5 @5");
      expect(w.calls).toEqual([]);
    });
    it("keys: an artist's twenty newest releases from one discography call under the cap, none once the band is kept; no buyer list, no fan page", async () => {
      const w = world({ band: { releases: releases(25) } });
      const r = await readForSeed({ ...release, kind: "band", key: null }, w.d, "keys");
      expect(r).toEqual({ stopped: "done", calls: 1, keys: Array.from({ length: 20 }, (_, i) => `a${25 - i}`) });
      expect(w.calls).toEqual(["lease", "band 5"]);
      const kept = world();
      const known = new Map([[5, { id: 5, name: "B", kind: "artist", releases: [{ type: "a", itemId: 3, releasedAt: 1 }, { type: "t", itemId: 4, releasedAt: 2 }] }]]);
      expect(await readForSeed({ ...release, kind: "label", key: null }, { ...kept.d, bands: { ...kept.d.bands, all: async () => known as never } }, "keys")).toEqual({ stopped: "done", calls: 0, keys: ["t4", "a3"] });
      expect(kept.calls).toEqual([]);
      const capped = world({ bandToday: 300 });
      expect(await readForSeed({ ...release, kind: "band", key: null }, capped.d, "keys")).toEqual({ stopped: "band-cap", calls: 0 });
    });
    it("buyers: one buyer-list call for a release, the album's for a folded track, three for an artist, none for a list already kept; the first 200 ids in Bandcamp's order; no fan page", async () => {
      const w = world();
      expect(await readForSeed(release, w.d, "buyers")).toEqual({ stopped: "done", calls: 1, keys: ["a1"], buyers: [101, 102] });
      expect(w.calls).toEqual(["lease", "buyers a1 @5"]);
      const folded = world();
      await readForSeed({ ...release, key: "t5" }, { ...folded.d, albumOf: async () => 77 }, "buyers");
      expect(folded.calls).toEqual(["lease", "buyers a77 @5"]);
      const kept = world({ lists: { a1: [9, ...buyers(300)] } });
      const r = await readForSeed(release, kept.d, "buyers");
      expect(r.calls).toBe(0); expect(r.buyers).toEqual(buyers(200)); expect(kept.calls).toEqual([]);   // the person's own id is never sent
      const band = world({ band: { releases: releases(5) }, lists: { a5: [1, 2], a4: [2, 3] } });
      expect(await readForSeed({ ...release, kind: "band", key: null }, band.d, "buyers")).toEqual({ stopped: "done", calls: 2, keys: ["a5", "a4", "a3", "a2", "a1"], buyers: [1, 2, 3, 101, 102] });
      expect(band.calls).toEqual(["lease", "band 5", "lease", "buyers a3 @5"]);
      for (const x of [w, folded, kept, band]) { expect(x.calls.filter((c) => c.startsWith("page"))).toEqual([]); expect(x.writes.filter((m) => m.fans)).toEqual([]); }
    });
    it("buyers: a backoff or a failed list stops with its reason and no buyers", async () => {
      const slow = world({ nextRunAt: NOW + 5 * 60_000 });
      expect(await readForSeed(release, slow.d, "buyers")).toEqual({ stopped: "rate-limited", calls: 0, waitMs: 5 * 60_000 });
      const w = world();
      expect(await readForSeed(release, { ...w.d, collectors: { ...w.d.collectors, fetch: async () => ({ ok: false, failure: { kind: "shape" } }) } }, "buyers")).toEqual({ stopped: "changed", calls: 1 });
    });
  });
});

describe("likeLease (live pass 2026-11-19: 'Looking it up…' waited two to eight seconds behind fifty cards' details)", () => {
  it("a press (the pasted link's look-up, the server path's bounded read) goes at the next free moment; the browser's own read of fan pages waits for the queue's interval", async () => {
    fakeBrowser.reset(); vi.useFakeTimers();
    try {
      await writeState({ ...emptyState(), runs: [Date.now()] });                   // the queue has just made a request
      let ran = 0; const fn = async () => { ran++; return { ok: true as const, value: 1 }; };
      const paced = likeLease("h", false)(fn);
      await vi.advanceTimersByTimeAsync(300);
      expect(ran).toBe(0);
      const press = likeLease("h", true)(fn);
      await vi.advanceTimersByTimeAsync(300);
      expect(ran).toBe(1); expect((await press).ok).toBe(true);
      await vi.advanceTimersByTimeAsync(10_000);
      expect((await paced).ok).toBe(true); expect(ran).toBe(2);
    } finally { vi.useRealTimers(); }
  });
});
