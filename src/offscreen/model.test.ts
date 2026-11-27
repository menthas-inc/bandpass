// The offscreen document's relay to the model worker (009 AC-19; 023: its one run is a Like this walk): validated both ways, cancel, errors.
import { describe, expect, it } from "vitest";
import { startModelRelay, type WorkerFactory } from "./model";
import type { OffscreenToWorker, WorkerToOffscreen } from "../messages";

class FakeWorker { onmessage: ((e: MessageEvent) => void) | null = null; onerror: ((e: ErrorEvent) => void) | null = null; posted: unknown[] = []; terminated = false; postMessage(m: unknown) { this.posted.push(m); } terminate() { this.terminated = true; } emit(m: unknown) { this.onmessage?.({ data: m } as MessageEvent); } }
const snapshot = { fanId: 9, owned: [], purchasedAt: {}, wished: [], followed: [], negatives: { items: [], fans: [] }, buyers: {}, fans: [], items: {} };
const like = { kind: "release" as const, key: "a1", bandId: 2, title: "T", artist: "A" };

describe("startModelRelay", () => {
  const setup = () => {
    const workers: FakeWorker[] = [];
    const factory: WorkerFactory = () => { const w = new FakeWorker(); workers.push(w); return w; };
    const sent: OffscreenToWorker[] = [];
    const relay = startModelRelay({ postMessage: (m) => { sent.push(m as OffscreenToWorker); } }, factory);
    return { workers, sent, relay, handle: (m: WorkerToOffscreen) => relay.handle(m) };
  };
  const tick = () => new Promise((r) => setTimeout(r, 0));
  it("019: spawns the worker on like, relays its validated answer as likeResult, and terminates it after", async () => {
    const { workers, sent, handle } = setup();
    expect(handle({ type: "model", command: "like", snapshot, like, now: 1 })).toBe(true);
    await tick();
    expect(workers[0]!.posted[0]).toMatchObject({ command: "like", like });
    workers[0]!.emit({ type: "likeResult", releases: [{ key: "a3", score: 0.1, fans: 2 }], graph: { fans: 1, items: 2 } });
    expect(sent).toEqual([{ type: "likeResult", releases: [{ key: "a3", score: 0.1, fans: 2 }], graph: { fans: 1, items: 2 } }]);
    expect(workers[0]!.terminated).toBe(true);
  });
  it("a cancel, or a second ask, arriving while the stage marker is still being written stops the pending spawn: only the latest ask spawns (review 2026-09-14 evening)", async () => {
    const { workers, handle } = setup();
    handle({ type: "model", command: "like", snapshot, like, now: 1 });
    handle({ type: "model", command: "cancel" });
    await tick();
    expect(workers.length).toBe(0);
    handle({ type: "model", command: "like", snapshot, like, now: 1 });
    handle({ type: "model", command: "like", snapshot, like, now: 2 });
    await tick();
    expect(workers.length).toBe(1);
    expect(workers[0]!.posted[0]).toMatchObject({ command: "like", now: 2 });
  });
  it("2026-09-15: an input the model refuses, or an answer the relay refuses, comes back as modelError with the reason, never silence", async () => {
    const { workers, sent, handle } = setup();
    handle({ type: "model", command: "like", snapshot, like, now: 1 });
    await tick();
    workers[0]!.emit({ type: "error", reason: "snapshot: bands.3 invalid_type" });
    expect(sent.at(-1)).toEqual({ type: "modelError", reason: "snapshot: bands.3 invalid_type" });
    expect(workers[0]!.terminated).toBe(true);
    handle({ type: "model", command: "like", snapshot, like, now: 1 });
    await tick();
    workers[1]!.emit({ type: "likeResult", releases: Array.from({ length: 201 }, (_, i) => ({ key: `a${i + 1}`, score: 0.1, fans: 1 })), graph: { fans: 0, items: 0 } });
    const last = sent.at(-1) as { type: string; reason?: string };
    expect(last.type).toBe("modelError");
    expect(last.reason ?? "").toMatch(/^result: /);
  });
  it("cancel terminates the worker and says so; an error is reported as modelError", async () => {
    const { workers, sent, handle } = setup();
    handle({ type: "model", command: "like", snapshot, like, now: 1 });
    await tick();
    handle({ type: "model", command: "cancel" });
    expect(workers[0]!.terminated).toBe(true);
    handle({ type: "model", command: "like", snapshot, like, now: 1 });
    await tick();
    workers[1]!.onerror?.({ message: "boom" } as ErrorEvent);
    expect(sent.at(-1)).toEqual({ type: "modelError" });
    expect(workers[1]!.terminated).toBe(true);
  });
  it("leaves the audio messages alone", () => {
    const { handle } = setup();
    expect(handle({ type: "pause" })).toBe(false);
  });
  it("with no factory given, a development build runs the model inline in the document and still relays the answer (2026-09-14: the dev server's module worker took the extension process down)", async () => {
    const sent: unknown[] = [];
    const relay = startModelRelay({ postMessage: (m) => { sent.push(m); } });
    expect(relay.handle({ type: "model", command: "like", snapshot, like, now: 1 })).toBe(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(sent.map((m) => (m as { type: string }).type)).toEqual(["likeResult"]);
    relay.stop();
  });
});
