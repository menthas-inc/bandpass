// The player's worker side: the record, the three ports, the offscreen document,
// and the run. It makes no Bandcamp request: streams come from the feed tab over
// its port and stay in memory here for the current release only (BP-3). The
// record goes to storage on every change of what is loaded, on pause, on end,
// and every ten seconds while playing (BP-8).
import { browser } from "wxt/browser";
import { FeedToWorker, HostToWorker, OffscreenToWorker, PopupToWorker, PlayerRecord, PORT_FEED, PORT_HOST, PORT_OFFSCREEN, PORT_POPUP,
  type Current, type PlayerCommand, type PlayerView, type PopupView, type QueueItem, type RunItem, type Stream, type WorkerToFeed, type WorkerToOffscreen, type WorkerToPopup, type RunPreview } from "../messages";
import { markSeen } from "../feed/seenStore";
import { markHeard } from "../feed/heardStore";
import { getSettings, onSettingsChanged } from "../storage/settings";
import { BP } from "@kit/theme";
import type { TrackEvent } from "./recommend";

export const PLAYER_KEY = "player";
/** The volume, 0 to 1, its own key so it outlives the player record (2026-09-09). */
export const VOLUME_KEY = "volume";
const SAVE_EVERY_MS = 10_000;
const MAX_SKIPS = 5;
const PREV_RESTART_SECONDS = 3;

export interface PortLike {
  name: string;
  sender?: { id?: string; url?: string };
  postMessage(m: unknown): void;
  onMessage: { addListener(cb: (m: unknown) => void): void };
  onDisconnect: { addListener(cb: () => void): void };
  disconnect?(): void;
}
/** 009: what the player needs of the recommendations hub (src/worker/recommend.ts), by shape so the tests can stub it. */
export interface RecommendLike { onFeed(port: { postMessage(m: unknown): void }, m: FeedToWorker): boolean; onOffscreen(m: OffscreenToWorker): boolean; onOffscreenReset?(): void; track(ev: TrackEvent): void; /** 011: the heard record's one-time seed from the listen log, for this fan. */ seedHeard?(fanId: number): void }
export interface WorkerDeps {
  ownId: string;
  ensureOffscreen(): Promise<void>;
  closeOffscreen(): Promise<void>;
  now?: () => number;
}

function debug(message: string): void {
  if (import.meta.env.DEV) console.debug(`[bandpass] worker: ${message}`);
}

/** Keeps the play counts bounded: the newest two thousand tracks. */
const trim = (plays: Record<string, number>): Record<string, number> => {
  const keys = Object.keys(plays);
  return keys.length <= 2_000 ? plays : Object.fromEntries(keys.slice(keys.length - 2_000).map((k) => [k, plays[k]!]));
};
const shuffle = <T>(a: T[]): T[] => { const o = a.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j]!, o[i]!]; } return o; };

export class PlayerWorker {
  private record: PlayerRecord | null = null;
  private streams = new Map<number, string>();
  /** Releases that have been current this session, by story key, so a step back lands in its album (memory only, bounded). */
  private releases = new Map<string, Current>();
  /** A single track's album as the page loaded it, by album id (bug 2026-10-06): the drawer's rest comes from here when the current knows only its one track. */
  private albums = new Map<number, QueueItem[]>();
  /** The album drawer is open somewhere: a current that becomes known queues its rest (the person, 2026-09-14; bug 2026-10-06). */
  private feeds = new Set<PortLike>();
  private lastFeed: PortLike | null = null;
  private offscreen: PortLike | null = null;
  private volume = 1;
  private popups = new Set<PortLike>();
  private buffered = 0;
  private duration = 0;
  private busy = false;
  private note: string | null = null;
  private waiting: { key: string; startAt: number } | null = null;
  /** A Next or Previous pressed while paused: the track it reaches loads without playing. */
  private stayPaused = false;
  private skips = 0;
  private lastSave = 0;
  private enabled = true;
  private playedKeys = new Set<string>();
  /** The run's release interrupted by a queued item, to come back to. */
  private detour: Current | null = null;
  private now: () => number;

  /** 009: the recommendations hub takes the graph, generate and forget messages and the listen log's events. */
  private recommend: RecommendLike | null = null;
  attachRecommend(hub: RecommendLike): void { this.recommend = hub; }
  /** 012: a story of the run carries the run's origin; a queued track the list it was queued from (2026-12-01), none when it came with none. */
  private originOf(c: Current): string | undefined { const run = this.record?.run; return c.origin ?? (run?.origin && run.items.some((i) => i.key === c.storyKey) ? run.origin : undefined); }
  /** 009: the hub sends to the offscreen document and the feed tabs through the player's plumbing. */
  sendOffscreen(m: WorkerToOffscreen): Promise<void> { return this.toOffscreen(m); }
  sendFeeds(m: WorkerToFeed): void { this.broadcastFeeds(m); }

