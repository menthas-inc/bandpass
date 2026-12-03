// The seed read (019 AC-12; 020; 027): what a Like this press reads of Bandcamp before the server is asked: the keys to ask
// by, and for a thin seed its buyer lists. One call at a time under the shared lease; no fan page, and nothing written to a graph.
import { describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { cachedBuyers, likeLease, readForSeed, type LikeReadDeps } from "./likeRead";
import { emptyState } from "../scheduler/queue";
import { writeState } from "../scheduler/store";
import type { Result } from "../host/http";
import type { Collectors } from "../host/supporters";

const NOW = 1_762_000_000_000;

function world(o: { lists?: Record<string, number[]>; band?: { releases: Array<{ key: string; releasedAt: number }> } | null; bandToday?: number; nextRunAt?: number; failList?: Result<Collectors> } = {}) {
  const calls: string[] = []; const lists = { ...(o.lists ?? {}) };
  let bandCalls = o.bandToday ?? 0;
  const d: LikeReadDeps = {
    fanId: 9, now: () => NOW,
    collectors: {
      getMany: async (keys) => new Map(keys.filter((k) => lists[k]).map((k) => [k, { v: 1, writtenAt: NOW, fanIds: lists[k]!, total: lists[k]!.length, complete: true } as never])),
      fetch: async (key, bandId) => { calls.push(`buyers ${key}${bandId ? ` @${bandId}` : ""}`); if (o.failList) return o.failList; lists[key] = lists[key] ?? [101, 102]; return { ok: true, value: { fanIds: lists[key]!, total: lists[key]!.length, complete: true } }; },
    },
    fetchBand: async (bandId) => { calls.push(`band ${bandId}`); return { ok: true, value: { id: bandId, name: "B", kind: "artist", releases: (o.band?.releases ?? []).map((r) => ({ key: r.key, type: "a" as const, title: r.key, artist: "B", artId: 1, bandId, releasedAt: r.releasedAt })), dropped: 0 } }; },
    bands: { all: async () => new Map(), put: async () => undefined },
    scheduler: { bandCallsToday: async () => bandCalls, recordBandCall: async () => { bandCalls++; }, nextRunAt: async () => o.nextRunAt ?? NOW },
    underLease: async (fn) => { calls.push("lease"); return fn(); },
    onRateLimit: async () => undefined,
  };
  return { d, calls };
}
const release = { kind: "release" as const, key: "a1", bandId: 5, title: "T", artist: "A" };
const buyers = (n: number, from = 1000) => Array.from({ length: n }, (_, i) => from + i);

describe("readForSeed", () => {
  // 027 task 0.4, what must still work once the browser's walk is gone.
  it("a thin seed reads one buyer list, under the lease, and no fan page: its deps have none to read", async () => {
    const w = world();
    expect(await readForSeed(release, w.d, "buyers")).toEqual({ stopped: "done", calls: 1, keys: ["a1"], buyers: [101, 102] });
    expect(w.calls).toEqual(["lease", "buyers a1 @5"]);
    expect(Object.keys(w.d)).not.toEqual(expect.arrayContaining(["fetchFanPage", "graph"]));
  });
  it("an artist seed makes one discography call under the daily cap, and none past it", async () => {
    const w = world({ band: { releases: [{ key: "a7", releasedAt: 3 }, { key: "a8", releasedAt: 9 }] } });
    expect(await readForSeed({ kind: "band", key: null, bandId: 5, title: "B", artist: "B" }, w.d, "keys")).toEqual({ stopped: "done", calls: 1, keys: ["a8", "a7"] });
    expect(w.calls).toEqual(["lease", "band 5"]);
    const capped = world({ bandToday: 300 });
    expect(await readForSeed({ kind: "band", key: null, bandId: 5, title: "B", artist: "B" }, capped.d, "keys")).toEqual({ stopped: "band-cap", calls: 0 });
    expect(capped.calls).toEqual([]);
  });
  it("a 429 stops the read and is recorded; a network answer is not Bandcamp's limit and records nothing; Cancel stops before the call", async () => {
    const events: unknown[] = [];
    const x = world({ failList: { ok: false, failure: { kind: "rate-limited", status: 429 } } });
    expect(await readForSeed(release, { ...x.d, onRateLimit: async (e) => { events.push(e); } }, "buyers")).toEqual({ stopped: "rate-limited", calls: 1 });
    expect(events).toMatchObject([{ kind: "429", pass: "recommend", at: NOW }]);
    const y = world({ failList: { ok: false, failure: { kind: "network" } } }); const ev2: unknown[] = [];
    expect(await readForSeed(release, { ...y.d, onRateLimit: async (e) => { ev2.push(e); } }, "buyers")).toMatchObject({ stopped: "network" });
    expect(ev2).toEqual([]);
    const ctl = new AbortController(); ctl.abort(); const z = world();
    expect(await readForSeed(release, { ...z.d, signal: ctl.signal }, "buyers")).toEqual({ stopped: "cancelled", calls: 0 });
    expect(z.calls).toEqual([]);
  });

  // 020: the device asks the server, so the read stops early: at the keys to ask by, or at the buyers of a thin seed.
  describe("020: for the server", () => {
    const releases = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `a${i + 1}`, releasedAt: i + 1 }));
    it("keys: a release is asked by its own key, a track by its album where the cache knows it; no call at all", async () => {
      const w = world();
      expect(await readForSeed(release, w.d, "keys")).toEqual({ stopped: "done", calls: 0, keys: ["a1"] });
      const track = { ...release, key: "t5" };
      expect((await readForSeed(track, w.d, "keys")).keys).toEqual(["t5"]);
      expect((await readForSeed(track, { ...w.d, albumOf: async (k) => (k === "t5" ? 77 : null) }, "keys")).keys).toEqual(["a77"]);
      expect((await readForSeed(track, { ...w.d, albumOf: async () => null }, "keys")).keys).toEqual(["t5"]);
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
      for (const x of [w, folded, kept, band]) expect(x.calls.filter((c) => c.startsWith("page"))).toEqual([]);
    });
    it("buyers: a backoff or a failed list stops with its reason and no buyers", async () => {
      const slow = world({ nextRunAt: NOW + 5 * 60_000 });
      expect(await readForSeed(release, slow.d, "buyers")).toEqual({ stopped: "rate-limited", calls: 0, waitMs: 5 * 60_000 });
      const w = world();
      expect(await readForSeed(release, { ...w.d, collectors: { ...w.d.collectors, fetch: async () => ({ ok: false, failure: { kind: "shape" } }) } }, "buyers")).toEqual({ stopped: "changed", calls: 1 });
    });
  });
});

