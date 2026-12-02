// The feed tab's side of the player: the port to the worker, the run on play, and
// the answers to "I need this item" (a release call at play time under the
// scheduler's lease, so one Bandpass request is in flight, ever). Stream urls pass
// through here once and are not kept (BP-3).
import type { StoryCard } from "../host/feed";
import { fetchStreams, type ReleaseStreams } from "../host/streams";
import { FeedToWorker, PORT_FEED, WorkerToFeed, type Current, type PlayerCommand, type PlayerView, type QueueItem } from "../messages";
import { releaseLease, withLease } from "../scheduler/lease";
import { buildRun, playsCard, toCurrent, toQueueItem } from "./run";

export interface ClientPort { postMessage(m: unknown): void; onMessage: { addListener(cb: (m: unknown) => void): void }; onDisconnect: { addListener(cb: () => void): void }; disconnect?(): void }
export interface ClientDeps {
  fanId: number;
  holder: string;
  connect(name: string): ClientPort;
  cards(): StoryCard[];
  /** A card by story key wherever it lives on the page (a story or a sidebar tile); defaults to the story list. */
  lookup?(key: string): StoryCard | undefined;
  fetchStreams?: typeof fetchStreams;
  onView(view: PlayerView): void;
  onPosition(p: { position: number; buffered: number; duration: number }): void;
  onNote?(note: string): void;
  /** A play-time fetch is in flight; the background executor should hold. */
  onBusy?(busy: boolean): void;
  /** False once the extension context behind this script is gone; then there is nothing to reconnect to. */
  alive?(): boolean;
  /** Called once when `alive()` turns false: the caller tears the page's Bandpass down. */
  onDead?(): void;
}

function debug(message: string): void {
  if (!import.meta.env.DEV) return;
  console.debug(`[bandpass] player client: ${message}`);
  // Dev builds also keep the last lines on the document, for a driver that cannot read the console.
  try { const el = document.documentElement; el.dataset.bandpassLog = `${(el.dataset.bandpassLog ?? "").split("|").slice(-11).join("|")}|${Date.now() % 100000} ${message}`; } catch { /* fine */ }
}

export class PlayerClient {
  private port: ClientPort | null = null;
  private stopped = false;
  private backoff = 500;
  private view: PlayerView | null = null;
  /** Release pages by story key, from the release calls this tab made; memory only. */
  private links = new Map<string, string>();
  /** The album a single track belongs to, by album id, as the drawer shows it (2026-09-09): no urls (BP-3), memory only, the page session's. */
  private albums = new Map<number, Current>();
  private albumLoads = new Map<number, Promise<Current | null>>();
  constructor(private d: ClientDeps) {
    // A reload while a release call is in flight left the lease held for its full 15 s, and the next page's press gave up on it
    // (2026-10-08): the page frees what it holds on its way out, like the executor does.
    if (typeof window !== "undefined") window.addEventListener("pagehide", () => { void releaseLease(this.d.holder).catch(() => undefined); });
  }
  releaseUrl(storyKey: string | undefined): string | null { return storyKey ? this.links.get(storyKey) ?? null : null; }

  /** The album a single track belongs to, once loaded; null until then. */
  albumOf(c: Current): Current | null { return this.albums.get(c.albumId) ?? null; }

  /** Loads a single track's album for the drawer, once per page session: the person opened it, so the lease's preempting path and no scheduler task. */
  loadAlbum(c: Current): Promise<Current | null> {
    // The worker learns the album too (bug 2026-10-06): an open drawer queues the rest from it; fresh streams go with a load, none from the cache.
    const cached = this.albumOf(c); if (cached) { this.send({ type: "album", current: cached }); return Promise.resolve(cached); }
    if (!c.albumId) return Promise.resolve(null);
    const pending = this.albumLoads.get(c.albumId); if (pending) return pending;
    const load = this.albumRelease(c, c.trackId)
      .then((built) => { if (built) { this.albums.set(c.albumId, built.current); this.send({ type: "album", current: built.current, streams: built.streams }); } return built?.current ?? null; })
      .finally(() => this.albumLoads.delete(c.albumId));
    this.albumLoads.set(c.albumId, load);
    return load;
  }

