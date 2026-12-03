// The tab's client for the worker's generate, like and forget messages (009 AC-19): its own feed
// port, answers validated by the shared schema before use, state broadcasts to its subscribers.
// 027: it read and wrote the graph through the worker; the graph is gone and the name stayed.
import { browser } from "wxt/browser";
import { PORT_FEED, WorkerToFeed, type FeedToWorker, type GenerateSettings, type LikeOrder, type LikeSeed } from "../messages";
import type { Impression } from "./metrics";

export interface PortLike { postMessage(m: unknown): void; onMessage: { addListener(cb: (m: unknown) => void): void }; onDisconnect: { addListener(cb: () => void): void }; disconnect(): void }
type GenerateState = Extract<WorkerToFeed, { type: "generateState" }>;
export type LikeState = Extract<WorkerToFeed, { type: "likeState" }>;
export type LikeList = Extract<WorkerToFeed, { type: "likeList" }>;
export type RecsNewer = Extract<WorkerToFeed, { type: "recsNewer" }>;

const defaultConnect = (): PortLike => browser.runtime.connect({ name: PORT_FEED }) as unknown as PortLike;

export class GraphClient {
  private port: PortLike | null = null;
  private forgetWaiting: ((bytes: number) => void) | null = null;
  private stateCbs = new Set<(s: GenerateState) => void>();
  private likeCbs = new Set<(s: LikeState) => void>();
  private listCbs = new Set<(m: LikeList) => void>();
  private newerCbs = new Set<(m: RecsNewer) => void>();

  constructor(private connect: () => PortLike = defaultConnect) {}

  private ensure(): PortLike | null {
    if (this.port) return this.port;
    try {
      const p = this.connect();
      p.onMessage.addListener((raw) => { const m = WorkerToFeed.safeParse(raw); if (m.success) this.onMessage(m.data); });
      p.onDisconnect.addListener(() => { if (this.port === p) this.port = null; });
      this.port = p;
      return p;
    } catch { return null; }
  }
  private onMessage(m: WorkerToFeed): void {
    if (m.type === "generateState") { for (const cb of this.stateCbs) { try { cb(m); } catch { /* the subscriber's own */ } } return; }
    if (m.type === "likeState") { for (const cb of this.likeCbs) { try { cb(m); } catch { /* the subscriber's own */ } } return; }
    if (m.type === "likeList") { for (const cb of this.listCbs) { try { cb(m); } catch { /* the subscriber's own */ } } return; }
    if (m.type === "recsNewer") { for (const cb of this.newerCbs) { try { cb(m); } catch { /* the subscriber's own */ } } return; }
    if (m.type === "forgotten") { this.forgetWaiting?.(m.bytes); this.forgetWaiting = null; }
  }
  private send(m: FeedToWorker): boolean { const p = this.ensure(); if (!p) return false; try { p.postMessage(m); return true; } catch { this.port = null; return false; } }

  /** 023: read the server's For you list. */
  generate(fanId: number, settings: GenerateSettings): void { this.send({ type: "generate", fanId, settings }); }
  /** 023 tweak: ask whether the server has a newer For you list than the kept one; the answer comes to `onNewer`, or not at all. */
  check(fanId: number): void { this.send({ type: "recsCheck", fanId }); }
  onNewer(cb: (m: RecsNewer) => void): () => void { this.newerCbs.add(cb); return () => { this.newerCbs.delete(cb); }; }
  /** 020: Find similar, asked of the server by the seed's keys; `buyers` after a thin answer. */
  like(fanId: number, like: LikeSeed, o: { id: string; seeds: string[]; buyers?: number[]; order?: LikeOrder; reversed?: boolean }): void { this.send({ type: "like", fanId, like, ...o }); }
  /** 027: the list, posted to this tab alone. */
  onLikeList(cb: (m: LikeList) => void): () => void { this.listCbs.add(cb); return () => { this.listCbs.delete(cb); }; }
  onLikeState(cb: (s: LikeState) => void): () => void { this.likeCbs.add(cb); return () => { this.likeCbs.delete(cb); }; }
  /** 014: the cards drawn, for the worker's impressions log. */
  impressions(fanId: number, rows: Impression[]): void { this.send({ type: "impressions", fanId, rows }); }
  /** The worker opens the options page; a content script cannot (009). */
  openOptions(): void { this.send({ type: "openOptions" }); }
  forget(): Promise<number> { return new Promise((resolve) => { this.forgetWaiting = resolve; if (!this.send({ type: "forget" })) resolve(0); }); }
  onState(cb: (s: GenerateState) => void): () => void { this.stateCbs.add(cb); return () => { this.stateCbs.delete(cb); }; }
  close(): void { try { this.port?.disconnect(); } catch { /* gone */ } this.port = null; }
}
