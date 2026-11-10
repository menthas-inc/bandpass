// The tab's client for the worker's graph, generate and forget messages (009 AC-19): request ids,
// validated answers, and state broadcasts.
import { describe, expect, it, vi } from "vitest";
import { GraphClient } from "./client";
import type { WorkerToFeed } from "../messages";

class FakePort { sent: unknown[] = []; private cbs: Array<(m: unknown) => void> = []; postMessage(m: unknown) { this.sent.push(m); } onMessage = { addListener: (cb: (m: unknown) => void) => { this.cbs.push(cb); } }; onDisconnect = { addListener: () => undefined }; disconnect() { /* noop */ } receive(m: WorkerToFeed) { for (const cb of this.cbs) cb(m); } }

describe("GraphClient", () => {
  it("answers a read by request id, ignores an unrelated or malformed answer, and writes fire and forget", async () => {
    const port = new FakePort();
    const c = new GraphClient(() => port as never);
    const p = c.read("counts");
    const sent = port.sent[0] as { type: string; kind: string; requestId: number };
    expect(sent).toMatchObject({ type: "graphRead", kind: "counts" });
    port.receive({ type: "graph", requestId: sent.requestId + 1, counts: { fans: 9, items: 9 } });
    port.receive({ type: "nonsense" } as never);
    port.receive({ type: "graph", requestId: sent.requestId, counts: { fans: 1, items: 2 } });
    expect(await p).toMatchObject({ counts: { fans: 1, items: 2 } });
    await c.write({ items: [] });
    expect(port.sent.at(-1)).toMatchObject({ type: "graphWrite" });
  });
  it("generate sends the settings and reports state changes to a subscriber; forget answers with the bytes", async () => {
    const port = new FakePort();
    const c = new GraphClient(() => port as never);
    const states: string[] = [];
    c.onState((s) => states.push(s.state));
    c.generate(9, { what: "albums", taste: 1, seed: "all" });
    expect(port.sent.at(-1)).toMatchObject({ type: "generate", fanId: 9 });
    port.receive({ type: "generateState", state: "running" });
    port.receive({ type: "generateState", state: "done" });
    expect(states).toEqual(["running", "done"]);
    const f = c.forget();
    port.receive({ type: "forgotten", bytes: 1234 });
    expect(await f).toBe(1234);
  });
  it("a read times out with null when the worker never answers", async () => {
    vi.useFakeTimers();
    const port = new FakePort();
    const c = new GraphClient(() => port as never, { timeoutMs: 10 });
    const p = c.read("fetchStates");
    vi.advanceTimersByTime(11);
    expect(await p).toBeNull();
    vi.useRealTimers();
  });
  it("019: like sends the seed, cancelLike cancels, and Like's own state reaches its own subscribers only", () => {
    const port = new FakePort();
    const c = new GraphClient(() => port as never);
    const gen: string[] = []; const like: string[] = [];
    c.onState((s) => gen.push(s.state)); c.onLikeState((s) => like.push(s.state));
    c.like(9, { kind: "release", key: "a1", bandId: 2, title: "T", artist: "A" });
    expect(port.sent.at(-1)).toEqual({ type: "like", fanId: 9, like: { kind: "release", key: "a1", bandId: 2, title: "T", artist: "A" } });
    c.cancelLike();
    expect(port.sent.at(-1)).toEqual({ type: "cancelLike" });
    port.receive({ type: "likeState", state: "refused", reason: "build-running" });
    expect(like).toEqual(["refused"]); expect(gen).toEqual([]);
  });
});