  constructor(private d: WorkerDeps) { this.now = d.now ?? Date.now; }

  /** A browser-session id for stores that must not outlive the session (the cart memory, 005). Rotated on `runtime.onStartup`, kept across worker restarts. */
  async onStartup(): Promise<void> {
    const id = (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);
    try { await browser.storage.local.set({ session: { id, startedAt: this.now() } }); } catch (e) { debug(`session write failed: ${(e as Error).name}`); }
  }
  private async ensureSession(): Promise<void> {
    try { const cur = (await browser.storage.local.get("session")).session as { id?: unknown } | undefined; if (!cur || typeof cur.id !== "string") await this.onStartup(); } catch { /* storage gone */ }
  }

  async start(): Promise<void> {
    await this.ensureSession();
    try {
      const raw = await browser.storage.local.get(PLAYER_KEY);
      const p = PlayerRecord.safeParse(raw[PLAYER_KEY]);
      if (p.success) { this.record = { ...p.data, playing: false, restored: p.data.current !== null }; this.playedKeys = new Set(p.data.played ?? []); const c = p.data.current; if (c) this.lastLoaded = { trackId: c.trackId, albumId: c.albumId, bandId: c.bandId, title: c.title, artist: c.artist, artId: c.artId, duration: c.duration, num: c.num }; }
    } catch { this.record = null; }
    if (this.record?.fanId) this.recommend?.seedHeard?.(this.record.fanId);
    try { const v = (await browser.storage.local.get(VOLUME_KEY))[VOLUME_KEY]; if (typeof v === "number" && Number.isFinite(v)) this.volume = Math.max(0, Math.min(1, v)); } catch { /* default full */ }
    try { this.enabled = (await getSettings()).enabled; } catch { /* default on */ }
    onSettingsChanged((s) => { this.enabled = s.enabled; if (!s.enabled) void this.stop(); });
  }