  /** A track pressed in a single track's album drawer: fresh streams for the album (never kept), then the worker swaps the current for the album and plays from that track. */
  async playIn(c: Current, trackId: number): Promise<void> {
    debug(`play in album ${c.albumId} from track ${trackId}`);
    const built = await this.albumRelease(c, trackId);
    if (!built) { this.d.onNote?.("Could not load this track"); return; }
    this.albums.set(c.albumId, built.current);
    this.send({ type: "playIn", current: built.current, streams: built.streams, startTrackId: built.startTrackId });
  }

  /** The album's release call, projected under the track's story key so the card that plays stays the same one. */
  private async albumRelease(c: Current, startTrackId: number): Promise<ReturnType<typeof toCurrent>> {
    const r = await this.release("a", c.albumId, c.bandId);
    if (!r) return null;
    if (r.releaseUrl) this.links.set(c.storyKey, r.releaseUrl);
    return toCurrent(c.storyKey, r, startTrackId, { title: c.title, artist: c.artist, artId: c.artId });
  }

  start(): void { this.connect(); }
  stop(): void { this.stopped = true; try { this.port?.disconnect?.(); } catch { /* gone */ } this.port = null; }
  current(): PlayerView | null { return this.view; }

  private connect(): void {
    if (this.stopped) return;
    let port: ClientPort;
    try { port = this.d.connect(PORT_FEED); } catch (e) { debug(`connect failed: ${(e as Error).name}`); this.retry(); return; }
    this.port = port;
    debug(`connected (build ${typeof __BANDPASS_BUILD__ === "string" ? __BANDPASS_BUILD__ : "?"})`);
    port.onMessage.addListener((raw) => { const p = WorkerToFeed.safeParse(raw); if (p.success) void this.onMessage(p.data); else debug("dropped a message that failed the schema"); });
    port.onDisconnect.addListener(() => { debug("disconnected"); if (this.port === port) { this.port = null; this.retry(); } });
    this.send({ type: "hello", fanId: this.d.fanId });
    this.backoff = 500;
  }
  private retry(): void {
    if (this.stopped) return;
    if (this.d.alive && !this.d.alive()) { debug("extension context gone; not reconnecting"); this.stopped = true; try { this.d.onDead?.(); } catch { /* theirs */ } return; }
    setTimeout(() => this.connect(), this.backoff); this.backoff = Math.min(this.backoff * 2, 10_000);
  }
  private send(m: FeedToWorker): void { try { this.port?.postMessage(m); } catch { this.port = null; this.retry(); } }

  private async onMessage(m: WorkerToFeed): Promise<void> {
    if (m.type !== "position") debug(`received ${m.type}${m.type === "state" ? ` (current: ${m.view.current ? "yes" : "no"}, busy: ${m.view.busy})` : ""}`);
    switch (m.type) {
      case "state": this.view = m.view; this.d.onView(m.view); return;
      case "position": this.d.onPosition(m); return;
      case "needItem": {
        const r = await this.inAlbum(await this.release(m.itemType, m.id, m.bandId), m.inAlbum);
        if (!r) { this.send({ type: "itemFailed", key: m.key, reason: "failed" }); return; }
        if (r.releaseUrl) this.links.set(m.key, r.releaseUrl);
        const card = this.d.lookup ? this.d.lookup(m.key) : this.d.cards().find((c) => c.key === m.key);
        const built = toCurrent(m.key, r, m.startTrackId, { title: card?.title ?? r.title, artist: card?.artist ?? r.artist, artId: card?.artId ?? r.artId });
        if (!built) { this.send({ type: "itemFailed", key: m.key, reason: "not-streamable" }); return; }
        this.send({ type: "item", key: m.key, current: built.current, streams: built.streams, startTrackId: built.startTrackId });
        return;
      }
    }
  }

