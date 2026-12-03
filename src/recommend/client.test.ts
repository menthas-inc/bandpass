// The tab's client for the worker's generate, like and forget messages (009 AC-19): validated answers and state broadcasts.
import { describe, expect, it } from "vitest";
import { GraphClient } from "./client";
import type { WorkerToFeed } from "../messages";

class FakePort { sent: unknown[] = []; private cbs: Array<(m: unknown) => void> = []; postMessage(m: unknown) { this.sent.push(m); } onMessage = { addListener: (cb: (m: unknown) => void) => { this.cbs.push(cb); } }; onDisconnect = { addListener: () => undefined }; disconnect() { /* noop */ } receive(m: WorkerToFeed) { for (const cb of this.cbs) cb(m); } }

describe("GraphClient", () => {
  it("027: the graph's reads and writes are gone: an answer of that kind, or a malformed one, is dropped and nothing of it is sent", () => {
    const port = new FakePort();
    const c = new GraphClient(() => port as never);
    const states: string[] = []; c.onState((s) => states.push(s.state));
    c.generate(9, { what: "local" });
    port.receive({ type: "graph", requestId: 1, counts: { fans: 9, items: 9 } } as never);
    port.receive({ type: "nonsense" } as never);
    expect(states).toEqual([]);
    expect(Object.getOwnPropertyNames(GraphClient.prototype)).not.toEqual(expect.arrayContaining(["read"]));
    expect(port.sent.map((m) => (m as { type: string }).type)).toEqual(["generate"]);
  });
  it("generate sends the settings and reports state changes to a subscriber; forget answers with the bytes", async () => {
    const port = new FakePort();
    const c = new GraphClient(() => port as never);
    const states: string[] = [];
    c.onState((s) => states.push(s.state));
    c.generate(9, { what: "local" });
    expect(port.sent.at(-1)).toMatchObject({ type: "generate", fanId: 9 });
    port.receive({ type: "generateState", state: "running" });
    port.receive({ type: "generateState", state: "done" });
    expect(states).toEqual(["running", "done"]);
    const f = c.forget();
    port.receive({ type: "forgotten", bytes: 1234 });
    expect(await f).toBe(1234);
  });
  it("023 tweak, 027 B: the quiet check and its answer; a like carries its order; an answer of another shape is dropped", () => {
    const port = new FakePort();
    const c = new GraphClient(() => port as never);
    const said: boolean[] = []; c.onNewer((m) => said.push(m.newer));
    c.check(9);
    expect(port.sent.at(-1)).toEqual({ type: "recsCheck", fanId: 9 });
    port.receive({ type: "recsNewer", newer: true }); port.receive({ type: "recsNewer", newer: "yes" } as never); port.receive({ type: "recsNewer", newer: false });
    expect(said).toEqual([true, false]);
    c.like(9, { kind: "release", key: "a1", bandId: 2, title: "T", artist: "A" }, { id: "00000000000000aa", seeds: ["a1"], order: "taste", reversed: true });
    expect(port.sent.at(-1)).toEqual({ type: "like", fanId: 9, like: { kind: "release", key: "a1", bandId: 2, title: "T", artist: "A" }, id: "00000000000000aa", seeds: ["a1"], order: "taste", reversed: true });
  });
  it("020: like sends the seed with the keys to ask by, and Like's own state reaches its own subscribers only", () => {
    const port = new FakePort();
    const c = new GraphClient(() => port as never);
    const gen: string[] = []; const like: string[] = [];
    c.onState((s) => gen.push(s.state)); c.onLikeState((s) => like.push(s.state));
    const lists: string[] = []; c.onLikeList((m) => lists.push(m.id));
    c.like(9, { kind: "release", key: "a1", bandId: 2, title: "T", artist: "A" }, { id: "00000000000000aa", seeds: ["a1"] });
    expect(port.sent.at(-1)).toEqual({ type: "like", fanId: 9, id: "00000000000000aa", like: { kind: "release", key: "a1", bandId: 2, title: "T", artist: "A" }, seeds: ["a1"] });
    port.receive({ type: "likeState", state: "failed", reason: "empty", id: "00000000000000aa" });
    expect(like).toEqual(["failed"]); expect(gen).toEqual([]);
    // 027: the list is a message of its own, to this tab's subscribers; one of another shape is dropped.
    port.receive({ type: "likeList", id: "00000000000000aa", builtAt: 1, releases: [] });
    port.receive({ type: "likeList", id: "a1", builtAt: 1, releases: [] } as never);
    expect(lists).toEqual(["00000000000000aa"]); expect(like).toEqual(["failed"]);
  });
});
