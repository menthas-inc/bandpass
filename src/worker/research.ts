// The worker's research module (development build only): the scenes relay (016). The research fetcher's relay, which asked
// the Mac's crawl service for jobs, left with spec 024: the crawl's calls are made by the worker on the Whatbox slot.

/** The Mac's local service (ml/crawler/server.mjs), now the operator's page and the laptop's scene scores; the development manifest alone may reach it. */
export const RESEARCH_SERVICE = "http://127.0.0.1:8787";

interface PortLike { name: string; sender?: { id?: string; url?: string }; postMessage(m: unknown): void; disconnect?(): void; onMessage: { addListener(cb: (m: unknown) => void): void }; onDisconnect: { addListener(cb: () => void): void } }

/** 016: the person's scene scores for the fan page's "Your scenes" order (development build only), from the local service. */
export const PORT_SCENES = "bandpass/scenes" as const;
/** Positive integer ids and percentiles in [0, 1], one each, at most a million. A plain loop: zod's per-element check of
 *  180,000 pairs held the worker for 1.7 s at every start (2026-10-20). */
export function validScenes(j: unknown): { ids: number[]; pct: number[] } | null {
  const { ids, pct } = (j ?? {}) as { ids?: unknown; pct?: unknown };
  if (!Array.isArray(ids) || !Array.isArray(pct) || ids.length !== pct.length || ids.length > 1_000_000) return null;
  for (let i = 0; i < ids.length; i++) {
    const a: unknown = ids[i], b: unknown = pct[i];
    if (typeof a !== "number" || !Number.isInteger(a) || a <= 0 || typeof b !== "number" || !(b >= 0 && b <= 1)) return null;
  }
  return { ids: ids as number[], pct: pct as number[] };
}
const SCENES_MS = 3_600_000;
export interface ScenesDeps { ownId: string; service: string; fetch?: (url: string) => Promise<Response>; now?: () => number; /** 006: asked first. The scores, null for none, or `undefined` to leave it to the laptop's service (src/sync/lists.ts). */ source?: () => Promise<unknown> }
export class ScenesRelay {
  private cache: Promise<{ ids: number[]; pct: number[] } | null> | null = null;
  private at = 0;
  private none = false;
  constructor(private d: ScenesDeps) {}
  accept(port: PortLike): void {
    // Fan pages are on the apex, band pages on a subdomain: either, of this extension, nothing else.
    if (port.sender?.id !== this.d.ownId || !/^https:\/\/([a-z0-9-]+\.)?bandcamp\.com\//.test(port.sender?.url ?? "")) { port.disconnect?.(); return; }
    port.onMessage.addListener((m) => {
      if ((m as { type?: string })?.type !== "scenes") return;
      // `none`: the server answered and has built no scores for this fan yet, which the page says in other words than "did not answer".
      void this.load().then((r) => { try { port.postMessage(r ? { type: "scenes", ids: r.ids, pct: r.pct } : { type: "scenes", failed: true, ...(this.none ? { none: true } : {}) }); } catch { /* the tab went away */ } });
    });
  }
  /** Fetched once an hour across tabs; a failure is not cached. */
  private load(): Promise<{ ids: number[]; pct: number[] } | null> {
    const now = (this.d.now ?? Date.now)();
    if (!this.cache || now - this.at > SCENES_MS) {
      this.at = now;
      const fetch = this.d.fetch ?? globalThis.fetch.bind(globalThis);
      const t0 = Date.now();
      const laptop = () => fetch(`${this.d.service}/api/scenes`).then((r) => (r.ok ? (r.json() as Promise<unknown>) : null));
      // "none": the server has built no scores for this fan yet; that answer stands for the hour like any other.
      let none = false; this.none = false;
      this.cache = (this.d.source ? this.d.source().then((v) => (v === undefined ? laptop() : v === "none" ? ((none = this.none = true), null) : v === "down" ? null : v)) : laptop()).then((j) => {
        const t1 = Date.now();
        const v = validScenes(j);
        console.debug(`[bandpass] scenes: fetched in ${t1 - t0} ms, checked in ${Date.now() - t1} ms`);
        return v;
      }).catch(() => null);
      void this.cache.then((r) => { if (!r && !none) this.cache = null; });
    }
    return this.cache;
  }
}