  /** One release call at play time: a person's press, so it preempts the background queue (which the caller pauses meanwhile). */
  private async release(type: "a" | "t", id: number, bandId: number): Promise<ReleaseStreams | null> {
    const fetcher = this.d.fetchStreams ?? fetchStreams;
    this.d.onBusy?.(true);
    try {
      const r = await withLease(this.d.holder, () => fetcher(type, id, bandId), { preempt: true });
      if (!r.ok) debug(`release failed: ${r.failure.kind}`);
      return r.ok ? r.value : null;
    } catch (e) { debug(`release failed: ${(e as Error).name}`); return null; }
    finally { this.d.onBusy?.(false); }
  }

  /** The person pressed play on a card: build the run from `source` (the story list by default), fetch the item, send it. */
  /** `anyTrack`: cards whose track is not known yet stay in the run and play from their first streamable track (the recommendations). */
  /** `origin` (012): the algorithm or surface that listed the run, carried into the listen log for the per-algorithm metrics. */
  /** A track that belongs to an album, answered as the album (a featured run, 2026-11-10): one more release call; a single, or a failed album call, stays the track. */
  private async inAlbum(r: ReleaseStreams | null, on?: boolean): Promise<ReleaseStreams | null> {
    if (!on || !r || r.type !== "t" || !r.albumId) return r;
    return (await this.release("a", r.albumId, r.bandId)) ?? r;
  }

  /** `featured` (the feed, 2026-11-10): an expanded run whose cards start on their featured track, a track card inside its album. */
  async play(card: StoryCard, source: StoryCard[] = this.d.cards(), opts: { expand?: boolean; featured?: boolean; startTrackId?: number; anyTrack?: boolean; origin?: string } = {}): Promise<void> {
    debug(`play pressed on ${card.key} (track ${card.featuredTrackId})`);
    const cur = this.view?.current;
    if (cur && playsCard(cur, card.key) && (!opts.startTrackId || opts.startTrackId === cur.trackId) && this.view) { this.command({ command: this.view.playing ? "pause" : "resume" }); return; }
    const run = buildRun(source, card, 800, { window: Boolean(opts.expand), ...(opts.anyTrack ? { anyTrack: true } : {}) });
    if (!run) { debug("no run"); this.d.onNote?.("Nothing to play on this card"); return; }
    const t0 = Date.now();
    const r = await this.inAlbum(await this.release(card.type, card.tralbumId, card.bandId), opts.featured);
    debug(`release ${r ? "ok" : "failed"} in ${Date.now() - t0} ms`);
    if (!r) { this.d.onNote?.("Could not load this track"); return; }
    if (r.releaseUrl) this.links.set(card.key, r.releaseUrl);
    const built = toCurrent(card.key, r, opts.startTrackId ?? card.featuredTrackId, { title: card.title, artist: card.artist, artId: card.artId });
    if (!built) { debug(`not streamable: ${r.tracks.map((t) => `${t.id}:${t.streamable ? "s" : "-"}${t.url ? "u" : "-"}`).join(",")}`); this.d.onNote?.("Bandcamp does not stream this one"); return; }
    const msg: FeedToWorker = { type: "play", fanId: this.d.fanId, run: run.items, cursor: run.cursor, current: built.current, streams: built.streams, ...(opts.expand ? { expand: true } : {}), ...(opts.featured ? { featured: true } : {}), ...(opts.origin ? { origin: opts.origin } : {}) };
    const check = FeedToWorker.safeParse(msg);
    if (!check.success) { debug(`play message failed its own schema: ${check.error.issues.map((i) => i.path.join(".")).join(", ")}`); return; }
    debug(`play: run ${run.items.length}, streams ${built.streams.length}`);
    this.send(msg);
  }

  /** Queue a card's track without interrupting playback. `origin`: the list the card is on, for the listen log. */
  async queue(card: StoryCard, origin?: string): Promise<QueueItem | null> {
    const r = await this.release(card.type, card.tralbumId, card.bandId);
    const queued = toQueueItem(card, r);
    if (!queued) { this.d.onNote?.("Could not queue this one"); return null; }
    const item = origin ? { ...queued, origin } : queued;
    this.command({ command: "queue", item });
    return item;
  }

  command(c: PlayerCommand): void { this.send({ type: "command", command: c }); }
  hostPlaying(): void { this.send({ type: "hostPlaying" }); }
}
