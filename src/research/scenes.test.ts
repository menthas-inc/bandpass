// 016: the tab's one ask for the scene scores: a map on an answer, null on a failure, a malformed answer or silence.
import { describe, expect, it } from "vitest";
import { loadScenes } from "./scenes";

const port = (answer: unknown) => {
  let cb: ((m: unknown) => void) | null = null;
  return { sent: [] as unknown[], disconnected: false, onMessage: { addListener: (f: (m: unknown) => void) => { cb = f; } }, postMessage(m: unknown) { this.sent.push(m); if (answer !== undefined) queueMicrotask(() => cb?.(answer)); }, disconnect() { this.disconnected = true; } };
};

describe("loadScenes (016)", () => {
  it("asks once and maps album ids to percentiles; a failure, a malformed answer or silence is null", async () => {
    const p = port({ type: "scenes", ids: [5, 6], pct: [0.9, 0.1] });
    expect(await loadScenes(() => p)).toEqual(new Map([[5, 0.9], [6, 0.1]]));
    expect(p.sent).toEqual([{ type: "scenes" }]); expect(p.disconnected).toBe(true);
    expect(await loadScenes(() => port({ type: "scenes", failed: true }))).toBeNull();
    expect(await loadScenes(() => port({ type: "scenes", failed: true, none: true }))).toBe("none");   // 006: the server has built none yet
    expect(await loadScenes(() => port({ type: "scenes", ids: [1, 2], pct: [0.5] }))).toBeNull();
    expect(await loadScenes(() => port(undefined), 20)).toBeNull();
  });
});
