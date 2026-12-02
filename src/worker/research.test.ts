// The worker's research module (development build only): the scenes relay. The research fetcher's relay left with spec 024.
import { describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { PORT_SCENES, ScenesRelay, validScenes } from "./research";

const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const f = join(dir, n); return statSync(f).isDirectory() ? walk(f) : [f]; });

class Port {
  name: string = PORT_SCENES; sent: unknown[] = []; disconnected = false;
  private msg: Array<(m: unknown) => void> = []; private gone: Array<() => void> = [];
  constructor(public sender: { id: string; url: string }) {}
  onMessage = { addListener: (cb: (m: unknown) => void) => { this.msg.push(cb); } };
  onDisconnect = { addListener: (cb: () => void) => { this.gone.push(cb); } };
  postMessage(m: unknown) { this.sent.push(m); }
  disconnect() { this.disconnected = true; }
  receive(m: unknown) { for (const cb of this.msg) cb(m); }
  close() { for (const cb of this.gone) cb(); }
}

// Spec 024 AC-29: the crawl's calls are made by the worker on the Whatbox slot (ml/crawler/worker). Nothing in the
// extension asks a queue for work or makes a research call, in any build.
describe("024: the research fetcher is gone", () => {
  it("no file of the extension opens, accepts or switches on a research port", () => {
    const files = [...walk("src"), ...walk("entrypoints")].filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith(".test.ts") && !f.endsWith(".test.tsx"));
    expect(files.length).toBeGreaterThan(50);
    const hits = files.filter((f) => /bandpass\/research|research:fetcher|ResearchRelay|startResearchFetcher|researchFetch\b/.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
    expect(existsSync("src/research/fetcher.ts")).toBe(false);
  });
  it("the worker's research module keeps the scenes relay and nothing of the fetcher's", async () => {
    expect(Object.keys(await import("./research")).sort()).toEqual(["PORT_SCENES", "RESEARCH_SERVICE", "ScenesRelay", "validScenes"]);
  });
});

describe("016: ScenesRelay", () => {
  it("006: no scores yet is remembered for the hour, so each tab does not ask the server again; a server that did not answer is asked again", async () => {
    let calls = 0; const from: unknown = "none";
    const relay = new ScenesRelay({ ownId: "me", service: "http://127.0.0.1:8787", fetch: vi.fn(async () => new Response("{}")), source: async () => { calls++; return from; } });
    const ask = async () => { const p = new Port({ id: "me", url: "https://bandcamp.com/someone" }); relay.accept(p); p.receive({ type: "scenes" }); await vi.waitFor(() => expect(p.sent.length).toBe(1)); return p.sent[0]; };
    // "none" travels to the page, which says "No scenes yet" and not that the server did not answer (the live pass, 2026-11-19).
    expect(await ask()).toEqual({ type: "scenes", failed: true, none: true }); expect(await ask()).toEqual({ type: "scenes", failed: true, none: true });
    expect(calls).toBe(1);
    const down = new ScenesRelay({ ownId: "me", service: "http://127.0.0.1:8787", fetch: vi.fn(async () => new Response("{}")), source: async () => { calls++; return "down"; } });
    const again = async () => { const p = new Port({ id: "me", url: "https://bandcamp.com/someone" }); down.accept(p); p.receive({ type: "scenes" }); await vi.waitFor(() => expect(p.sent.length).toBe(1)); };
    calls = 0; await again(); await again(); expect(calls).toBe(2);
  });
  it("006: a source that has an answer is used instead of the laptop; one that has none for this fan leaves it to the laptop; null is no scores", async () => {
    let from: unknown = { built_at: 5, ids: [7], pct: [0.25] }; const laptop = vi.fn(async () => new Response(JSON.stringify({ ids: [5], pct: [0.9] })));
    const ask = async () => { const relay = new ScenesRelay({ ownId: "me", service: "http://127.0.0.1:8787", fetch: laptop, source: async () => from }); const p = new Port({ id: "me", url: "https://bandcamp.com/someone" }); relay.accept(p); p.receive({ type: "scenes" }); await vi.waitFor(() => expect(p.sent.length).toBe(1)); return p.sent[0]; };
    expect(await ask()).toEqual({ type: "scenes", ids: [7], pct: [0.25] }); expect(laptop).not.toHaveBeenCalled();
    from = "down"; expect(await ask()).toEqual({ type: "scenes", failed: true }); expect(laptop).not.toHaveBeenCalled();
    from = undefined; expect(await ask()).toEqual({ type: "scenes", ids: [5], pct: [0.9] }); expect(laptop).toHaveBeenCalledTimes(1);
  });
  it("answers this extension's bandcamp.com pages with the service's scores, fetched once; a down service answers failed; others are refused", async () => {
    let calls = 0; let body: unknown = { ids: [5, 6], pct: [0.9, 0.1] };
    const relay = new ScenesRelay({ ownId: "me", service: "http://127.0.0.1:8787", fetch: vi.fn(async () => { calls++; if (body instanceof Error) throw body; return new Response(JSON.stringify(body)); }) });
    const a = new Port({ id: "me", url: "https://bandcamp.com/someone" }); relay.accept(a);
    a.receive({ type: "scenes" });
    await vi.waitFor(() => expect(a.sent).toEqual([{ type: "scenes", ids: [5, 6], pct: [0.9, 0.1] }]));
    const b = new Port({ id: "me", url: "https://bandcamp.com/other" }); relay.accept(b);
    b.receive({ type: "scenes" });
    await vi.waitFor(() => expect(b.sent.length).toBe(1));
    expect(calls).toBe(1);
    const stranger = new Port({ id: "other", url: "https://bandcamp.com/x" }); relay.accept(stranger);
    expect(stranger.disconnected).toBe(true);
    const down = new ScenesRelay({ ownId: "me", service: "http://127.0.0.1:8787", fetch: vi.fn(async () => { throw new TypeError("refused"); }) });
    const c = new Port({ id: "me", url: "https://bandcamp.com/someone" }); down.accept(c);
    c.receive({ type: "scenes" });
    await vi.waitFor(() => expect(c.sent).toEqual([{ type: "scenes", failed: true }]));
    body = { ids: [1], pct: ["x"] }; // a malformed answer is a failure too
  });

  it("checks 180,000 scores in a plain loop: zod held the worker for 1.7 s at every start (2026-10-20); a bad one still fails", () => {
    const N = 180_000; const ids = Array.from({ length: N }, (_, i) => i + 1); const pct = ids.map((i) => i / N);
    validScenes({ ids, pct });
    const t = performance.now();
    expect(validScenes({ ids, pct })?.ids.length).toBe(N);
    expect(performance.now() - t).toBeLessThan(10);
    for (const bad of [{ ids: [...ids.slice(1), 0], pct }, { ids: [...ids.slice(1), 1.5], pct }, { ids, pct: [...pct.slice(1), 2] }, { ids, pct: pct.slice(1) }, { ids: "x", pct }, null])
      expect(validScenes(bad)).toBeNull();
  });
});
