import { describe, expect, it } from "vitest";
import { installRemoteLog } from "./remoteLog";

function rig() {
  let t = 1_000; const posts: unknown[][] = []; let tick: (() => void) | null = null;
  const seen: string[] = [];
  const target = { debug: (...a: unknown[]) => seen.push(`d ${a.join(" ")}`), log: () => undefined, info: () => undefined, warn: () => undefined, error: (...a: unknown[]) => seen.push(`e ${a.join(" ")}`) };
  const log = installRemoteLog("sw", { post: async (rows) => { posts.push(rows); }, now: () => t, every: (_ms, fn) => { tick = fn; }, target });
  return { log, posts, seen, target, advance: (ms: number) => { t += ms; }, tick: () => tick?.() };
}

describe("installRemoteLog", () => {
  it("keeps the console working and sends each line with its source and level", async () => {
    const r = rig();
    r.target.debug("[bandpass] worker: port feed");
    await r.log.flush();
    expect(r.seen).toEqual(["d [bandpass] worker: port feed"]);
    const rows = r.posts.flat() as { src: string; level: string; msg: string }[];
    expect(rows.map((x) => [x.src, x.level, x.msg])).toContainEqual(["sw", "debug", "[bandpass] worker: port feed"]);
  });

  it("records a stall when the tick comes late", async () => {
    const r = rig();
    await r.log.flush();
    r.advance(9_000);                      // a 1 s tick that came 8 s late
    r.tick(); await Promise.resolve();
    const rows = r.posts.flat() as { level: string; msg: string }[];
    expect(rows.some((x) => x.level === "stall" && /8000 ms/.test(x.msg))).toBe(true);
  });

  it("formats errors and objects, and drops nothing when the service is down", async () => {
    let up = false; const posts: unknown[][] = [];
    const none: (...a: unknown[]) => void = () => undefined;
    const target = { debug: none, log: none, info: none, warn: none, error: none };
    const log = installRemoteLog("offscreen", { post: async (rows) => { if (!up) throw new Error("down"); posts.push(rows); }, now: () => 0, every: () => undefined, target });
    target.error(new TypeError("boom"), { a: 1 });
    await log.flush();
    up = true; await log.flush();
    const msgs = (posts.flat() as { msg: string }[]).map((x) => x.msg);
    expect(msgs.some((m) => m.startsWith("TypeError: boom") && m.includes('{"a":1}'))).toBe(true);
  });
});