  /** Port admission: our extension only, and each port from the context its name claims. */
  accept(port: PortLike): void {
    debug(`port ${port.name} from ${port.sender?.url ? new URL(port.sender.url).host : "?"}`);
    if (port.sender?.id !== this.d.ownId) { port.disconnect?.(); return; }
    const url = port.sender?.url ?? "";
    const own = `chrome-extension://${this.d.ownId}/`;
    // 011: a band's own subdomain page plays too; one label, no port, https only.
    if (port.name === PORT_FEED && /^https:\/\/([a-z0-9-]{1,63}\.)?bandcamp\.com\//.test(url)) return this.acceptFeed(port);
    if (port.name === PORT_HOST && /^https:\/\/([a-z0-9-]+\.)?bandcamp\.com\//.test(url)) return this.acceptHost(port);
    if (port.name === PORT_OFFSCREEN && url === `${own}offscreen.html`) return this.acceptOffscreen(port);
    if (port.name === PORT_POPUP && url.startsWith(`${own}popup.html`)) return this.acceptPopup(port);
    port.disconnect?.();
  }

  private acceptFeed(port: PortLike): void {
    this.feeds.add(port); this.lastFeed = port;
    port.onMessage.addListener((raw) => { const p = FeedToWorker.safeParse(raw); if (p.success) void this.onFeed(port, p.data); });
    port.onDisconnect.addListener(() => { this.feeds.delete(port); if (this.lastFeed === port) this.lastFeed = this.feeds.values().next().value ?? null; });
    this.send(port, { type: "state", view: this.view() });
    // A feed tab arriving answers whatever was waiting for one.
    if (this.waiting) this.askItem();
  }
  private acceptOffscreen(port: PortLike): void {
    if (this.offscreen && this.offscreen !== port) this.recommend?.onOffscreenReset?.();
    this.offscreen = port;
    port.onMessage.addListener((raw) => { const p = OffscreenToWorker.safeParse(raw); if (p.success) void this.onOffscreen(p.data); });
    port.onDisconnect.addListener(() => { if (this.offscreen === port) this.offscreen = null; });
    // Whatever was said before the document's port arrived goes now.
    const pending = this.pendingOut.splice(0);
    if (this.pendingTimer) { clearTimeout(this.pendingTimer); this.pendingTimer = null; }
    for (const m of pending) { try { port.postMessage(m); } catch { this.offscreen = null; } }
  }
  private pendingOut: WorkerToOffscreen[] = [];
  private pendingTimer: ReturnType<typeof setTimeout> | null = null;
  /** A page's watcher: never a feed tab, never asked for anything. */
  private acceptHost(port: PortLike): void {
    port.onMessage.addListener((raw) => { const p = HostToWorker.safeParse(raw); if (p.success) void this.pause(); });
  }
  private acceptPopup(port: PortLike): void {
    this.popups.add(port);
    port.onMessage.addListener((raw) => { const p = PopupToWorker.safeParse(raw); if (p.success) void this.onPopup(p.data); });
    port.onDisconnect.addListener(() => this.popups.delete(port));
  }

  // ---- feed messages ----
  private async onFeed(port: PortLike, m: FeedToWorker): Promise<void> {
    this.lastFeed = port;
    if (m.type === "forget") { this.recommend?.onFeed(port, m); return; }
    if (!this.enabled && m.type !== "command" && m.type !== "hostPlaying") { /* Bandpass off: nothing else is serviced (AC-14) */ if (m.type === "graphWrite" || m.type === "graphRead" || m.type === "generate" || m.type === "openOptions" || /* 019 security review */ m.type === "like" || m.type === "cancelLike" || m.type === "impressions") return; }
    if (this.recommend?.onFeed(port, m)) return;
    switch (m.type) {
      case "hello": return;
      case "openOptions": { try { await browser.runtime.openOptionsPage(); } catch { /* no options page here */ } return; }
      case "play": {
        if (!this.enabled) return;
        this.stayPaused = false;
        const r = this.record;
        // A card press means "from here": the queue starts empty, so next follows the page's order and not what an earlier page left queued (fix 2026-09-10; until then only the playing album's rest was dropped).
        this.record = { version: 1, fanId: m.fanId, run: { items: m.run, cursor: m.cursor, ...(m.expand ? { expand: true } : {}), ...(m.featured ? { featured: true } : {}), ...(m.origin ? { origin: m.origin } : {}) }, played: [m.current.storyKey], queue: [], history: r?.fanId === m.fanId ? r.history : [], current: m.current, position: 0, playing: false, restored: false, updatedAt: this.now() };
        this.playedKeys = new Set([m.current.storyKey]); this.detour = null;
        this.streams.clear(); this.setStreams(m.streams); this.note = null; this.skips = 0; this.waiting = null;
        this.rememberRelease(m.current);
        if (m.expand) this.queueRest();
        await this.load(m.current.trackId, 0, true);
        return;
      }
      case "item": {
        if (!this.waiting || this.waiting.key !== m.key || !this.record) return;
        const startAt = this.waiting.startAt;
        this.waiting = null; this.busy = false;
        // A queued track keeps the list it was queued from: the page's answer knows the release, not where the press was (2026-12-01).
        const from = this.record.current?.storyKey === m.current.storyKey ? this.record.current.origin : undefined;
        this.record = { ...this.record, current: from ? { ...m.current, origin: from } : m.current, position: startAt };
        this.playedKeys.add(m.current.storyKey);
        this.setStreams(m.streams);
        this.rememberRelease(this.record.current!);
        // On the grids a release that becomes current through the run carries its remaining tracks in the queue (2026-09-09).
        const r0 = this.record;
        if (r0.run?.expand && r0.run.items[r0.run.cursor]?.key === m.key) this.queueRest();
        await this.load(m.startTrackId, startAt, true);
        return;
      }
      case "album": {
        // The page loaded a single track's album (bug 2026-10-06): remembered so the drawer's rest and a queued track's home are known; no play.
        const r = this.record; if (!r?.current || r.current.storyKey !== m.current.storyKey) return;
        this.albums.set(m.current.albumId, m.current.tracks);
        if (m.streams) this.setStreams(m.streams);
        this.rememberRelease(m.current);
        return;
      }
      case "playIn": {
        // A single track's album, pressed in the drawer (2026-09-09): the album's release replaces the current under the track's
        // story key (the card stays lit, the run and its cursor stay), and the press is then an ordinary track press in the album.
        if (!this.enabled) return;
        const r = this.record; if (!r?.current || r.current.storyKey !== m.current.storyKey) return;
        this.waiting = null; this.busy = false;
        r.current = m.current;
        this.setStreams(m.streams); this.rememberRelease(m.current);
        return this.command({ command: "playTrack", trackId: m.startTrackId });
      }
      case "itemFailed": {
        if (!this.waiting || this.waiting.key !== m.key) return;
        this.waiting = null; this.busy = false;
        this.note = m.reason === "not-streamable" ? "Skipped a track Bandcamp does not stream" : "Skipped a track that would not load";
        if (++this.skips >= MAX_SKIPS) { this.note = "Stopped: too many tracks would not play"; await this.setPlaying(false); return; }
        await this.advance(1);
        return;
      }
      case "command": return this.command(m.command);
      case "hostPlaying": return this.pause();
    }
  }

  // ---- offscreen messages ----
  private async onOffscreen(m: OffscreenToWorker): Promise<void> {
    if (this.recommend?.onOffscreen(m)) return;
    switch (m.type) {
      // A fresh offscreen document starts at full volume; it is told ours before anything plays.
      case "ready": await this.toOffscreen({ type: "volume", level: this.volume }); return;
      case "tick": {
        if (!this.record) return;
        this.record.position = m.position; this.buffered = m.buffered; this.duration = m.duration || this.record.current?.duration || 0;
        if (this.record.current) {
          const c = this.record.current; const origin = this.originOf(c);
          this.recommend?.track({ kind: "tick", key: c.storyKey, position: m.position, trackId: c.trackId, ...(c.albumId > 0 ? { albumId: c.albumId } : {}), ...(this.duration > 0 ? { duration: this.duration } : {}), ...(m.played !== undefined ? { played: m.played } : {}), ...(origin ? { origin } : {}) });
        }
        this.broadcastFeeds({ type: "position", position: m.position, buffered: m.buffered, duration: this.duration });
        if (this.record.playing && this.now() - this.lastSave > SAVE_EVERY_MS) await this.save();
        return;
      }
      case "playing": {
        if (!this.record) return;
        this.record.playing = m.playing; this.record.restored = false; this.busy = false;
        await this.save(); this.broadcast();
        return;
      }
      case "ended": { this.skips = 0; if (this.record?.current) this.recommend?.track({ kind: "ended", key: this.record.current.storyKey }); return this.advance(1); }
      case "error": {
        // One retry with a fresh stream, then skip.
        if (this.record?.current && this.waiting === null) {
          const t = this.record.current;
          if (!this.streams.has(-t.trackId)) { this.streams.set(-t.trackId, "retried"); this.streams.delete(t.trackId); return this.askFor(t.storyKey, this.record.run?.items.find((i) => i.key === t.storyKey), t.trackId); }
        }
        this.note = "Skipped a track that would not load";
        return this.advance(1);
      }
      case "playedSeen": {
        const c = this.record?.current;
        if (!c || !this.record) return;
        const at = Math.floor(this.now() / 1000);
        await markSeen(this.record.fanId, c.storyKey, at).catch(() => undefined);
        // The track's own story too (bug 2026-10-06): heard from an album's drawer, it is heard in the feed as well, whatever played it.
        const own = `t${c.trackId}`;
        if (own !== c.storyKey) await markSeen(this.record.fanId, own, at).catch(() => undefined);
        // 011: the play-only heard record: the card, the track and the album it belongs to, so every card of the release reads heard.
        await markHeard(this.record.fanId, [c.storyKey, own, ...(c.albumId > 0 ? [`a${c.albumId}`] : [])], at).catch(() => undefined);
        this.recommend?.seedHeard?.(this.record.fanId);
        const origin = this.originOf(c);
        this.recommend?.track({ kind: "seen", key: c.storyKey, fanId: this.record.fanId, trackId: c.trackId, ...(origin ? { origin } : {}) });
        return;
      }
      case "mediaKey": return this.command({ command: m.command } as PlayerCommand);
    }
  }

  // ---- popup ----
  private async onPopup(m: PopupToWorker): Promise<void> {
    if (m.type === "subscribe") { this.broadcastPopups(); return; }
    if (m.type === "forget") { this.recommend?.onFeed({ postMessage: () => undefined }, { type: "forget" }); return; }
    await this.command({ command: m.command });
  }
  /** 009: the hub tells every popup what Forget freed. */
  sendPopups(m: WorkerToPopup): void { for (const p of this.popups) { try { p.postMessage(m); } catch { this.popups.delete(p); } } }

  // ---- commands ----
  private async command(c: PlayerCommand): Promise<void> {
    const r = this.record;
    switch (c.command) {
      case "pause": return this.pause();
      case "resume": {
        if (!r?.current) return;
        this.stayPaused = false;
        if (!this.streams.has(r.current.trackId)) { const item = r.run?.items[r.run.cursor]; return this.askFor(r.current.storyKey, item, r.current.trackId, r.position); }
        await this.toOffscreen({ type: "resume" });
        return;
      }
      // Live pass 2026-11-19: Next and Previous on a paused bar move to the track and stay paused, as Bandcamp's own player does.
      case "next": this.skips = 0; this.stayPaused = !r?.playing; return this.advance(1);
      case "prev": {
        if (!r?.current) return;
        this.stayPaused = !r.playing;
        if (r.position > PREV_RESTART_SECONDS) { await this.toOffscreen({ type: "seek", position: 0 }); return; }
        return this.advance(-1);
      }
      case "seek": if (r) { r.position = c.position; await this.toOffscreen({ type: "seek", position: c.position }); } return;
      case "volume": {
        this.volume = Math.max(0, Math.min(1, Number.isFinite(c.level) ? c.level : 1));
        try { await browser.storage.local.set({ [VOLUME_KEY]: this.volume }); } catch { /* storage gone */ }
        // Only an open offscreen document is told; a later one is told on `ready`, so no document is created for a volume change alone.
        if (this.offscreen) await this.toOffscreen({ type: "volume", level: this.volume });
        this.broadcast();
        return;
      }
      case "queue": if (r) { r.queue = [...r.queue, c.item].slice(0, 200); this.note = null; await this.save(); this.broadcast(); } return;
      case "dequeue": if (r) { r.queue = r.queue.filter((_, i) => i !== c.index); await this.save(); this.broadcast(); } return;
      // Clear empties what you queued and drops the rest of the run; the current track plays on and the end follows it (the person, 2026-09-08).
      case "clear": if (r) { r.queue = []; if (r.run) r.run = { ...r.run, items: r.run.items.slice(0, r.run.cursor + 1) }; await this.save(); this.broadcast(); } return;
      case "skipRun": if (r?.run) { const cur = r.run.cursor; r.run = { ...r.run, items: r.run.items.filter((it, i) => i <= cur || it.key !== c.key) }; await this.save(); this.broadcast(); } return;
      case "playRun": {
        this.stayPaused = false;
        if (!r?.run) return;
        const idx = r.run.items.findIndex((it, i) => i !== r.run!.cursor && it.key === c.key); if (idx < 0) return;
        const item = r.run.items[idx]!;
        // The list reads queue first, then the run: a press this far down passes over everything queued, which joins the past like a
        // jump within the queue does (the person, 2026-10-07: the skipped ones still played next).
        r.history = [...(r.history ?? []), ...(r.current ? [this.asQueueItem(r.current)] : []), ...r.queue].slice(-20);
        r.queue = []; this.lastLoaded = null;
        r.run = { ...r.run, cursor: idx }; this.detour = null; this.note = null;
        return this.askFor(item.key, item, item.featuredTrackId);
      }
      case "runStep": {
        // A step by one card in the run (the shortcuts, 2026-09-09): the same move as a jump in the queue list, by index.
        if (!r?.run) return;
        const idx = r.run.cursor + c.delta;
        const item = r.run.items[idx]; if (!item) return;
        // The album being left takes its queued rest with it (the person, 2026-10-10): tracks queued in a context go when the context does.
        if (r.current) { const leaving = r.current.albumId; r.queue = r.queue.filter((q) => q.albumId !== leaving); }
        r.run = { ...r.run, cursor: idx }; this.detour = null; this.note = null; this.skips = 0;
        return this.askFor(item.key, item, this.startOf(item));
      }
      case "shuffle": if (r) { r.queue = shuffle(r.queue); await this.save(); this.broadcast(); } return;
      case "playQueued": {
        this.stayPaused = false;
        // The queue is a list with a cursor (2026-09-09): a jump moves past what stood before the chosen track; those join the past
        // unplayed, and the rest of the queue stays as it was.
        if (!r) return;
        const item = r.queue[c.index]; if (!item) return;
        const skipped = r.queue.slice(0, c.index);
        r.queue = r.queue.slice(c.index + 1);
        r.history = [...(r.history ?? []), ...(r.current ? [this.asQueueItem(r.current)] : []), ...skipped].slice(-20);
        this.lastLoaded = null; // the past was written by hand just above
        return this.playItem(item);
      }
      case "playTrack": {
        this.stayPaused = false;
        if (!r?.current) return;
        const t = r.current.tracks.find((x) => x.trackId === c.trackId); if (!t) return;
        // A track pressed in the album view carries the rest of the album with it (2026-09-09): the tracks after it go to the
        // front of the queue, replacing any of this album's already there; a press on a track that is already queued jumps
        // the queue to it instead of queueing the rest again.
        const queuedAt = r.queue.findIndex((q) => q.trackId === t.trackId);
        if (queuedAt >= 0) r.queue = r.queue.slice(queuedAt + 1);
        else {
          const at = r.current.tracks.indexOf(t);
          const rest = r.current.tracks.slice(at + 1);
          const albumId = r.current.albumId;
          r.queue = [...rest, ...r.queue.filter((q) => q.albumId !== albumId)].slice(0, 200);
        }
        r.current = { ...r.current, trackId: t.trackId, title: t.title, duration: t.duration, num: t.num }; r.position = 0;
        if (this.streams.has(t.trackId)) return this.load(t.trackId, 0, true);
        return this.askFor(r.current.storyKey, { key: r.current.storyKey, type: "a", id: r.current.albumId, bandId: r.current.bandId, featuredTrackId: t.trackId, title: r.current.album, artist: r.current.artist, artId: r.current.artId }, t.trackId);
      }
      case "stop": return this.stop();
    }
  }

  private async pause(): Promise<void> { if (this.record?.playing) await this.toOffscreen({ type: "pause" }); }

  /**
   * Queue first, then the next run item; the end is the end. One track per card: an album card
   * plays its featured track and the rest of the release waits for "Queue all" (the person,
   * 2026-09-08; until then the release played through).
   */
  private async advance(dir: 1 | -1): Promise<void> {
    const r = this.record; if (!r) return;
    // Previous walks back through what played (2026-09-09): the last of the past becomes current, the current waits at the
    // front of the queue, and nothing else in the queue moves. Without a past, the run's own stepping below applies.
    if (dir === -1 && r.history?.length) {
      const back = r.history[r.history.length - 1]!;
      r.history = r.history.slice(0, -1);
      if (r.current) r.queue = [this.asQueueItem(r.current), ...r.queue].slice(0, 200);
      this.detour = null;
      this.lastLoaded = null;
      return this.playItem(back);
    }
    // Next passes over queued tracks with no audio without asking for them.
    while (dir === 1 && r.queue.length && r.queue[0]!.streamable === false) r.queue = r.queue.slice(1);
    if (dir === 1 && r.queue.length) {
      const item = r.queue[0]!; r.queue = r.queue.slice(1);
      // A track of the current release, or of one that was current earlier, plays in its album from memory; anything else as a queued track.
      return this.playItem(item);
    }
    // Back from a queued detour: the run continues from the card it was on.
    if (this.detour) { r.current = this.detour; this.detour = null; }
    const c = r.current;
    // A run marked to expand (the wishlist, 005) walks the release's tracks before moving on.
    const runItem = r.run?.items[r.run.cursor];
    if (r.run?.expand && c && runItem && c.storyKey === runItem.key) {
      const idx = c.tracks.findIndex((t) => t.trackId === c.trackId);
      const next = c.tracks[idx + dir];
      if (next) {
        r.current = { ...c, trackId: next.trackId, title: next.title, duration: next.duration, num: next.num }; r.position = 0;
        if (this.streams.has(next.trackId)) return this.load(next.trackId, 0, true);
        return this.askFor(c.storyKey, runItem, next.trackId);
      }
    }
    if (!r.run) { await this.end(); return; }
    let cursor = r.run.cursor + dir;
    // Items already played in this run (through the queue) are not replayed.
    while (dir === 1 && r.run.items[cursor] && this.playedKeys.has(r.run.items[cursor]!.key) && r.run.items[cursor]!.key !== c?.storyKey) cursor++;
    const item = r.run.items[cursor];
    if (!item) { await this.end(); return; }
    r.run = { ...r.run, cursor };
    return this.askFor(item.key, item, this.startOf(item));
  }

  /** A grid run plays a release from its first track (0 asks the feed for the first streamable); the feed, and a plain run, from the featured one. */
  private startOf(item: RunItem): number { return this.record?.run?.expand && !this.record.run.featured ? 0 : item.featuredTrackId; }

  /** The current release's tracks after the current one go to the front of the queue, replacing any of that release's already there. */
  private queueRest(): void {
    const r = this.record; const c = r?.current; if (!r || !c) return;
    const tracks = c.tracks.length > 1 ? c.tracks : this.albums.get(c.albumId) ?? c.tracks;
    const at = tracks.findIndex((t) => t.trackId === c.trackId);
    if (at < 0) return;
    // A track Bandcamp streams no audio for is never queued (the person, 2026-10-07): trying it fails, and a run of them stopped the player.
    const rest = tracks.slice(at + 1).filter((t) => t.streamable !== false);
    r.queue = [...rest, ...r.queue.filter((q) => q.albumId !== c.albumId)].slice(0, 200);
  }

  private rememberRelease(c: Current): void {
    if (!c.tracks.length) return;
    this.releases.delete(c.storyKey); this.releases.set(c.storyKey, c);
    while (this.releases.size > 20) { const first = this.releases.keys().next().value as string | undefined; if (first === undefined) break; this.releases.delete(first); }
  }
  private asQueueItem(c: Current): QueueItem {
    return { trackId: c.trackId, albumId: c.albumId, bandId: c.bandId, title: c.title, artist: c.artist, artId: c.artId, duration: c.duration, num: c.num };
  }
  /** A queue item that belongs to the current release and has its stream in memory plays as the release; anything else as a queued track. */
  private async playItem(q: QueueItem): Promise<void> {
    const r = this.record; const c = r?.current;
    // The current release, or one that was current earlier this session: the track plays in its album, so the album's card and row light up.
    const home = c && q.albumId === c.albumId && c.tracks.some((t) => t.trackId === q.trackId) ? c
      : Array.from(this.releases.values()).reverse().find((rel) => rel.albumId === q.albumId && rel.tracks.some((t) => t.trackId === q.trackId));
    if (r && home && (this.streams.has(q.trackId) || home.albumId > 0)) {
      r.current = { ...home, trackId: q.trackId, title: q.title, duration: q.duration, num: q.num }; r.position = 0;
      if (this.streams.has(q.trackId)) return this.load(q.trackId, 0, true);
      // Its stream not in memory (an album that landed without the rest's streams): asked for inside the album, under the album's
      // card, so the card stays lit (bug 2026-10-14; before, it played as a stray track and the card went dark).
      return this.askFor(home.storyKey, { key: home.storyKey, type: "a", id: home.albumId, bandId: home.bandId, featuredTrackId: q.trackId, title: home.album, artist: home.artist, artId: home.artId }, q.trackId);
    }
    return this.playQueueItem(q);
  }

  private async playQueueItem(q: QueueItem): Promise<void> {
    const r = this.record; if (!r) return;
    // The queued track's own story key, so what the feed builds, the played set and the run agree.
    const key = `t${q.trackId}`;
    if (r.current && !this.detour) this.detour = r.current;
    // A queued track's story key is the track's: the card that queued it shows "playing" and is what seen marks.
    r.current = { storyKey: `t${q.trackId}`, trackId: q.trackId, albumId: q.albumId, bandId: q.bandId, title: q.title, artist: q.artist, album: "", artId: q.artId, duration: q.duration, num: q.num, tracks: [], ...(q.origin ? { origin: q.origin } : {}) };
    r.position = 0;
    // A track queued from a release already loaded (Queue all) plays from memory: no feed round trip.
    if (this.streams.has(q.trackId)) { this.playedKeys.add(key); this.note = null; return this.load(q.trackId, 0, true); }
    return this.askFor(key, { key: `t${q.trackId}`, type: "t", id: q.trackId, bandId: q.bandId, featuredTrackId: q.trackId, title: q.title, artist: q.artist, artId: q.artId }, q.trackId);
  }

  private async end(): Promise<void> {
    // An expanded run is a grid (005 AC-7); the plain run is the feed.
    this.note = this.record?.run?.expand && !this.record.run.featured ? "End of the loaded list" : "End of the feed";
    if (this.record) { this.record.playing = false; }
    await this.toOffscreen({ type: "pause" });
    await this.save(); this.broadcast();
  }

  /** Asks the feed tab for an item's release and streams; waits if no feed tab is open. */
  private askFor(key: string, item: RunItem | undefined, startTrackId: number, position = 0): void {
    if (!this.record) return;
    this.waiting = { key, startAt: position }; this.busy = true; this.record.position = position;
    this.askItem(item, startTrackId);
    this.broadcast();
  }
  private pendingAsk: { item: RunItem | undefined; startTrackId: number } | null = null;
  private askItem(item?: RunItem, startTrackId?: number): void {
    if (item !== undefined) this.pendingAsk = { item, startTrackId: startTrackId ?? item.featuredTrackId };
    const ask = this.pendingAsk; const port = this.lastFeed;
    if (!ask || !this.waiting || !port) return;
    // No run item only on resume after a restart, when the current track's release is asked for again; the feed answers from the track id alone.
    const it = ask.item ?? (this.record?.current ? { key: this.waiting.key, type: "t" as const, id: this.record.current.trackId, bandId: this.record.current.bandId, featuredTrackId: this.record.current.trackId, title: "", artist: "", artId: 0 } : undefined);
    if (!it) return;
    this.send(port, { type: "needItem", key: this.waiting.key, itemType: it.type, id: it.id, bandId: it.bandId, startTrackId: ask.startTrackId, ...(this.record?.run?.featured ? { inAlbum: true } : {}) });
  }

  /** Streams accumulate for the run's current stretch (a detour must not lose the release's); bounded. */
  private setStreams(streams: Stream[]): void {
    for (const s of streams) this.streams.set(s.trackId, s.url);
    while (this.streams.size > 300) { const first = this.streams.keys().next().value; if (first === undefined) break; this.streams.delete(first); }
  }

  /** The track last handed to the audio element, so the next one can push it into history. */
  private lastLoaded: QueueItem | null = null;
  private remember(next: Current): void {
    const r = this.record; if (!r) return;
    const prev = this.lastLoaded;
    if (prev && prev.trackId !== next.trackId) r.history = [...(r.history ?? []), prev].slice(-20);
    this.lastLoaded = { trackId: next.trackId, albumId: next.albumId, bandId: next.bandId, title: next.title, artist: next.artist, artId: next.artId, duration: next.duration, num: next.num };
  }
  /** The run's cards after the cursor that have not played, as the queue list shows them. */
  private upcoming(): RunPreview[] {
    const r = this.record; if (!r?.run) return [];
    return r.run.items.slice(r.run.cursor + 1).filter((it) => !this.playedKeys.has(it.key)).slice(0, 20).map((it) => ({ key: it.key, type: it.type, title: it.title, artist: it.artist, artId: it.artId }));
  }

  private async load(trackId: number, startAt: number, autoplay: boolean): Promise<void> {
    const r = this.record; const url = this.streams.get(trackId);
    if (!r?.current || !url) return;
    this.remember(r.current);
    // Bandcamp's own player stops at the release's free-play limit; so does Bandpass. A new play counts at its start.
    const limit = r.current.streamingLimit ?? 0;
    const plays = r.plays ?? {};
    if (startAt === 0 && limit > 0 && (plays[String(trackId)] ?? 0) >= limit) {
      this.note = "Bandcamp's free plays of this track are used up";
      this.busy = false;
      if (++this.skips >= MAX_SKIPS) { await this.setPlaying(false); return; }
      return this.advance(1);
    }
    if (startAt === 0 && limit > 0) r.plays = trim({ ...plays, [String(trackId)]: (plays[String(trackId)] ?? 0) + 1 });
    // A track starting clears the last word (a skipped track, a failed wishlist); the end note stays until something plays.
    if (startAt === 0) this.note = null;
    this.busy = true; this.broadcast();
    try { await this.d.ensureOffscreen(); } catch { this.note = "Could not start the player"; this.busy = false; this.broadcast(); return; }
    if (this.stayPaused) { autoplay = false; this.stayPaused = false; }
    await this.toOffscreen({ type: "load", stream: { trackId, url }, startAt, autoplay, metadata: { title: r.current.title, artist: r.current.artist, album: r.current.album, artId: r.current.artId } });
    // A load that does not play is done once handed over: no "playing" will come to end the wait (live check 2026-11-19).
    if (!autoplay) { this.busy = false; r.playing = false; this.broadcast(); }
    await this.save();
  }

  private async setPlaying(on: boolean): Promise<void> { if (this.record) { this.record.playing = on; await this.save(); this.broadcast(); } }

  /** Switch-off or stop: unload, close the document, keep the record paused. */
  async stop(): Promise<void> {
    await this.toOffscreen({ type: "unload" });
    try { await this.d.closeOffscreen(); } catch { /* already gone */ }
    this.streams.clear(); this.busy = false; this.waiting = null;
    if (this.record) { this.record.playing = false; await this.save(); }
    this.broadcast();
  }

  // ---- plumbing ----
  /** Sends to the offscreen document; a message that arrives before its port is held and flushed when the port connects, or given up on with a word after five seconds. */
  private async toOffscreen(m: WorkerToOffscreen): Promise<void> {
    if (!this.offscreen) { try { await this.d.ensureOffscreen(); } catch { this.busy = false; this.note = "Could not start the player"; this.broadcast(); return; } }
    for (let i = 0; i < 10 && !this.offscreen; i++) await new Promise((r) => setTimeout(r, 50));
    if (!this.offscreen) {
      this.pendingOut.push(m);
      if (!this.pendingTimer) this.pendingTimer = setTimeout(() => { this.pendingTimer = null; if (this.pendingOut.length) { this.pendingOut = []; this.busy = false; this.note = "Could not start the player"; this.broadcast(); } }, 5_000);
      return;
    }
    try { this.offscreen.postMessage(m); } catch { this.offscreen = null; this.pendingOut.push(m); }
  }
  private send(port: PortLike, m: WorkerToFeed): void { try { port.postMessage(m); } catch { this.feeds.delete(port); } }
  private broadcastFeeds(m: WorkerToFeed): void { for (const p of this.feeds) this.send(p, m); }
  private broadcastPopups(): void {
    const m: WorkerToPopup = { type: "state", view: this.popupView() };
    for (const p of this.popups) { try { p.postMessage(m); } catch { this.popups.delete(p); } }
  }
  private broadcast(): void { this.broadcastFeeds({ type: "state", view: this.view() }); this.broadcastPopups(); this.badge(); }
  /** The audio lives in an offscreen document, so Chrome shows no playing icon on any tab; the toolbar icon carries it instead (tweak 2026-09-09). */
  private badgeColoured = false;
  private badge(): void {
    const playing = this.record?.playing ?? false;
    try {
      // Brand ochre (`design/bandpass-brand/BRAND.md`), from the kit's theme: a badge cannot read a CSS token.
      if (!this.badgeColoured) { void browser.action.setBadgeBackgroundColor({ color: BP.ochre }); this.badgeColoured = true; }
      void browser.action.setBadgeText({ text: playing ? "\u25B6" : "" });
    } catch { /* no action API here */ }
  }
  private async save(): Promise<void> {
    if (!this.record) return;
    this.lastSave = this.now();
    this.record.updatedAt = this.lastSave;
    this.record.played = Array.from(this.playedKeys).slice(-1_000);
    try { await browser.storage.local.set({ [PLAYER_KEY]: this.record }); } catch (e) { debug(`save failed: ${(e as Error).name}`); }
  }
  view(): PlayerView {
    const r = this.record;
    return {
      current: r?.current ?? null, position: r?.position ?? 0, duration: this.duration || r?.current?.duration || 0, buffered: this.buffered, playing: r?.playing ?? false,
      busy: this.busy, restored: r?.restored ?? false, needsFeed: this.waiting !== null && this.feeds.size === 0, note: this.note,
      queue: r?.queue ?? [], run: r?.run ? { length: r.run.items.length, cursor: r.run.cursor, ...(r.run.expand ? { expand: true } : {}) } : null,
      history: (r?.history ?? []).slice(-5), upcoming: this.upcoming(), volume: this.volume,
    };
  }
  popupView(): PopupView | null {
    const c = this.record?.current;
    return c ? { title: c.title, artist: c.artist, artId: c.artId, playing: this.record!.playing, needsFeed: this.waiting !== null && this.feeds.size === 0 } : null;
  }
}
