// 011 AC-8, AC-9, AC-15: the heard record, written only by plays, read by the chip on every card surface.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { SCHEDULER } from "../scheduler/config";
import { addSynced, heardWithAlbum, markHeard, onHeardChanged, readHeard, seedHeard, watchHeard } from "./heardStore";

describe("2026-11-20: a card is heard by its own key or its album's", () => {
  it("a track of a heard album reads heard; an album needs its own key; no album id, no album rule", () => {
    const has = (k: string) => k === "a9";
    expect(heardWithAlbum(has, "t1", 9)).toBe(true);
    expect(heardWithAlbum(has, "t1", undefined)).toBe(false);
    expect(heardWithAlbum(has, "t1", 0)).toBe(false);
    expect(heardWithAlbum(has, "a9")).toBe(true);
    expect(heardWithAlbum(has, "a8", 9)).toBe(false);
  });
});

describe("heard store (011)", () => {
  beforeEach(() => fakeBrowser.reset());

  it("marks well-formed keys once, keeps the first time, and reads them back", async () => {
    await markHeard(1, ["t5", "a6"], 100);
    await markHeard(1, ["t5", "t7"], 200);
    expect(await readHeard(1)).toEqual({ t5: 100, a6: 100, t7: 200 });
    expect(await readHeard(2)).toEqual({});
  });
  it("refuses malformed keys and a fan id that is not a positive integer", async () => {
    await markHeard(1, ["x1", "a", "t12345678901234567", "a1 ", "<b>", "t9"], 1);
    expect(await readHeard(1)).toEqual({ t9: 1 });
    for (const bad of [0, -1, 1.5, Number.NaN]) await markHeard(bad, ["t1"], 1);
    const all = await fakeBrowser.storage.local.get(null);
    expect(Object.keys(all)).toEqual(["heard:1"]);
  });
  it("keeps the newest under the cap", async () => {
    const keys = Array.from({ length: SCHEDULER.seenCap + 2 }, (_, i) => `t${i + 1}`);
    await markHeard(1, keys.slice(0, 2), 1);
    await markHeard(1, keys.slice(2), 2);
    const heard = await readHeard(1);
    expect(Object.keys(heard).length).toBe(SCHEDULER.seenCap);
    expect(heard.t1).toBeUndefined();
  });
  it("reads a corrupt record as empty", async () => {
    await fakeBrowser.storage.local.set({ "heard:1": { keys: "nope" } });
    expect(await readHeard(1)).toEqual({});
  });
  it("tells a listener for its own fan, and stops when asked", async () => {
    const cb = vi.fn();
    const off = onHeardChanged(1, cb);
    await markHeard(2, ["t1"], 1);
    expect(cb).not.toHaveBeenCalled();
    await markHeard(1, ["t1"], 1);
    expect(cb).toHaveBeenCalledWith({ t1: 1 }, false);
    off();
    await markHeard(1, ["t2"], 2);
    expect(cb).toHaveBeenCalledTimes(1);
  });
  it("seeds once per fan, without overwriting a play already marked", async () => {
    await markHeard(1, ["t1"], 50);
    expect(await seedHeard(1, ["t1", "a2"], 10)).toBe(true);
    expect(await seedHeard(1, ["t3"], 10)).toBe(false);
    expect(await readHeard(1)).toEqual({ t1: 50, a2: 10 });
  });
  it("watchHeard answers has(key) from one read, follows changes, calls back, and stops", async () => {
    await markHeard(1, ["a1"], 1);
    const cb = vi.fn();
    const w = watchHeard(1, cb);
    expect(w.has("a1")).toBe(false); // nothing until the first read lands
    await vi.waitFor(() => expect(w.has("a1")).toBe(true));
    expect(cb).toHaveBeenCalledTimes(1);
    await markHeard(1, ["t2"], 2);
    await vi.waitFor(() => expect(w.has("t2")).toBe(true));
    w.stop();
    await markHeard(1, ["t3"], 3);
    await new Promise((r) => setTimeout(r, 0));
    expect(w.has("t3")).toBe(false);
    expect(watchHeard(0, cb).has("a1")).toBe(false);
  });
  it("concurrent marks in one process all survive (writes are serialized)", async () => {
    await Promise.all([markHeard(1, ["t1"], 1), markHeard(1, ["t2"], 1), markHeard(1, ["a3"], 1)]);
    expect(Object.keys(await readHeard(1)).sort()).toEqual(["a3", "t1", "t2"]);
  });

  describe("006: marks from another device", () => {
    it("keep each mark's own time, never move a first time, and are written as coming from sync", async () => {
      await markHeard(1, ["t5"], 100);
      expect(await addSynced(1, [["t5", 999], ["a6", 50], ["x-bad", 1], ["t7", 70]])).toBe(2);
      expect(await readHeard(1)).toEqual({ t5: 100, a6: 50, t7: 70 });
      expect(((await fakeBrowser.storage.local.get("heard:1"))["heard:1"] as { from?: string }).from).toBe("sync");
      expect(await addSynced(1, [["t5", 1], ["a6", 1]])).toBe(0);   // nothing new: nothing written
      await markHeard(1, ["t8"], 300);
      expect(((await fakeBrowser.storage.local.get("heard:1"))["heard:1"] as { from?: string }).from).toBeUndefined();
    });
    it("a watcher is told whether a change came from sync", async () => {
      const seen: boolean[] = [];
      const w = watchHeard(1, (fromSync) => seen.push(fromSync));
      await vi.waitFor(() => expect(seen).toEqual([false]));           // the first read
      await addSynced(1, [["a6", 50]]);
      await vi.waitFor(() => expect(seen).toEqual([false, true]));
      expect(w.has("a6")).toBe(true);
      await markHeard(1, ["t8"], 300);
      await vi.waitFor(() => expect(seen).toEqual([false, true, false]));
      w.stop();
    });
    it("refuses a fan id or a time that is not a positive number", async () => {
      expect(await addSynced(0, [["a1", 5]])).toBe(0);
      expect(await addSynced(1, [["a1", Number.NaN], ["a2", -1]])).toBe(0);
      expect(await readHeard(1)).toEqual({});
    });
  });
});
