// 006 slice B: the worker's sync with the Bandpass server. The token and the heard record only; every request body is
// built from a named list of fields (AC-14), and with no token nothing is sent at all (AC-13).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { addSynced, markHeard, readHeard } from "../feed/heardStore";
import { SYNC_STATE, SYNC_TOKEN, heardBody, likeBody, statusLine, type SyncState } from "./client";
import { Sync } from "./heard";

const SERVER = "https://server.test";
const TOKEN = `bp_${"a".repeat(43)}`;

/** The server's heard store for one fan, as server/state.mjs keeps it: marks once with their first time, in arrival order. */
function fakeServer(fanId = 9) {
  const rows: Array<[string, number]> = []; const calls: Array<{ path: string; body: unknown; auth: string | null }> = [];
  const neg = new Set<string>(); let negSeq = 0; const listens: Array<Array<string | number | null>> = []; const actions: Array<Array<string | number>> = [];
  let mode: "ok" | "refuse" | "down" | "garbage" = "ok"; let token = TOKEN; let page = 5_000; let failOn = 0; let gate: Promise<void> | null = null;
  const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url)).pathname; const body: unknown = init?.body ? JSON.parse(String(init.body)) : undefined;
    const auth = new Headers(init?.headers).get("authorization");
    calls.push({ path, body, auth });
    if (gate) await gate;
    if (mode === "down" || calls.length === failOn) throw new TypeError("Failed to fetch");
    if (mode === "refuse" || auth !== `Bearer ${token}`) return new Response(JSON.stringify({ error: "key" }), { status: 401 });
    if (mode === "garbage") return new Response(JSON.stringify({ seq: "x", add: [["<script>", 1]] }), { status: 200 });
    if (path === "/me") return new Response(JSON.stringify({ fanId }), { status: 200 });
    if (path === "/sync/negatives") {
      const b = body as { since?: number; add: Array<[string, string]>; remove: Array<[string, string]> };
      if (!b.add.length && !b.remove.length && b.since === negSeq) return new Response(JSON.stringify({ seq: negSeq }), { status: 200 });
      for (const [k, id] of b.add) if (!neg.has(`${k}:${id}`)) { neg.add(`${k}:${id}`); negSeq++; }
      for (const [k, id] of b.remove) if (neg.delete(`${k}:${id}`)) negSeq++;
      return new Response(JSON.stringify({ seq: negSeq, set: [...neg].map((e) => e.split(":")) }), { status: 200 });
    }
    if (path === "/sync/listens") {
      const b = body as { rows: Array<Array<string | number | null>> }; let stored = 0;
      for (const r of b.rows) { const i = listens.findIndex((l) => l[0] === r[0] && l[1] === r[1]); if (i < 0) { listens.push(r); stored++; } else listens[i] = r; }
      return new Response(JSON.stringify({ stored }), { status: 200 });
    }
    if (path === "/sync/actions") {
      const b = body as { rows: Array<Array<string | number>> }; let stored = 0;
      for (const r of b.rows) if (!actions.some((a) => a.join() === r.join())) { actions.push(r); stored++; }
      return new Response(JSON.stringify({ stored }), { status: 200 });
    }
    const b = body as { since: number; add: Array<[string, number]> };
    for (const [k, at] of b.add) if (!rows.some((r) => r[0] === k)) rows.push([k, at]);
    const after = rows.slice(b.since); const more = after.length > page; const out = after.slice(0, page);
    const sent = new Set(b.add.map((m) => m[0]));
    return new Response(JSON.stringify({ seq: b.since + out.length, add: out.filter((r) => !sent.has(r[0])), more }), { status: 200 });
  });
  return { rows, neg, listens, actions, bump: () => { negSeq++; }, calls, fetchFn: fetchFn as unknown as typeof fetch, set: (o: { mode?: typeof mode; token?: string; page?: number; failOn?: number; gate?: Promise<void> | null }) => { mode = o.mode ?? mode; token = o.token ?? token; page = o.page ?? page; failOn = o.failOn ?? failOn; if (o.gate !== undefined) gate = o.gate; } };
}
const heardCalls = (s: { calls: Array<{ path: string; body: unknown }> }) => s.calls.filter((c) => c.path === "/sync/heard");
const state = async () => (await fakeBrowser.storage.local.get(SYNC_STATE))[SYNC_STATE] as SyncState | undefined;

