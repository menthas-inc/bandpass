// The tab's client for the worker's graph, generate and forget messages (009 AC-19): its own feed
// port, request ids for reads, answers validated by the shared schema before use, state broadcasts
// to one subscriber. Reads time out to null so a dead worker never hangs the pass.
import { browser } from "wxt/browser";
import { PORT_FEED, WorkerToFeed, type FeedToWorker, type GenerateSettings, type LikeSeed } from "../messages";
import type { Impression } from "./metrics";

export interface PortLike { postMessage(m: unknown): void; onMessage: { addListener(cb: (m: unknown) => void): void }; onDisconnect: { addListener(cb: () => void): void }; disconnect(): void }
type Answer = Extract<WorkerToFeed, { type: "graph" }>;
type GenerateState = Extract<WorkerToFeed, { type: "generateState" }>;
export type LikeState = Extract<WorkerToFeed, { type: "likeState" }>;

const defaultConnect = (): PortLike => browser.runtime.connect({ name: PORT_FEED }) as unknown as PortLike;

export class GraphClient {
  private port: PortLike | null = null;
  private nextId = 1;
  private waiting = new Map<number, (a: Answer | null) => void>();
  private forgetWaiting: ((bytes: number) => void) | null = null;
  private stateCbs = new Set<(s: GenerateState) => void>();
  private likeCbs = new Set<(s: LikeState) => void>();
  private timeoutMs: number;

  constructor(private connect: () => PortLike = defaultConnect, o: { timeoutMs?: number } = {}) { this.timeoutMs = o.timeoutMs ?? 30_000; }

  private ensure(): PortLike | null {
    if (this.port) return this.port;
    try {
      const p = this.connect();
      p.onMessage.addListener((raw) => { const m = WorkerToFeed.safeParse(raw); if (m.success) this.onMessage(m.data); });
      p.onDisconnect.addListener(() => { if (this.port === p) this.port = null; for (const r of this.waiting.values()) r(null); this.waiting.clear(); });
      this.port = p;
      return p;
    } catch { return null; }
  }
  private onMessage(m: WorkerToFeed): void {
    if (m.type === "graph") { const r = this.waiting.get(m.requestId); if (r) { this.waiting.delete(m.requestId); r(m); } return; }
    if (m.type === "generateState") { for (const cb of this.stateCbs) { try { cb(m); } catch { /* the subscriber's own */ } } return; }
    if (m.type === "likeState") { for (const cb of this.likeCbs) { try { cb(m); } catch { /* the subscriber's own */ } } return; }
    if (m.type === "forgotten") { this.forgetWaiting?.(m.bytes); this.forgetWaiting = null; }
  }
  private send(m: FeedToWorker): boolean { const p = this.ensure(); if (!p) return false; try { p.postMessage(m); return true; } catch { this.port = null; return false; } }

  read(kind: "fetchStates" | "fans" | "counts" | "bands"): Promise<Answer | null> {
    const requestId = this.nextId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.waiting.delete(requestId); resolve(null); }, this.timeoutMs);
      this.waiting.set(requestId, (a) => { clearTimeout(timer); resolve(a); });
      if (!this.send({ type: "graphRead", kind, requestId })) { clearTimeout(timer); this.waiting.delete(requestId); resolve(null); }
    });
  }
  async write(m: Omit<Extract<FeedToWorker, { type: "graphWrite" }>, "type">): Promise<void> { this.send({ type: "graphWrite", ...m }); }
  generate(fanId: number, settings: GenerateSettings, followedBands?: number[]): void { this.send({ type: "generate", fanId, settings, ...(followedBands?.length ? { followedBands } : {}) }); }
  cancel(): void { this.send({ type: "cancelGenerate" }); }
  /** 019: Find similar, once the tab resolved the link and read what it needed. */
  like(fanId: number, like: LikeSeed, o: { seeds?: string[]; buyers?: number[]; source?: "browser" } = {}): void { this.send({ type: "like", fanId, like, ...o }); }
  cancelLike(): void { this.send({ type: "cancelLike" }); }
  onLikeState(cb: (s: LikeState) => void): () => void { this.likeCbs.add(cb); return () => { this.likeCbs.delete(cb); }; }
  /** 014: the cards drawn, for the worker's impressions log. */
  impressions(fanId: number, rows: Impression[]): void { this.send({ type: "impressions", fanId, rows }); }
  /** The worker opens the options page; a content script cannot (009). */
  openOptions(): void { this.send({ type: "openOptions" }); }
  forget(): Promise<number> { return new Promise((resolve) => { this.forgetWaiting = resolve; if (!this.send({ type: "forget" })) resolve(0); }); }
  onState(cb: (s: GenerateState) => void): () => void { this.stateCbs.add(cb); return () => { this.stateCbs.delete(cb); }; }
  close(): void { try { this.port?.disconnect(); } catch { /* gone */ } this.port = null; }
}
