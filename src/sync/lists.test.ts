// 006 slice C (AC-22 to AC-24): the nightly's list and scene scores, read from the Bandpass server for a connected fan,
// kept on the device so they survive a worker restart and a server that is away.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { SYNC_STATE, SYNC_TOKEN } from "./client";
import { LocalNote, ServerLists, clearLists, listNote, recsSource, scenesSource } from "./lists";
import { Sync } from "./heard";

const SERVER = "https://server.test"; const TOKEN = `bp_${"a".repeat(43)}`;
function fakeServer() {
  const files: Record<string, { text: string; etag: string } | undefined> = {}; const calls: Array<{ path: string; auth: string | null; tag: string | null }> = [];
  let mode: "ok" | "down" | "refuse" = "ok";
  const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url)).pathname; const h = new Headers(init?.headers);
    calls.push({ path, auth: h.get("authorization"), tag: h.get("if-none-match") });
    if (mode === "down") throw new TypeError("Failed to fetch");
    if (mode === "refuse") return new Response("{}", { status: 401 });
    const f = files[path];
    if (!f) return new Response(JSON.stringify({ error: "no list yet" }), { status: 404 });
    if (h.get("if-none-match") === f.etag) return new Response(null, { status: 304, headers: { ETag: f.etag } });
    return new Response(f.text, { status: 200, headers: { ETag: f.etag } });
  });
  return { files, calls, fetchFn: fetchFn as unknown as typeof fetch, set: (m: typeof mode) => { mode = m; } };
}
const connect = (fanId = 9) => fakeBrowser.storage.local.set({ [SYNC_TOKEN]: TOKEN, [SYNC_STATE]: { fanId, heardSeq: 0, pushedAt: 0, syncedAt: 1 } });

