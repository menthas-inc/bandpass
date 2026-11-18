// 006 slice B: the worker's sync with the Bandpass server. The token and the heard record only; every request body is
// built from a named list of fields (AC-14), and with no token nothing is sent at all (AC-13).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { addSynced, markHeard, readHeard } from "../feed/heardStore";
import { SYNC_STATE, SYNC_TOKEN, heardBody, statusLine, type SyncState } from "./client";
import { Sync } from "./heard";

const SERVER = "https://server.test";
const TOKEN = `bp_${"a".repeat(43)}`;

/** The server's heard store for one fan, as server/state.mjs keeps it: marks once with their first time, in arrival order. */
function fakeServer(fanId = 9) {
  const rows: Array<[string, number]> = []; const calls: Array<{ path: string; body: unknown; auth: string | null }> = [];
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
    const b = body as { since: number; add: Array<[string, number]> };
    for (const [k, at] of b.add) if (!rows.some((r) => r[0] === k)) rows.push([k, at]);
    const after = rows.slice(b.since); const more = after.length > page; const out = after.slice(0, page);
    const sent = new Set(b.add.map((m) => m[0]));
    return new Response(JSON.stringify({ seq: b.since + out.length, add: out.filter((r) => !sent.has(r[0])), more }), { status: 200 });
  });
  return { rows, calls, fetchFn: fetchFn as unknown as typeof fetch, set: (o: { mode?: typeof mode; token?: string; page?: number; failOn?: number; gate?: Promise<void> | null }) => { mode = o.mode ?? mode; token = o.token ?? token; page = o.page ?? page; failOn = o.failOn ?? failOn; if (o.gate !== undefined) gate = o.gate; } };
}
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
    expect(await state()).toEqual({ fanId: 9, heardSeq: 3, pushedAt: now, syncedAt: now });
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
    expect(s.calls.slice(before).map((c) => c.body)).toEqual([{ since: 3, add: [] }]);
    expect((await fakeBrowser.storage.local.get("heard:9"))["heard:9"]).toEqual(written);
  });

  it("sends only what was marked since the last push, and what it pulled is never sent back", async () => {
    const s = fakeServer(); const sync = make(s); await sync.connect(TOKEN);
    s.rows.push(["a50", 50_000]);                       // another device
    now += 60_000; await markHeard(9, ["a2"], Math.floor(now / 1000));
    now += 1_000; await sync.run(9);
    expect(s.calls.at(-1)!.body).toEqual({ since: 0, add: [["a2", Math.floor((now - 1_000) / 1000) * 1000]] });
    now += 60_000; await sync.run(9);
    expect(s.calls.at(-1)!.body).toEqual({ since: 2, add: [] });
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
    now += 120_000; const n = s.calls.length;
    const first = sync.run(9); const second = sync.run(4);
    await new Promise((r) => setTimeout(r, 5)); open();
    expect(await first).toBe("ok"); expect(await second).toBe("other-account");
    expect(s.calls.length).toBe(n + 1);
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

  it("the shared fixture: every valid mark makes a body and every invalid one is refused", async () => {
    const { readFileSync } = await import("node:fs");
    const fx = JSON.parse(readFileSync("tests/fixtures/heard-pairs.json", "utf8")) as { valid: Array<[string, number]>; invalid: unknown[] };
    expect(JSON.parse(heardBody(0, fx.valid))).toEqual({ since: 0, add: fx.valid });
    for (const bad of fx.invalid) expect(() => heardBody(0, [bad as [string, number]]), JSON.stringify(bad)).toThrow();
  });

  describe("when it runs", () => {
    it("a page load syncs when the last one is more than a minute old, and a sync in flight is not started twice", async () => {
      const s = fakeServer(); const sync = make(s); await sync.connect(TOKEN);
      const n = s.calls.length;
      sync.hello(9); await sync.idle();
      expect(s.calls.length).toBe(n);                 // synced a moment ago
      now += 61_000;
      sync.hello(9); sync.hello(9); void sync.run(9); await sync.idle();
      expect(s.calls.length).toBe(n + 1);
    });
    it("a mark made here syncs five seconds later, once for a burst; a mark that arrived by sync starts nothing", async () => {
      vi.useFakeTimers();
      const s = fakeServer(); const sync = make(s); await sync.connect(TOKEN);
      const n = s.calls.length;
      sync.heardChanged(9, true);
      await vi.advanceTimersByTimeAsync(6_000); await sync.idle();
      expect(s.calls.length).toBe(n);
      sync.heardChanged(9, false); await vi.advanceTimersByTimeAsync(2_000); sync.heardChanged(9, false);
      await vi.advanceTimersByTimeAsync(4_900); expect(s.calls.length).toBe(n);
      await vi.advanceTimersByTimeAsync(200); await sync.idle();
      expect(s.calls.length).toBe(n + 1);
    });
    it("the worker's start syncs once and listens for marks; nothing runs on a timer of its own", async () => {
      vi.useFakeTimers();
      const s = fakeServer(); const first = make(s); await first.connect(TOKEN);
      const n = s.calls.length; now += 120_000;
      const sync = make(s); const stop = sync.start(); await sync.idle();
      expect(s.calls.length).toBe(n + 1);
      await vi.advanceTimersByTimeAsync(3_600_000); await sync.idle();
      expect(s.calls.length).toBe(n + 1);
      await markHeard(9, ["a3"], Math.floor(now / 1000));
      await vi.advanceTimersByTimeAsync(5_100); await sync.idle();
      expect(s.calls.length).toBe(n + 2); expect(s.rows.map((r) => r[0])).toContain("a3");
      await addSynced(9, [["a4", 4]]);
      await vi.advanceTimersByTimeAsync(6_000); await sync.idle();
      expect(s.calls.length).toBe(n + 2);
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