describe("027 AC-8: a load never calls Bandcamp", () => {
  it("cachedBuyers answers only from the buyer lists already kept: a release's one, an artist's three newest; one missing is null; never the person, 200 at most; nothing is fetched", async () => {
    const w = world({ lists: { a1: [9, 5, 6], a2: [6, 7], a3: [8], a4: [1] } });
    const d = { fanId: 9, getMany: w.d.collectors.getMany };
    expect(await cachedBuyers(["a1"], d)).toEqual([5, 6]);
    expect(await cachedBuyers(["a1", "a2", "a3", "a4", "a99"], d)).toEqual([5, 6, 7, 8]);   // the three newest; the fourth and the unknown fifth are not read
    expect(await cachedBuyers(["a1", "a99"], d)).toBeNull();
    expect(await cachedBuyers([], d)).toBeNull();
    const big = world({ lists: { a1: buyers(300) } });
    expect((await cachedBuyers(["a1"], { fanId: 9, getMany: big.d.collectors.getMany }))!.length).toBe(200);
    expect(w.calls).toEqual([]); expect(big.calls).toEqual([]);
  });
});

describe("likeLease (live pass 2026-11-19: 'Looking it up…' waited two to eight seconds behind fifty cards' details)", () => {
  it("a press (the pasted link's look-up, the bounded read) goes at the next free moment, not behind the queue's interval", async () => {
    fakeBrowser.reset(); vi.useFakeTimers();
    try {
      await writeState({ ...emptyState(), runs: [Date.now()] });                   // the queue has just made a request
      let ran = 0; const fn = async () => { ran++; return { ok: true as const, value: 1 }; };
      const press = likeLease("h")(fn);
      await vi.advanceTimersByTimeAsync(300);
      expect(ran).toBe(1); expect((await press).ok).toBe(true);
    } finally { vi.useRealTimers(); }
  });
});