describe("006: lists from the server", () => {
  beforeEach(() => { fakeBrowser.reset(); Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true }); });
  const make = (s: ReturnType<typeof fakeServer>) => new ServerLists({ server: SERVER, fetch: s.fetchFn });

  it("reads the fan's own file with the token, keeps it, and asks next time by its tag", async () => {
    const s = fakeServer(); s.files["/recs"] = { text: '{"built_at":5,"items":[]}', etag: '"a"' }; await connect();
    const lists = make(s);
    expect(await lists.get("recs")).toEqual({ ok: true, data: { built_at: 5, items: [] }, fromCache: false });
    expect(s.calls[0]).toEqual({ path: "/recs", auth: `Bearer ${TOKEN}`, tag: null });
    expect(await make(s).get("recs")).toEqual({ ok: true, data: { built_at: 5, items: [] }, fromCache: false });   // a new worker: the kept copy, confirmed by a 304
    expect(s.calls[1]!.tag).toBe('"a"');
    s.files["/recs"] = { text: '{"built_at":6,"items":[]}', etag: '"b"' };
    expect(await lists.get("recs")).toMatchObject({ data: { built_at: 6 } });
  });

  it("with the server away the kept copy is served and said to be so; with none kept it is unreachable", async () => {
    const s = fakeServer(); s.files["/scenes"] = { text: '{"built_at":5,"ids":[1],"pct":[0.5]}', etag: '"a"' }; await connect();
    const lists = make(s); await lists.get("scenes");
    s.set("down");
    expect(await lists.get("scenes")).toEqual({ ok: true, data: { built_at: 5, ids: [1], pct: [0.5] }, fromCache: true });
    expect(await lists.get("recs")).toEqual({ ok: false, why: "unreachable" });
    s.set("refuse");
    expect(await lists.get("scenes")).toMatchObject({ ok: true, fromCache: true });
  });

  it("a fan with no list is told so, and nothing is sent without a token", async () => {
    const s = fakeServer(); const lists = make(s);
    expect(await lists.get("recs")).toEqual({ ok: false, why: "unreachable" }); expect(s.calls).toEqual([]);
    await connect();
    expect(await lists.get("recs")).toEqual({ ok: false, why: "none" });
  });

  it("one fan's kept copy is never another's", async () => {
    const s = fakeServer(); s.files["/recs"] = { text: '{"built_at":5,"items":[]}', etag: '"a"' }; await connect(9);
    const lists = make(s); await lists.get("recs");
    await connect(4); s.set("down");
    expect(await lists.get("recs")).toEqual({ ok: false, why: "unreachable" });
  });

  it("an answer that says it is larger than the cap is not read", async () => {
    await connect();
    const big = vi.fn(async () => new Response("{}", { status: 200, headers: { "content-length": String(64 * 1024 * 1024) } }));
    expect(await new ServerLists({ server: SERVER, fetch: big as unknown as typeof fetch }).get("recs")).toEqual({ ok: false, why: "unreachable" });
  });

  it("disconnecting, and clearing by hand, remove the kept copies", async () => {
    const s = fakeServer(); s.files["/recs"] = { text: '{"built_at":5,"items":[]}', etag: '"a"' }; await connect();
    const lists = make(s); await lists.get("recs");
    await new Sync({ server: SERVER, fetch: s.fetchFn }).disconnect();
    await connect(); s.set("down");
    expect(await lists.get("recs")).toEqual({ ok: false, why: "unreachable" });
    s.set("ok"); await lists.get("recs"); await clearLists(); s.set("down");
    expect(await lists.get("recs")).toEqual({ ok: false, why: "unreachable" });
  });

  it("a kept answer that is not JSON is no answer", async () => {
    const s = fakeServer(); s.files["/recs"] = { text: "<html>", etag: '"a"' }; await connect();
    expect(await make(s).get("recs")).toEqual({ ok: false, why: "unreachable" });
  });

  describe("where Local and Your scenes read from", () => {
    const laptop = vi.fn(async () => ({ items: [], from: "laptop" }));
    beforeEach(() => laptop.mockClear());
    it("a fan who is not connected, or a build with no server, reads the laptop as before", async () => {
      const s = fakeServer();
      expect(await recsSource(null, laptop)(9)).toEqual({ items: [], from: "laptop" });
      expect(await recsSource(make(s), laptop)(9)).toEqual({ items: [], from: "laptop" });
      await connect(4);
      expect(await recsSource(make(s), laptop)(9)).toEqual({ items: [], from: "laptop" });   // the token is another fan's
      expect(s.calls).toEqual([]); expect(laptop).toHaveBeenCalledTimes(3);
      expect(await scenesSource(null)()).toBeUndefined(); expect(await scenesSource(make(s))()).toBeDefined();
    });
    it("a connected fan reads the server, never the laptop; no list and no answer each have their line", async () => {
      const s = fakeServer(); await connect(); const source = recsSource(make(s), laptop);
      await expect(source(9)).rejects.toEqual(new LocalNote("No list yet."));
      s.files["/recs"] = { text: '{"built_at":5,"items":[]}', etag: '"a"' };
      expect(await source(9)).toEqual({ built_at: 5, items: [], from_server: true });
      s.set("down");
      expect(await source(9)).toEqual({ built_at: 5, items: [], from_server: true, from_cache: true });
      fakeBrowser.reset(); Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true }); await connect();
      await expect(recsSource(make(s), laptop)(9)).rejects.toEqual(new LocalNote("Local: the server did not answer"));
      expect(laptop).not.toHaveBeenCalled();
    });
    it("scenes: the server's scores for a connected fan, null when there are none, the laptop's turn when not connected", async () => {
      const s = fakeServer(); const source = scenesSource(make(s));
      expect(await source()).toBeUndefined();
      await connect();
      expect(await source()).toBe("none");
      s.set("down"); expect(await source()).toBe("down"); s.set("ok");
      s.files["/scenes"] = { text: '{"built_at":5,"ids":[1],"pct":[0.5]}', etag: '"a"' };
      expect(await source()).toEqual({ built_at: 5, ids: [1], pct: [0.5] });
    });
  });

  it("the note for the rail: nothing for a fresh list, its date when it is over three days old or the server did not answer", () => {
    const now = Date.UTC(2026, 10, 18, 12); const day = 86_400_000;
    expect(listNote({ built_at: now - day }, now)).toBeNull();
    // The server's own list says where it was built and when, fresh or not (the live pass, 2026-11-19: "Built just now" said neither).
    expect(listNote({ built_at: now - day, from_server: true }, now)).toBe("Built on the server, 17 Nov");
    expect(listNote({ built_at: Date.UTC(2026, 10, 12, 9), from_server: true }, now)).toBe("Last built 12 Nov");
    expect(listNote({ built_at: now - day, from_server: true, from_cache: true }, now)).toBe("Last built 17 Nov, the server did not answer");
    expect(listNote({ built_at: Date.UTC(2026, 10, 12, 9) }, now)).toBe("Last built 12 Nov");
    expect(listNote({ built_at: now - day, from_cache: true }, now)).toBe("Last built 17 Nov, the server did not answer");
    expect(listNote({ items: [] }, now)).toBeNull(); expect(listNote(null, now)).toBeNull(); expect(listNote({ built_at: "x", from_cache: true }, now)).toBe("The server did not answer");
  });
});
