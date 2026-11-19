// @vitest-environment node
import "fake-indexeddb/auto";
// 006 slice B, the wire end to end: the extension's own sync code (src/sync/) against the server's own code (server/),
// over HTTP on this machine. Two devices are two saved copies of the extension's storage. No fake of either side.
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { markHeard, readHeard } from "../src/feed/heardStore";
import { SYNC_STATE, type SyncState } from "../src/sync/client";
import { Sync } from "../src/sync/heard";
import { ServerLists } from "../src/sync/lists";

interface ServerState { addFan(username: string, fanId: number): string; replaceToken(fanId: number): string; heardSync(fanId: number, since: number, add: unknown[]): { add: Array<[string, number]> } }
const load = (file: string) => import(/* @vite-ignore */ pathToFileURL(path.resolve(process.cwd(), "server", file)).href) as Promise<Record<string, never>>;

describe("006: the extension's sync against the real server", () => {
  let server: http.Server; let origin = ""; let state: ServerState; let dataDir = "";
  beforeAll(async () => {
    const { DatabaseSync } = await import("node:sqlite");
    const [{ createApp }, { State }, { Archive }] = await Promise.all([load("main.mjs"), load("state.mjs"), load("archive.mjs")]) as unknown as [{ createApp(o: object): http.RequestListener }, { State: new (db: unknown) => ServerState }, { Archive: new (db: unknown) => object }];
    state = new State(new DatabaseSync(":memory:"));
    dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-e2e-")); fs.mkdirSync(path.join(dataDir, "recs"));
    server = http.createServer(createApp({ archive: new Archive(new DatabaseSync(":memory:")), state, uploadKey: "k".repeat(43), log: () => undefined, dataDir }));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => { fs.rmSync(dataDir, { recursive: true, force: true }); server.closeAllConnections(); server.close(() => r()); }));
  beforeEach(() => fakeBrowser.reset());

  /** One device: its storage is put back before `fn` and saved after it. */
  const devices = new Map<string, Record<string, unknown>>();
  async function on<T>(name: string, fn: (sync: Sync) => Promise<T>): Promise<T> {
    fakeBrowser.reset();
    await fakeBrowser.storage.local.set(devices.get(name) ?? {});
    try { return await fn(new Sync({ server: origin })); } finally { devices.set(name, await fakeBrowser.storage.local.get(null)); }
  }
  const sec = () => Math.floor(Date.now() / 1000);

  it("two devices with one token end with the same heard record, and the server holds each mark once with its first time", async () => {
    devices.clear();
    const token = state.addFan("test-fan", 42);
    await on("laptop", async (sync) => { await markHeard(42, ["a1", "t2"], sec() - 500); expect(await sync.connect(token)).toEqual({ ok: true, fanId: 42 }); });
    await on("phone", async (sync) => {
      await markHeard(42, ["a3", "a1"], sec() - 100);                 // a1 again, later: the laptop's time stays the first
      expect(await sync.connect(token)).toEqual({ ok: true, fanId: 42 });
      expect(Object.keys(await readHeard(42)).sort()).toEqual(["a1", "a3", "t2"]);
    });
    await on("laptop", async (sync) => {
      expect(await sync.run(42)).toBe("ok");
      expect(Object.keys(await readHeard(42)).sort()).toEqual(["a1", "a3", "t2"]);
      const st = (await fakeBrowser.storage.local.get(SYNC_STATE))[SYNC_STATE] as SyncState;
      expect(st.error).toBeUndefined(); expect(st.heardSeq).toBeGreaterThan(0);
    });
    const kept = new Map(state.heardSync(42, 0, []).add);
    expect([...kept.keys()].sort()).toEqual(["a1", "a3", "t2"]);
    expect(kept.get("a1")).toBe((await on("laptop", () => readHeard(42))).a1! * 1000);
  });

  it("a replaced token is refused, and the new one syncs again; another fan's token is another account", async () => {
    devices.clear();
    const token = state.addFan("second-fan", 43);
    await on("laptop", async (sync) => { await sync.connect(token); });
    const next = state.replaceToken(43);
    await on("laptop", async (sync) => {
      await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 } });
      expect(await sync.run(43)).toBe("refused"); expect(await sync.run(43)).toBe("quiet");
      expect(await sync.connect(next)).toEqual({ ok: true, fanId: 43 });
      expect(await sync.run(42)).toBe("other-account");
    });
    expect(await on("laptop", (sync) => sync.connect(`bp_${"z".repeat(43)}`))).toEqual({ ok: false, why: "refused" });
  });

  it("slice C: a connected fan reads the list the nightly wrote, a second read is confirmed by its tag, and a fan with none is told so", async () => {
    devices.clear();
    const token = state.addFan("third-fan", 44); const other = state.addFan("fourth-fan", 45);
    const list = { built_at: 1_795_000_000_000, items: [{ album_id: 7, band_id: 9, score: 1.5, reasons: ["x"] }] };
    fs.writeFileSync(path.join(dataDir, "recs", "44.json"), JSON.stringify(list));
    await on("laptop", async (sync) => {
      await sync.connect(token);
      const lists = new ServerLists({ server: origin });
      expect(await lists.get("recs")).toEqual({ ok: true, data: list, fromCache: false });
      expect(await lists.get("recs")).toEqual({ ok: true, data: list, fromCache: false });
      expect(await lists.get("scenes")).toEqual({ ok: false, why: "none" });
    });
    await on("phone", async (sync) => { await sync.connect(other); expect(await new ServerLists({ server: origin }).get("recs")).toEqual({ ok: false, why: "none" }); });
  });

  it("020: a connected fan asks for music like a seed, and the real route's answer passes the device's own check", async () => {
    devices.clear();
    const token = state.addFan("sixth-fan", 47);
    const { likeIndex } = await load("fixtures.mjs") as unknown as { likeIndex(file: string, o: { ents: object[]; buys: number[][] }): void };
    await on("laptop", async (sync) => {
      await sync.connect(token);
      const lists = new ServerLists({ server: origin });
      expect(await lists.like([["a", 10]])).toEqual({ ok: false, why: "no-data" });          // no night has finished
      likeIndex(path.join(dataDir, "like", "index.db"), { ents: [{ id: 1 }, { id: 2, artist: "An artist", band: 5 }], buys: [1, 2, 3, 4, 5].flatMap((f) => [[1, f, 20_000], [2, f, 20_000]]) });
      expect(await lists.like([["a", 10]])).toMatchObject({ ok: true, data: { version: "like@020.1", known: 5, looked: 5, thin: true, items: [{ type: "a", id: 20, title: "T2", artist: "An artist", band: 5, fans: 5, k: 5 }] } });
      expect(await lists.like([["t", 999]], [1, 2, 3])).toMatchObject({ ok: true, data: { known: 0, looked: 0, thin: true, items: [] } });
    });
    state.replaceToken(47);
    await on("laptop", async () => { expect(await new ServerLists({ server: origin }).like([["a", 10]])).toEqual({ ok: false, why: "not-connected" }); });
  });

  it("slice D: two devices' hidden lists merge, a removal travels, and plays arrive once", async () => {
    devices.clear();
    const token = state.addFan("fifth-fan", 46); const NEG = "recommend:negatives:46";
    const plays = [{ key: "a10", at: Date.now() - 5_000, seconds: 200, outcome: "ended", origin: "feed" }];
    const hidden = async () => ((await fakeBrowser.storage.local.get(NEG))[NEG] as { items: string[] } | undefined)?.items ?? [];
    const device = (name: string, fn: (sync: Sync) => Promise<void>) => on(name, () => fn(new Sync({ server: origin, listens: async (since) => plays.filter((p) => p.at >= since) })));
    await device("laptop", async (sync) => { await fakeBrowser.storage.local.set({ [NEG]: { writtenAt: 1, items: ["a1", "a2"], fans: [] } }); await sync.connect(token); });
    await device("other", async (sync) => { await fakeBrowser.storage.local.set({ [NEG]: { writtenAt: 1, items: ["a3"], fans: [] } }); await sync.connect(token); expect((await hidden()).sort()).toEqual(["a1", "a2", "a3"]); });
    await device("laptop", async (sync) => {
      await fakeBrowser.storage.local.set({ [NEG]: { writtenAt: 2, items: ["a2"], fans: [] } });      // a1 un-hidden here, before this device has seen a3
      expect(await sync.run(46)).toBe("ok"); expect((await hidden()).sort()).toEqual(["a2", "a3"]);
    });
    await device("other", async (sync) => { expect(await sync.run(46)).toBe("ok"); expect((await hidden()).sort()).toEqual(["a2", "a3"]); });
    expect((state as unknown as { listensAdd(f: number, rows: unknown[]): { stored: number } }).listensAdd(46, [["a10", plays[0]!.at, 200, "ended", "feed"]])).toEqual({ stored: 0 });   // already there, once
  });
});