describe("006: sync", () => {
  let now = 1_000_000_000;
  beforeEach(() => { fakeBrowser.reset(); now = 1_000_000_000; });
  afterEach(() => { vi.useRealTimers(); });
  const make = (s: ReturnType<typeof fakeServer>, server: string | null = SERVER) => new Sync({ server, fetch: s.fetchFn, now: () => now });

  it("with no token, or no server in this build, nothing is sent by any call", async () => {
    const s = fakeServer(); const sync = make(s);
    await markHeard(9, ["a1"], 5);
    expect(await sync.run()).toBe("none"); expect(await sync.run(9)).toBe("none");
    sync.hello(9); sync.heardChanged(9, false); await sync.disconnect();
    await fakeBrowser.storage.local.set({ [SYNC_TOKEN]: TOKEN, [SYNC_STATE]: { fanId: 9, heardSeq: 0, pushedAt: 0, syncedAt: 0 } });
    const off = make(s, null);
    expect(await off.run(9)).toBe("none"); expect(await off.connect(TOKEN)).toEqual({ ok: false, why: "unreachable" });
    expect(s.calls).toEqual([]);
  });

  it("a pasted token is checked with the server, kept, and the first sync merges what both sides hold", async () => {
    const s = fakeServer(); s.rows.push(["t70", 70_000]);
    await markHeard(9, ["a1", "t2"], 500);
    const sync = make(s);
    expect(await sync.connect(TOKEN)).toEqual({ ok: true, fanId: 9 });
    expect((await fakeBrowser.storage.local.get(SYNC_TOKEN))[SYNC_TOKEN]).toBe(TOKEN);
    expect(await readHeard(9)).toEqual({ a1: 500, t2: 500, t70: 70 });            // the server's ms land as seconds
    expect(s.rows).toEqual([["t70", 70_000], ["a1", 500_000], ["t2", 500_000]]);   // the device's seconds leave as ms
    expect(await state()).toMatchObject({ fanId: 9, heardSeq: 3, pushedAt: now, syncedAt: now });
    expect(s.calls.every((c) => c.auth === `Bearer ${TOKEN}`)).toBe(true);
  });

  it("a token the server refuses, or one that is not a token, is not kept", async () => {
    const s = fakeServer(); const sync = make(s);
    s.set({ mode: "refuse" });
    expect(await sync.connect(TOKEN)).toEqual({ ok: false, why: "refused" });
    expect(await sync.connect("hello")).toEqual({ ok: false, why: "refused" });
    expect(await sync.connect(`bp_${"a".repeat(43)} extra`)).toEqual({ ok: false, why: "refused" });
    s.set({ mode: "down" });
    expect(await sync.connect(TOKEN)).toEqual({ ok: false, why: "unreachable" });
    expect(await fakeBrowser.storage.local.get([SYNC_TOKEN, SYNC_STATE])).toEqual({});
    expect(s.calls.length).toBe(2);   // the malformed ones never left
  });

  it("two devices that marked things while apart end with the union after one sync each, and a second sync changes nothing", async () => {
    const s = fakeServer();
    // The phone, as the server saw it; then this laptop with its own marks.
    s.rows.push(["a50", 50_000], ["t51", 51_000]);
    await markHeard(9, ["a1"], 100);
    const sync = make(s); await sync.connect(TOKEN);
    expect(Object.keys(await readHeard(9)).sort()).toEqual(["a1", "a50", "t51"]);
    expect(s.rows.map((r) => r[0]).sort()).toEqual(["a1", "a50", "t51"]);
    const before = s.calls.length; const written = (await fakeBrowser.storage.local.get("heard:9"))["heard:9"];
    now += 120_000;
    expect(await sync.run(9)).toBe("ok");
    expect(s.calls.slice(before).filter((c) => c.path === "/sync/heard").map((c) => c.body)).toEqual([{ since: 3, add: [] }]);
    expect((await fakeBrowser.storage.local.get("heard:9"))["heard:9"]).toEqual(written);
  });

  it("sends only what was marked since the last push, and what it pulled is never sent back", async () => {
    const s = fakeServer(); const sync = make(s); await sync.connect(TOKEN);
    s.rows.push(["a50", 50_000]);                       // another device
    now += 60_000; await markHeard(9, ["a2"], Math.floor(now / 1000));
    now += 1_000; await sync.run(9);
    expect(heardCalls(s).at(-1)!.body).toEqual({ since: 0, add: [["a2", Math.floor((now - 1_000) / 1000) * 1000]] });
    now += 60_000; await sync.run(9);
    expect(heardCalls(s).at(-1)!.body).toEqual({ since: 2, add: [] });
  });

  it("a pull is read page by page", async () => {
    const s = fakeServer(); for (let i = 1; i <= 7; i++) s.rows.push([`a${i}`, i * 1_000]); s.set({ page: 3 });
    const sync = make(s); await sync.connect(TOKEN);
    expect(Object.keys(await readHeard(9)).length).toBe(7);
    expect((await state())!.heardSeq).toBe(7);
  });

  it("a failed push leaves the watermark where it was, and the next sync sends the same marks", async () => {
    const s = fakeServer(); const sync = make(s); await sync.connect(TOKEN);
    const first = (await state())!;
    now += 60_000; await markHeard(9, ["a2"], Math.floor(now / 1000));
    s.set({ mode: "down" });
    expect(await sync.run(9)).toBe("unreachable");
    expect(await state()).toEqual({ ...first, error: "unreachable" });
    s.set({ mode: "ok" }); now += 60_000;
    expect(await sync.run(9)).toBe("ok");
    expect(s.rows.map((r) => r[0])).toEqual(["a2"]);
    expect((await state())!.error).toBeUndefined();
  });

  it("a replaced token goes quiet until the next browser start", async () => {
    const s = fakeServer(); const sync = make(s); await sync.connect(TOKEN);
    await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 } });
    s.set({ token: `bp_${"b".repeat(43)}` });
    expect(await sync.run(9)).toBe("refused");
    expect((await state())!.error).toBe("refused");
    const n = s.calls.length;
    expect(await sync.run(9)).toBe("quiet"); expect(await make(s).run(9)).toBe("quiet");   // this worker, and the next one
    expect(s.calls.length).toBe(n);
    await fakeBrowser.storage.local.set({ session: { id: "s2", startedAt: 2 } });
    expect(await sync.run(9)).toBe("refused"); expect(s.calls.length).toBe(n + 1);          // once per browser start
    expect(await readHeard(9)).toEqual({});                                                 // local data is untouched
  });

  it("a token for another Bandcamp account pushes and pulls nothing", async () => {
    const s = fakeServer(9); const sync = make(s); await sync.connect(TOKEN);
    await markHeard(4, ["a1"], Math.floor(now / 1000)); s.rows.push(["a50", 50_000]);
    const n = s.calls.length;
    expect(await sync.run(4)).toBe("other-account");
    expect(s.calls.length).toBe(n);
    expect((await state())!.error).toBe("other-account");
    expect(await readHeard(4)).toEqual({ a1: Math.floor(now / 1000) }); expect(await readHeard(9)).toEqual({});
    expect(await sync.run(9)).toBe("ok");                                 // back on the token's own account
    expect((await state())!.error).toBeUndefined();
  });

  it("an answer of another shape is a failure, and none of it is written", async () => {
    const s = fakeServer(); const sync = make(s); await sync.connect(TOKEN);
    s.set({ mode: "garbage" });
    expect(await sync.run(9)).toBe("unreachable");
    expect(await readHeard(9)).toEqual({});
  });

  it("a sync that fails part way writes nothing it pulled, so no mark still to be sent can be pushed out by the cap", async () => {
    const s = fakeServer(); s.rows.push(["a900001", 9_000], ["a900002", 9_000]);
    const mine = Array.from({ length: 6_000 }, (_, i) => `t${i + 1}`);
    await markHeard(9, mine, 500);
    await fakeBrowser.storage.local.set({ [SYNC_TOKEN]: TOKEN, [SYNC_STATE]: { fanId: 9, heardSeq: 0, pushedAt: 0, syncedAt: 0 } });
    const sync = make(s);
    s.set({ failOn: 2 });                                              // the first 5,000 go up; the second request fails
    expect(await sync.run(9)).toBe("unreachable");
    expect(Object.keys(await readHeard(9)).length).toBe(6_000);        // nothing pulled was written
    expect((await state())!.pushedAt).toBe(0);
    s.set({ failOn: 0 });
    expect(await sync.run(9)).toBe("ok");
    expect(s.rows.length).toBe(6_002);                                 // every local mark arrived
    expect(Object.keys(await readHeard(9)).length).toBe(6_002);
  });

  it("a time from the server more than a day ahead is an answer of another shape: nothing is written", async () => {
    const s = fakeServer(); s.rows.push(["a1", 100_000], ["a2", now + 2 * 86_400_000]);
    await fakeBrowser.storage.local.set({ [SYNC_TOKEN]: TOKEN, [SYNC_STATE]: { fanId: 9, heardSeq: 0, pushedAt: 0, syncedAt: 0 } });
    expect(await make(s).run(9)).toBe("unreachable");
    expect(await readHeard(9)).toEqual({});
  });

  it("a page for another account that arrives while a sync is in flight is still told so, with no second sync", async () => {
    const s = fakeServer(); const sync = make(s); await sync.connect(TOKEN);
    let open: () => void = () => undefined; s.set({ gate: new Promise<void>((r) => { open = r; }) });
    now += 120_000; const n = heardCalls(s).length;
    const first = sync.run(9); const second = sync.run(4);
    await new Promise((r) => setTimeout(r, 5)); open();
    expect(await first).toBe("ok"); expect(await second).toBe("other-account");
    expect(heardCalls(s).length).toBe(n + 1);
    expect((await state())!.error).toBe("other-account");
  });

  it("a new token pasted while a sync under the old one is in flight ends with the new token's state", async () => {
    const s = fakeServer(9); const sync = make(s); await sync.connect(TOKEN);
    let open: () => void = () => undefined; s.set({ gate: new Promise<void>((r) => { open = r; }) });
    now += 120_000; const stale = sync.run(9);
    await new Promise((r) => setTimeout(r, 5));
    const next = `bp_${"c".repeat(43)}`; s.set({ token: next });
    const connecting = sync.connect(next);
    await new Promise((r) => setTimeout(r, 5)); open(); s.set({ gate: null });
    await stale; expect(await connecting).toEqual({ ok: true, fanId: 9 });
    expect((await fakeBrowser.storage.local.get(SYNC_TOKEN))[SYNC_TOKEN]).toBe(next);
    const st = (await state())!;
    expect(st.error).toBeUndefined(); expect(st.syncedAt).toBe(now);
  });

  it("disconnecting forgets the token and the cursor and keeps every mark", async () => {
    const s = fakeServer(); await markHeard(9, ["a1"], 5); const sync = make(s); await sync.connect(TOKEN);
    await sync.disconnect();
    expect(await fakeBrowser.storage.local.get([SYNC_TOKEN, SYNC_STATE])).toEqual({});
    expect(await readHeard(9)).toEqual({ a1: 5 });
    const n = s.calls.length; expect(await sync.run(9)).toBe("none"); expect(s.calls.length).toBe(n);
  });

  it("a request body is its named fields and nothing else", () => {
    let seed = 7; const rnd = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
    for (let i = 0; i < 200; i++) {
      const add = Array.from({ length: Math.floor(rnd() * 6) }, () => [`${rnd() < 0.5 ? "a" : "t"}${Math.floor(rnd() * 1e9) + 1}`, Math.floor(rnd() * 2e12) + 1] as [string, number]);
      const body = heardBody(Math.floor(rnd() * 1e6), add);
      expect(body).toMatch(/^\{"since":\d+,"add":\[(\["[at]\d{1,16}",\d+\],?)*\]\}$/);
      expect(Object.keys(JSON.parse(body) as object)).toEqual(["since", "add"]);
    }
    expect(() => heardBody(0, [["https://bandcamp.com/x", 1]])).toThrow();
    expect(() => heardBody(0, [["a1", 1.5]])).toThrow();
    expect(() => heardBody(-1, [])).toThrow();
  });

  it("020: the Like this body is seeds and buyers and nothing else, within its limits", () => {
    expect(likeBody([["a", 10], ["t", 7]])).toBe('{"seeds":[["a",10],["t",7]]}');
    expect(likeBody([["a", 10]], [5, 6])).toBe('{"seeds":[["a",10]],"buyers":[5,6]}');
    // 027 slice C: the engine is written only when it is Nearby albums, so an older server sees today's ask; buyers never go with it.
    expect(likeBody([["a", 10]], undefined, "near")).toBe('{"seeds":[["a",10]],"engine":"near"}');
    expect(likeBody([["a", 10]], undefined, "walk")).toBe('{"seeds":[["a",10]]}');
    expect(() => likeBody([["a", 10]], [5], "near")).toThrow("buyers");
    expect(() => likeBody([["a", 10]], undefined, "Near" as never)).toThrow("engine");
    // Whatever rides along in memory stays there: the body is built field by field (AC-10: never a title, never an address).
    expect(likeBody([Object.assign(["a", 10] as ["a", number], { title: "SECRET", url: "https://x.example" })])).toBe('{"seeds":[["a",10]]}');
    const seeds = (n: number) => Array.from({ length: n }, (_, i): ["a", number] => ["a", i + 1]);
    const fans = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
    expect(() => likeBody(seeds(20), fans(200))).not.toThrow();
    expect(() => likeBody([])).toThrow(); expect(() => likeBody(seeds(21))).toThrow();
    expect(() => likeBody(seeds(1), fans(201))).toThrow(); expect(() => likeBody(seeds(1), [])).toThrow();
    for (const bad of [["x", 1], ["a", 1.5], ["a", 0], ["a", -1], ["a", "1"], ["a", 1, 2], ["a"]]) expect(() => likeBody([bad as never]), JSON.stringify(bad)).toThrow();
    for (const bad of [1.5, 0, -3, "7", null]) expect(() => likeBody(seeds(1), [bad as never]), String(bad)).toThrow();
  });

  it("020: a refusal another caller met is written by the sync alone: quiet for this session, the cursors as they were", async () => {
    const s = fakeServer(); const sync = make(s);
    await sync.refused(); expect(await state()).toBeUndefined();          // not connected: nothing to mark
    s.rows.push(["a50", 50_000]); await sync.connect(TOKEN);
    await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 } });
    const before = (await state())!; expect(before.heardSeq).toBe(1);
    await sync.refused();
    expect(await state()).toEqual({ ...before, error: "refused", refusedIn: "s1" });
    const n = s.calls.length; expect(await sync.run(9)).toBe("quiet"); expect(s.calls.length).toBe(n);
  });

  describe("slice D: Not for me and the listen log", () => {
    const NEG = "recommend:negatives:9";
    const hidden = async () => { const r = (await fakeBrowser.storage.local.get(NEG))[NEG] as { items: string[]; fans: number[] } | undefined; return { items: r?.items ?? [], fans: r?.fans ?? [] }; };
    const hide = async (items: string[], fans: number[] = []) => fakeBrowser.storage.local.set({ [NEG]: { writtenAt: 1, items, fans } });

    it("what was hidden here goes up, what was hidden elsewhere comes down, and both devices end with the same list", async () => {
      const s = fakeServer(); s.neg.add("item:a50"); s.bump();
      await hide(["a1"], [77]);
      const sync = make(s); await sync.connect(TOKEN);
      expect(await hidden()).toEqual({ items: ["a50", "a1"], fans: [77] });
      expect([...s.neg].sort()).toEqual(["fan:77", "item:a1", "item:a50"]);
      const n = s.calls.filter((c) => c.path === "/sync/negatives").length;
      now += 120_000; await sync.run(9);
      expect(s.calls.filter((c) => c.path === "/sync/negatives").at(-1)!.body).toMatchObject({ add: [], remove: [] });   // nothing changed: nothing is sent again
      expect(s.calls.filter((c) => c.path === "/sync/negatives").length).toBe(n + 1);
    });
    it("a removal and a Clear travel; what the other device hid meanwhile stays", async () => {
      const s = fakeServer(); await hide(["a1", "a2"]); const sync = make(s); await sync.connect(TOKEN);
      await hide(["a2"]);                                   // un-hidden here
      now += 120_000; await sync.run(9);
      expect([...s.neg]).toEqual(["item:a2"]);
      s.neg.add("item:a9"); s.bump();                       // another device hides a9
      await fakeBrowser.storage.local.remove(NEG);          // Clear here
      now += 120_000; await sync.run(9);
      expect([...s.neg]).toEqual(["item:a9"]); expect(await hidden()).toEqual({ items: ["a9"], fans: [] });
    });
    it("a server that is away leaves the hidden list as it is, to be sent next time", async () => {
      const s = fakeServer(); const sync = make(s); await sync.connect(TOKEN);
      await hide(["a1"]); s.set({ mode: "down" });
      now += 120_000; expect(await sync.run(9)).toBe("unreachable");
      expect(await hidden()).toEqual({ items: ["a1"], fans: [] });
      s.set({ mode: "ok" }); now += 120_000; expect(await sync.run(9)).toBe("ok");
      expect([...s.neg]).toEqual(["item:a1"]);
    });
    it("a list longer than this device keeps is not cut on the server: what the cap drops here is never sent as a removal", async () => {
      const s = fakeServer(); for (let i = 1; i <= 2_500; i++) s.neg.add(`item:a${i}`); s.bump();
      const sync = make(s); await sync.connect(TOKEN);
      expect((await hidden()).items.length).toBe(2_500);                         // the cap here is the server's: nothing is cut
      now += 120_000; expect(await sync.run(9)).toBe("ok");
      now += 120_000; await hide([...(await hidden()).items, "a9001"]); expect(await sync.run(9)).toBe("ok");
      expect(s.neg.size).toBe(2_501);                                            // nothing un-hidden for the other devices
      expect(s.calls.filter((c) => c.path === "/sync/negatives").every((c) => (c.body as { remove: unknown[] }).remove.length === 0)).toBe(true);
    });
    it("a hidden list that cannot be read is not a Clear: nothing is removed anywhere", async () => {
      const s = fakeServer(); await hide(["a1", "a2"]); const sync = make(s); await sync.connect(TOKEN);
      await fakeBrowser.storage.local.set({ [NEG]: { items: "corrupt" } });
      now += 120_000; expect(await sync.run(9)).toBe("ok");
      expect([...s.neg].sort()).toEqual(["item:a1", "item:a2"]);
      expect((await fakeBrowser.storage.local.get(NEG))[NEG]).toEqual({ items: "corrupt" });
    });
    it("a play dated ahead of now is left out, so it cannot make every later sync fail", async () => {
      const s = fakeServer(); const plays = [{ key: "a1", at: now + 3 * 86_400_000, seconds: 5, outcome: "ended" as const }, { key: "a2", at: now - 3, seconds: 5, outcome: "ended" as const }];
      const sync = new Sync({ server: SERVER, fetch: s.fetchFn, now: () => now, listens: async () => plays });
      await sync.connect(TOKEN);
      expect(s.listens.map((l) => l[0])).toEqual(["a2"]);
    });
    it("plays are sent with their item, time, seconds, ending and list, once each, and never fetched", async () => {
      const s = fakeServer(); const plays = [{ id: 1, key: "a10", at: now - 5_000, seconds: 212.4, outcome: "ended" as const, origin: "albums@014" }, { id: 2, key: "t11", at: now - 1_000, seconds: 4, outcome: "skipped" as const }];
      const sync = new Sync({ server: SERVER, fetch: s.fetchFn, now: () => now, listens: async (since) => plays.filter((p) => p.at >= since) });
      await sync.connect(TOKEN);
      expect(s.listens).toEqual([["a10", now - 5_000, 212, "ended", "albums@014", "web", "a10", null], ["t11", now - 1_000, 4, "skipped", null, "web", null, null]]);
      now += 120_000; plays.push({ id: 3, key: "a12", at: now - 100, seconds: 60, outcome: "ended" as const, origin: "feed" });
      await sync.run(9);
      expect(s.listens.map((l) => l[0])).toEqual(["a10", "t11", "a12"]);
      expect(s.calls.every((c) => c.path !== "/sync/listens" || Object.keys(c.body as object).join() === "rows")).toBe(true);
      const sent = s.calls.filter((c) => c.path === "/sync/listens").length;
      now += 120_000; await sync.run(9);
      expect(s.calls.filter((c) => c.path === "/sync/listens").length).toBe(sent);   // nothing new: no request
    });
    it("a play with a malformed key, or a list name that is not a short code, is not sent", async () => {
      const s = fakeServer(); const plays = [{ key: "nope", at: now - 5, seconds: 5, outcome: "ended" as const }, { key: "a1", at: now - 4, seconds: 5, outcome: "ended" as const, origin: "A title, by an artist" }, { key: "a3", at: now - 2, seconds: 5, outcome: "ended" as const, origin: "Untrue" }, { key: "a2", at: now - 3, seconds: 5, outcome: "ended" as const, origin: "feed" }];
      const sync = new Sync({ server: SERVER, fetch: s.fetchFn, now: () => now, listens: async () => plays });
      await sync.connect(TOKEN);
      expect([...s.listens].sort((x, y) => String(x[0]).localeCompare(String(y[0])))).toEqual([["a1", now - 4, 5, "ended", null, "web", "a1", null], ["a2", now - 3, 5, "ended", "feed", "web", "a2", null], ["a3", now - 2, 5, "ended", null, "web", "a3", null]]);
    });
    it("2026-11-20: a play goes up as the track that sounded with its album and length; the whole log goes up once so older rows get their fields", async () => {
      const s = fakeServer();
      const plays = [{ key: "a10", at: now - 9 * 86_400_000, seconds: 30, outcome: "ended" as const }, { key: "a10", at: now - 1_000, seconds: 40, outcome: "skipped" as const, origin: "feed", track: 11, album: 10, duration: 200 }];
      const sync = new Sync({ server: SERVER, fetch: s.fetchFn, now: () => now, listens: async (since) => plays.filter((p) => p.at >= since) });
      await fakeBrowser.storage.local.set({ [SYNC_STATE]: { fanId: 9, heardSeq: 0, pushedAt: 0, syncedAt: 0, listenAt: now - 1_000 }, [SYNC_TOKEN]: TOKEN });
      now += 120_000; await sync.run(9);   // a device that synced before this change: its whole log, once
      expect(s.listens).toEqual([["a10", now - 120_000 - 9 * 86_400_000, 30, "ended", null, "web", "a10", null], ["t11", now - 121_000, 40, "skipped", "feed", "web", "a10", 200]]);
      const sent = s.calls.filter((c) => c.path === "/sync/listens").length;
      now += 120_000; await sync.run(9);
      expect(s.calls.filter((c) => c.path === "/sync/listens").length).toBe(sent);   // once only
    });
    it("2026-11-20: wishlist and cart adds go up once each, with their time and this device", async () => {
      const s = fakeServer(); const sync = make(s);
      await fakeBrowser.storage.local.set({ "metrics:9": { v: 1, actions: [["a10", "wishlist", now - 5_000], ["t11", "cart", now - 1_000]] } });
      await sync.connect(TOKEN);
      expect(s.actions).toEqual([["a10", "wishlist", now - 5_000, "web"], ["t11", "cart", now - 1_000, "web"]]);
      const sent = s.calls.filter((c) => c.path === "/sync/actions").length;
      now += 120_000; await sync.run(9);
      expect(s.calls.filter((c) => c.path === "/sync/actions").length).toBe(sent);   // nothing new: no request
    });
    it("the extension neither reads nor writes playlists (AC-28)", async () => {
      const { readdirSync, readFileSync, statSync } = await import("node:fs");
      const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = `${d}/${f}`; return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) ? [p] : []; });
      for (const f of [...walk("src"), ...walk("entrypoints")]) expect(readFileSync(f, "utf8"), f).not.toContain("/sync/playlists");
    });
  });

  it("the shared fixture: every valid mark makes a body and every invalid one is refused", async () => {
    const { readFileSync } = await import("node:fs");
    const fx = JSON.parse(readFileSync("tests/fixtures/heard-pairs.json", "utf8")) as { valid: Array<[string, number]>; invalid: unknown[] };
    expect(JSON.parse(heardBody(0, fx.valid))).toEqual({ since: 0, add: fx.valid });
    for (const bad of fx.invalid) expect(() => heardBody(0, [bad as [string, number]]), JSON.stringify(bad)).toThrow();
  });

  describe("when it runs", () => {
    it("a page load syncs when the last one is more than a minute old, and a sync in flight is not started twice", async () => {
      const s = fakeServer(); const sync = make(s); await sync.connect(TOKEN);
      const n = heardCalls(s).length;
      sync.hello(9); await sync.idle();
      expect(heardCalls(s).length).toBe(n);                 // synced a moment ago
      now += 61_000;
      sync.hello(9); sync.hello(9); void sync.run(9); await sync.idle();
      expect(heardCalls(s).length).toBe(n + 1);
    });
    it("a mark made here syncs five seconds later, once for a burst; a mark that arrived by sync starts nothing", async () => {
      vi.useFakeTimers();
      const s = fakeServer(); const sync = make(s); await sync.connect(TOKEN);
      const n = heardCalls(s).length;
      sync.heardChanged(9, true);
      await vi.advanceTimersByTimeAsync(6_000); await sync.idle();
      expect(heardCalls(s).length).toBe(n);
      sync.heardChanged(9, false); await vi.advanceTimersByTimeAsync(2_000); sync.heardChanged(9, false);
      await vi.advanceTimersByTimeAsync(4_900); expect(heardCalls(s).length).toBe(n);
      await vi.advanceTimersByTimeAsync(200); await sync.idle();
      expect(heardCalls(s).length).toBe(n + 1);
    });
    it("the worker's start syncs once and listens for marks; nothing runs on a timer of its own", async () => {
      vi.useFakeTimers();
      const s = fakeServer(); const first = make(s); await first.connect(TOKEN);
      const n = heardCalls(s).length; now += 120_000;
      const sync = make(s); const stop = sync.start(); await sync.idle();
      expect(heardCalls(s).length).toBe(n + 1);
      await vi.advanceTimersByTimeAsync(3_600_000); await sync.idle();
      expect(heardCalls(s).length).toBe(n + 1);
      await markHeard(9, ["a3"], Math.floor(now / 1000));
      await vi.advanceTimersByTimeAsync(5_100); await sync.idle();
      expect(heardCalls(s).length).toBe(n + 2); expect(s.rows.map((r) => r[0])).toContain("a3");
      await addSynced(9, [["a4", 4]]);
      await vi.advanceTimersByTimeAsync(6_000); await sync.idle();
      expect(heardCalls(s).length).toBe(n + 2);
      stop();
    });
  });

  it("the status line", () => {
    const base: SyncState = { fanId: 9, heardSeq: 3, pushedAt: 0, syncedAt: 0 };
    expect(statusLine(null, 0, 1_000)).toBe("Not connected");
    expect(statusLine(base, 0, 1_000)).toBe("First sync running");
    expect(statusLine({ ...base, syncedAt: 1_000 }, 0, 31_000)).toBe("Synced just now");
    expect(statusLine({ ...base, syncedAt: 1_000 }, 0, 1_000 + 2 * 60_000)).toBe("Synced 2 min ago");
    expect(statusLine({ ...base, syncedAt: 1_000 }, 0, 1_000 + 3 * 3_600_000)).toBe("Synced 3 h ago");
    expect(statusLine({ ...base, syncedAt: 1_000, error: "unreachable" }, 3, 5_000)).toBe("3 changes waiting. Cannot reach the server.");
    expect(statusLine({ ...base, syncedAt: 1_000, error: "unreachable" }, 1, 5_000)).toBe("1 change waiting. Cannot reach the server.");
    expect(statusLine({ ...base, syncedAt: 1_000, error: "unreachable" }, 0, 5_000)).toBe("Cannot reach the server.");
    expect(statusLine({ ...base, error: "refused" }, 0, 5_000)).toBe("Not connected. That token no longer works.");
    expect(statusLine({ ...base, error: "other-account" }, 0, 5_000)).toBe("This token belongs to another Bandcamp account.");
  });
});
