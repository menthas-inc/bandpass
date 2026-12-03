// 006 slice C (AC-22 to AC-24): the nightly's list and scene scores, read from the Bandpass server for a connected fan,
// kept on the device so they survive a worker restart and a server that is away.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { SYNC_STATE, SYNC_TOKEN } from "./client";
import { LocalNote, ServerLists, clearLists, likeSource, listNote, recsSource, scenesSource } from "./lists";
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
    it("023: a fan who is not connected, or a build with no server, has no list and nobody is asked", async () => {
      const s = fakeServer(); const line = new LocalNote("This browser is not connected. Check Sync on the options page.");
      await expect(recsSource(null)(9)).rejects.toEqual(line);
      await expect(recsSource(make(s))(9)).rejects.toEqual(line);
      await connect(4);
      await expect(recsSource(make(s))(9)).rejects.toEqual(line);   // the token is another fan's
      expect(s.calls).toEqual([]);
      expect(await scenesSource(null)()).toBeUndefined(); expect(await scenesSource(make(s))()).toBeDefined();
    });
    it("a connected fan reads the server; no list and no answer each have their line", async () => {
      const s = fakeServer(); await connect(); const source = recsSource(make(s));
      await expect(source(9)).rejects.toEqual(new LocalNote("No list yet. The server builds one each night."));
      s.files["/recs"] = { text: '{"built_at":5,"items":[]}', etag: '"a"' };
      expect(await source(9)).toEqual({ built_at: 5, items: [], from_server: true, from_cache: false });
      s.set("down");
      expect(await source(9)).toEqual({ built_at: 5, items: [], from_server: true, from_cache: true });
      fakeBrowser.reset(); Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true }); await connect();
      await expect(recsSource(make(s))(9)).rejects.toEqual(new LocalNote("The server did not answer"));
    });
    it("023 security review: a refused token asks nobody and reads as not connected; the server's own body cannot say the list is a kept copy", async () => {
      const s = fakeServer(); s.files["/recs"] = { text: '{"built_at":5,"items":[],"from_cache":true,"from_server":false}', etag: '"a"' }; await connect();
      expect(await recsSource(make(s))(9)).toEqual({ built_at: 5, items: [], from_server: true, from_cache: false });
      await fakeBrowser.storage.local.set({ [SYNC_STATE]: { fanId: 9, heardSeq: 0, pushedAt: 0, syncedAt: 1, error: "refused", refusedIn: "s1" } });
      s.calls.length = 0;
      await expect(recsSource(make(s))(9)).rejects.toEqual(new LocalNote("This browser is not connected. Check Sync on the options page."));
      expect(await make(s).get("scenes")).toEqual({ ok: false, why: "refused" });
      expect(s.calls).toEqual([]);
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

  describe("020: Like this", () => {
    const item = { type: "a", id: 9, title: "A title", artist: "An artist", band: 5, label: 3, art: 77, released: 1_790_000_000, track: 31, fans: 412, score: 0.41, k: 6 };
    const answer = (o: object = {}) => ({ built_at: 1_795_046_400, version: "like@020.1", known: 37, looked: 37, thin: false, items: [item], ...o });
    function likeServer(reply: (init: RequestInit) => Response | Promise<Response>) {
      const calls: Array<Record<string, unknown>> = [];
      const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        const h = new Headers(init?.headers);
        calls.push({ url: String(url), method: init?.method, auth: h.get("authorization"), type: h.get("content-type"), body: init?.body, credentials: init?.credentials, redirect: init?.redirect, cache: init?.cache });
        return reply(init ?? {});
      });
      return { calls, lists: (likeMs?: number) => new ServerLists({ server: SERVER, fetch: fetchFn as unknown as typeof fetch, ...(likeMs ? { likeMs } : {}) }) };
    }
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

    it("posts the ids in the body with the token, and returns the answer once it is checked", async () => {
      await connect(); const s = likeServer(() => json(answer()));
      expect(await s.lists().like([["a", 10], ["t", 7]], [5, 6])).toEqual({ ok: true, data: answer() });
      // Every id in the body: none in the address, a header or a tag (AC-7).
      expect(s.calls).toEqual([{ url: `${SERVER}/like`, method: "POST", auth: `Bearer ${TOKEN}`, type: "application/json", body: '{"seeds":[["a",10],["t",7]],"buyers":[5,6]}', credentials: "omit", redirect: "error", cache: "no-store" }]);
      const bare = likeServer(() => json(answer({ thin: true, known: 3, looked: 0, items: [{ type: "t", id: 4, title: "T", fans: 1, score: 2 }] })));
      expect(await bare.lists().like([["a", 10]])).toMatchObject({ ok: true, data: { thin: true, items: [{ type: "t", id: 4 }] } });   // the fields an index may not have are optional
      const set = likeServer(() => json(answer({ looked: 0, items: [{ type: "a", id: 4, title: "T", fans: 1 }] })));
      expect(await set.lists().like([["a", 10]])).toMatchObject({ ok: true, data: { items: [{ id: 4 }] } });                           // a set walk carries no score
    });

    it("an answer of another shape is no answer", async () => {
      await connect();
      const bad: unknown[] = [
        answer({ items: Array.from({ length: 501 }, () => item) }), answer({ items: [{ ...item, id: "9" }] }), answer({ items: [{ ...item, id: 9.5 }] }), answer({ items: [{ ...item, band: -5 }] }),
        answer({ items: [{ ...item, title: "x".repeat(301) }] }), answer({ items: [{ ...item, artist: "x".repeat(301) }] }), answer({ items: [{ ...item, title: "" }] }), answer({ items: [{ ...item, type: "s" }] }),
        answer({ version: "v1" }), answer({ version: "like@<b>" }), answer({ version: `like@${"1".repeat(13)}` }), answer({ built_at: "today" }), answer({ built_at: 1e15 }), answer({ known: -1 }), answer({ thin: "no" }), answer({ items: "none" }),
        { ...answer(), items: undefined }, [], "like", null,
      ];
      for (const b of bad) expect(await likeServer(() => json(b)).lists().like([["a", 10]]), JSON.stringify(b)?.slice(0, 90)).toEqual({ ok: false, why: "server-away" });
      expect(await likeServer(() => new Response("<html>", { status: 200 })).lists().like([["a", 10]])).toEqual({ ok: false, why: "server-away" });
    });

    it("one item of another shape is left out and the rest of the list stands; a list with no sound item, or over 500, is no answer", async () => {
      await connect();
      const bad = [{ ...item, id: "9" }, { ...item, id: 11, title: "" }, { ...item, id: 12, band: -5 }, { ...item, id: 13, title: "x".repeat(301) }, "a string", null, { id: 14 }];
      const mixed = likeServer(() => json(answer({ items: [item, ...bad, { ...item, id: 10 }] })));
      expect(await mixed.lists().like([["a", 10]])).toEqual({ ok: true, data: answer({ items: [item, { ...item, id: 10 }] }) });   // in the server's order
      expect(await likeServer(() => json(answer({ items: bad }))).lists().like([["a", 10]])).toEqual({ ok: false, why: "server-away" });
      expect(await likeServer(() => json(answer({ items: [...Array.from({ length: 500 }, () => item), "one more"] }))).lists().like([["a", 10]])).toEqual({ ok: false, why: "server-away" });
      expect(await likeServer(() => json(answer({ thin: true, items: [] }))).lists().like([["a", 10]])).toEqual({ ok: true, data: answer({ thin: true, items: [] }) });   // an empty list is an answer
    });
    it("027 A5: the answer's seed is checked as text: a type, a title and an artist of 300 characters at most; a word past that, or a seed of another shape, refuses the whole answer", async () => {
      await connect();
      const ask = (seed: unknown) => likeServer(() => json(answer({ seed }))).lists().like([["a", 10]]);
      expect(await ask({ type: "a", title: "Untrue", artist: "Burial" })).toEqual({ ok: true, data: answer({ seed: { type: "a", title: "Untrue", artist: "Burial" } }) });
      expect(await ask({ type: "t", title: "x".repeat(300) })).toMatchObject({ ok: true, data: { seed: { type: "t", title: "x".repeat(300) } } });
      expect(await ask({ title: "From a server before the type was said" })).toMatchObject({ ok: true, data: { seed: { title: "From a server before the type was said" } } });
      expect((await likeServer(() => json(answer())).lists().like([["a", 10]])) as { data: object }).not.toHaveProperty("data.seed");   // a set walk names none
      // Anything the answer's seed holds beyond the three is dropped before it is used.
      expect(await ask({ type: "a", title: "T", url: "https://x.bandcamp.com/album/t", fan: 7 })).toEqual({ ok: true, data: answer({ seed: { type: "a", title: "T" } }) });
      for (const bad of [{ type: "a", title: "x".repeat(301) }, { type: "a", title: "T", artist: "y".repeat(301) }, { type: "a", title: "" }, { type: "a" }, { type: "b", title: "T" }, { type: "a", title: 7 }, "Untrue", ["T"], null])
        expect(await ask(bad), JSON.stringify(bad).slice(0, 40)).toEqual({ ok: false, why: "server-away" });
    });

    it("each refusal has its code, and five seconds of silence is the server away", async () => {
      await connect();
      const why = async (status: number) => { const r = await likeServer(() => json({ error: "x" }, status)).lists().like([["a", 10]]); return r.ok ? "ok" : r.why; };
      expect(await why(401)).toBe("not-connected"); expect(await why(404)).toBe("no-data"); expect(await why(409)).toBe("busy"); expect(await why(429)).toBe("too-many");
      expect(await why(503)).toBe("server-away"); expect(await why(500)).toBe("server-away"); expect(await why(400)).toBe("server-away"); expect(await why(304)).toBe("server-away");
      expect(await likeServer(() => { throw new TypeError("Failed to fetch"); }).lists().like([["a", 10]])).toEqual({ ok: false, why: "server-away" });
      let aborted = false;
      const silent = likeServer((init) => new Promise<Response>((_, reject) => { init.signal?.addEventListener("abort", () => { aborted = true; reject(new DOMException("timed out", "TimeoutError")); }); }));
      expect(await silent.lists(20).like([["a", 10]])).toEqual({ ok: false, why: "server-away" }); expect(aborted).toBe(true);
    });

    it("nothing is sent with no token, nor while the token stands refused", async () => {
      const s = likeServer(() => json(answer()));
      expect(await s.lists().like([["a", 10]])).toEqual({ ok: false, why: "not-connected" });
      await fakeBrowser.storage.local.set({ [SYNC_TOKEN]: TOKEN, [SYNC_STATE]: { fanId: 9, heardSeq: 0, pushedAt: 0, syncedAt: 1, error: "refused", refusedIn: "s1" } });
      expect(await s.lists().like([["a", 10]])).toEqual({ ok: false, why: "not-connected" });
      expect(s.calls).toEqual([]);
    });

    it("where Like this asks: the server for the connected fan, the browser's own walk for anyone else", async () => {
      const s = likeServer(() => json(answer())); const refused = vi.fn(async () => undefined);
      expect(await likeSource(null, refused)(9, [["a", 10]])).toBeNull();
      expect(await likeSource(s.lists(), refused)(9, [["a", 10]])).toBeNull();          // no token
      await connect(4);
      expect(await likeSource(s.lists(), refused)(9, [["a", 10]])).toBeNull();          // another fan's token
      expect(s.calls).toEqual([]);
      await connect(9);
      expect(await likeSource(s.lists(), refused)(9, [["a", 10]], [5])).toEqual({ ok: true, data: answer() });
      expect(refused).not.toHaveBeenCalled();
    });

    it("a refused token is handed to the sync, and an answer that lands after a disconnect is dropped", async () => {
      await connect(); const refused = vi.fn(async () => undefined);
      expect(await likeSource(likeServer(() => json({ error: "key" }, 401)).lists(), refused)(9, [["a", 10]])).toEqual({ ok: false, why: "not-connected" });
      expect(refused).toHaveBeenCalledTimes(1);
      const gone = likeServer(async () => { await fakeBrowser.storage.local.remove([SYNC_TOKEN, SYNC_STATE]); return json(answer()); });
      expect(await likeSource(gone.lists(), refused)(9, [["a", 10]])).toEqual({ ok: false, why: "not-connected" });
      expect(refused).toHaveBeenCalledTimes(1);
    });
  });

  it("the note for the rail: nothing for a fresh list, its date when it is over three days old or the server did not answer", () => {
    const now = Date.UTC(2026, 10, 18, 12); const day = 86_400_000;
    expect(listNote({ built_at: now - day }, now)).toBeNull();
    // The server's own list says where it was built and when, fresh or not (the live pass, 2026-11-19: "Built just now" said neither).
    expect(listNote({ built_at: now - day, from_server: true }, now)).toBe("Built on the server, 17 Nov");
    expect(listNote({ built_at: Date.UTC(2026, 10, 12, 9), from_server: true }, now)).toBe("Last built 12 Nov");
    expect(listNote({ built_at: now - day, from_server: true, from_cache: true }, now)).toBe("Last built 17 Nov, the server did not answer");
    // 023 security review: a time no night could have is no time, never "Last built NaN undefined".
    expect(listNote({ built_at: 1e18, from_server: true }, now)).toBeNull();
    expect(listNote({ built_at: Date.UTC(2026, 10, 12, 9) }, now)).toBe("Last built 12 Nov");
    expect(listNote({ built_at: now - day, from_cache: true }, now)).toBe("Last built 17 Nov, the server did not answer");
    expect(listNote({ items: [] }, now)).toBeNull(); expect(listNote(null, now)).toBeNull(); expect(listNote({ built_at: "x", from_cache: true }, now)).toBe("The server did not answer");
  });
});
