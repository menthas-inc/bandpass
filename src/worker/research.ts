// The research relay (development build only): while a bandcamp.com tab holds a research port, asks the local
// research service (ml/crawler) for the next job when its rate says so, hands it to the tab, and posts the raw
// answer back. The worker makes no Bandcamp call (docs/tech/decisions.md); the tab does, same-origin.
import * as z from "zod/mini";

export const PORT_RESEARCH = "bandpass/research" as const;
/** The local research service (ml/crawler/server.mjs); the development manifest alone may reach it. */
export const RESEARCH_SERVICE = "http://127.0.0.1:8787";
const ANSWER_MS = 45_000;
const DOWN_MS = 10_000;
const MAX_WAIT_MS = 5_000;

interface PortLike { name: string; sender?: { id?: string; url?: string }; postMessage(m: unknown): void; disconnect?(): void; onMessage: { addListener(cb: (m: unknown) => void): void }; onDisconnect: { addListener(cb: () => void): void } }
export interface RelayDeps { ownId: string; service: string; /** This profile's name to the service, which rotates calls between fetchers. */ fetcherId?: string; fetch?: (url: string, init?: RequestInit) => Promise<Response>; sleep?: (ms: number) => Promise<void> }
type Answer = { status: number; ms: number; body: string; retryAfterMs?: number };

export class ResearchRelay {
  private ports: PortLike[] = [];
  private pending = new Map<number, (a: Answer) => void>();
  private running = false;
  private readonly fetcherId: string;
  constructor(private d: RelayDeps) { this.fetcherId = d.fetcherId ?? crypto.randomUUID().replace(/-/g, "").slice(0, 8); }

  accept(port: PortLike): void {
    if (port.sender?.id !== this.d.ownId || !/^https:\/\/bandcamp\.com\//.test(port.sender?.url ?? "")) { port.disconnect?.(); return; }
    this.ports.push(port);
    port.onDisconnect.addListener(() => { this.ports = this.ports.filter((p) => p !== port); });
    port.onMessage.addListener((m) => {
      const r = m as { type?: string; id?: number } & Answer;
      if (r?.type === "result" && typeof r.id === "number") { this.pending.get(r.id)?.({ status: r.status, ms: r.ms, body: r.body, ...(r.retryAfterMs ? { retryAfterMs: r.retryAfterMs } : {}) }); this.pending.delete(r.id); }
    });
    if (!this.running) void this.loop();
  }

  private async loop(): Promise<void> {
    this.running = true;
    const fetch = this.d.fetch ?? globalThis.fetch.bind(globalThis);
    const sleep = this.d.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    try {
      while (this.ports.length) {
        let next: { job?: { id: number; endpoint: string; params: Record<string, unknown> }; waitMs?: number };
        try { next = await (await fetch(`${this.d.service}/api/next?fetcher=${this.fetcherId}`)).json(); } catch { await sleep(DOWN_MS); continue; }
        if (!next.job) { await sleep(Math.min(next.waitMs ?? MAX_WAIT_MS, MAX_WAIT_MS)); continue; }
        const job = next.job;
        const answer = await new Promise<Answer>((resolve) => {
          const timer = setTimeout(() => { this.pending.delete(job.id); resolve({ status: 0, ms: 0, body: "" }); }, ANSWER_MS);
          this.pending.set(job.id, (a) => { clearTimeout(timer); resolve(a); });
          try { this.ports[0]!.postMessage({ type: "job", job }); } catch { /* the tab went away: the timer answers */ }
        });
        try { await fetch(`${this.d.service}/api/result`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: job.id, ...answer }) }); } catch { await sleep(DOWN_MS); }
      }
    } finally { this.running = false; }
  }
}

/** 016: the person's scene scores for the fan page's "Your scenes" order (development build only), from the local service. */
export const PORT_SCENES = "bandpass/scenes" as const;
const ScenesSchema = z.object({ ids: z.array(z.number().check(z.int(), z.positive())).check(z.maxLength(1_000_000)), pct: z.array(z.number().check(z.gte(0), z.lte(1))).check(z.maxLength(1_000_000)) });
const SCENES_MS = 3_600_000;
export interface ScenesDeps { ownId: string; service: string; fetch?: (url: string) => Promise<Response>; now?: () => number }
export class ScenesRelay {
  private cache: Promise<{ ids: number[]; pct: number[] } | null> | null = null;
  private at = 0;
  constructor(private d: ScenesDeps) {}
  accept(port: PortLike): void {
    // Fan pages are on the apex, band pages on a subdomain: either, of this extension, nothing else.
    if (port.sender?.id !== this.d.ownId || !/^https:\/\/([a-z0-9-]+\.)?bandcamp\.com\//.test(port.sender?.url ?? "")) { port.disconnect?.(); return; }
    port.onMessage.addListener((m) => {
      if ((m as { type?: string })?.type !== "scenes") return;
      void this.load().then((r) => { try { port.postMessage(r ? { type: "scenes", ids: r.ids, pct: r.pct } : { type: "scenes", failed: true }); } catch { /* the tab went away */ } });
    });
  }
  /** Fetched once an hour across tabs; a failure is not cached. */
  private load(): Promise<{ ids: number[]; pct: number[] } | null> {
    const now = (this.d.now ?? Date.now)();
    if (!this.cache || now - this.at > SCENES_MS) {
      this.at = now;
      const fetch = this.d.fetch ?? globalThis.fetch.bind(globalThis);
      this.cache = fetch(`${this.d.service}/api/scenes`).then((r) => (r.ok ? r.json() : null)).then((j) => {
        const p = ScenesSchema.safeParse(j);
        return p.success && p.data.ids.length === p.data.pct.length ? p.data : null;
      }).catch(() => null);
      void this.cache.then((r) => { if (!r) this.cache = null; });
    }
    return this.cache;
  }
}
