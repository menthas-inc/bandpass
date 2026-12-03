// 027 task 0.1: the plays sync reads the listen log out of the graph's database; the graph's cleanup must not cost it a row.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { GraphStore } from "../recommend/graphStore";
import { graphCounts, seedGraph } from "../../tests/graphRaw";
import { Sync } from "./heard";

const TOKEN = `bp_${"a".repeat(43)}`;
/** The server as far as a first sync needs it; the plays it was sent are kept. */
function server() {
  const sent: unknown[][] = [];
  const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url)).pathname; const body = init?.body ? JSON.parse(String(init.body)) as { rows?: unknown[][] } : {};
    const answer = path === "/me" ? { fanId: 9 } : path === "/sync/listens" ? (sent.push(...(body.rows ?? [])), { stored: body.rows?.length ?? 0 }) : path === "/sync/actions" ? { stored: 0 } : path === "/sync/negatives" ? { seq: 0 } : { seq: 0, add: [], more: false };
    return new Response(JSON.stringify(answer), { status: 200 });
  }) as typeof fetch;
  return { sent, fetchFn };
}

describe("027: the plays sync across the graph's cleanup", () => {
  const now = 1_800_000_000_000;
  beforeEach(() => { fakeBrowser.reset(); Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true }); });
  it("sends the same plays before the cleanup and after it", async () => {
    const store = await GraphStore.open(); await seedGraph();
    for (let i = 0; i < 4; i++) await store.putListen({ key: `a${10 + i}`, at: now - 10_000 + i, seconds: 40 + i, outcome: "ended", origin: "feed", track: 100 + i, album: 10 + i, duration: 200 }, { cap: 100, maxAgeMs: 1e12 });
    const first = server();
    await new Sync({ server: "https://server.test", fetch: first.fetchFn, now: () => now, listens: (since) => store.listens(since) }).connect(TOKEN);
    expect(first.sent.length).toBe(4);
    await store.clearGraph();
    expect(await graphCounts()).toEqual([0, 0, 0, 0]);
    // A device that has not synced yet: its whole log goes up, and it is the log from before.
    fakeBrowser.reset(); const second = server();
    await new Sync({ server: "https://server.test", fetch: second.fetchFn, now: () => now, listens: (since) => store.listens(since) }).connect(TOKEN);
    expect(second.sent).toEqual(first.sent);
  });
});
