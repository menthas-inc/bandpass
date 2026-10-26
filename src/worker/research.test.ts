// The research relay in the worker (dev only): asks the local research service for the next job when it is due,
// hands it to a bandcamp.com tab, and posts the raw answer back. It makes no Bandcamp call itself.
import { describe, expect, it, vi } from "vitest";
import { PORT_RESEARCH, ResearchRelay, ScenesRelay, validScenes } from "./research";

class Port {
  name = PORT_RESEARCH; sent: unknown[] = []; disconnected = false;
  private msg: Array<(m: unknown) => void> = []; private gone: Array<() => void> = [];
  constructor(public sender: { id: string; url: string }) {}
  onMessage = { addListener: (cb: (m: unknown) => void) => { this.msg.push(cb); } };
  onDisconnect = { addListener: (cb: () => void) => { this.gone.push(cb); } };
  postMessage(m: unknown) { this.sent.push(m); }
  disconnect() { this.disconnected = true; }
  receive(m: unknown) { for (const cb of this.msg) cb(m); }
  close() { for (const cb of this.gone) cb(); }
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("ResearchRelay", () => {
  it("admits a port from a bandcamp.com page of this extension only", () => {
    const relay = new ResearchRelay({ ownId: "me", service: "http://127.0.0.1:8787", fetch: vi.fn(async () => new Response("{}")), sleep: () => new Promise(() => undefined) });
    const stranger = new Port({ id: "other", url: "https://bandcamp.com/x" }); relay.accept(stranger);
    const elsewhere = new Port({ id: "me", url: "https://evil.example/" }); relay.accept(elsewhere);
    const sub = new Port({ id: "me", url: "https://someband.bandcamp.com/music" }); relay.accept(sub);
    expect([stranger.disconnected, elsewhere.disconnected, sub.disconnected]).toEqual([true, true, true]);
  });
  it("asks for the next job, hands it to the tab, posts the answer, and waits as long as the service says", async () => {
    const answers = [{ job: { id: 4, endpoint: "band_details", params: { band_id: 3 } } }, { waitMs: 800 }];
    const posted: unknown[] = []; const slept: number[] = [];
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/api/next")) return new Response(JSON.stringify(answers.shift() ?? { waitMs: 60_000 }));
      posted.push(JSON.parse(String(init?.body))); return new Response("{}");
    });
    let release: () => void = () => undefined;
    const relay = new ResearchRelay({ ownId: "me", service: "http://127.0.0.1:8787", fetch, sleep: (ms) => { slept.push(ms); return slept.length > 1 ? new Promise((r) => { release = r as () => void; }) : Promise.resolve(); } });
    const tab = new Port({ id: "me", url: "https://bandcamp.com/someone/feed" }); relay.accept(tab);
    await vi.waitFor(() => expect(tab.sent).toEqual([{ type: "job", job: { id: 4, endpoint: "band_details", params: { band_id: 3 } } }]));
    tab.receive({ type: "result", id: 4, status: 200, ms: 120, body: "{\"id\":3}" });
    await vi.waitFor(() => expect(posted).toEqual([{ id: 4, status: 200, ms: 120, body: "{\"id\":3}" }]));
    await vi.waitFor(() => expect(slept).toContain(800));
    expect(fetch.mock.calls[0]![1]).toBeUndefined();
    expect(fetch.mock.calls[0]![0]).toMatch(/\/api\/next\?fetcher=[a-z0-9]{8}$/);
    expect((fetch.mock.calls[1]![1] as RequestInit).headers).toEqual({ "Content-Type": "application/json" });
    tab.close(); release(); await tick();
  });
  it("a tab that never answers gives the job back as no answer; a service that is down is asked again in ten seconds", async () => {
    vi.useFakeTimers();
    const posted: unknown[] = [];
    let n = 0;
    const fetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/api/next")) { n++; if (n === 1) return new Response(JSON.stringify({ job: { id: 9, endpoint: "band_details", params: { band_id: 1 } } })); throw new TypeError("refused"); }
      posted.push(JSON.parse(String(init?.body))); return new Response("{}");
    });
    const slept: number[] = [];
    const relay = new ResearchRelay({ ownId: "me", service: "http://127.0.0.1:8787", fetch, sleep: (ms) => { slept.push(ms); return new Promise(() => undefined); } });
    relay.accept(new Port({ id: "me", url: "https://bandcamp.com/" }));
    await vi.advanceTimersByTimeAsync(46_000);
    expect(posted).toEqual([{ id: 9, status: 0, ms: 0, body: "" }]);
    expect(slept).toEqual([10_000]);
    vi.useRealTimers();
  });
});

describe("016: ScenesRelay", () => {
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
