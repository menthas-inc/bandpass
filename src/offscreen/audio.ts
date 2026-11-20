// The one audio element Bandpass owns, in the offscreen document. Receives a stream
// URL over its port and keeps it in memory for that load only. Reports ticks, the
// end, errors, the ten-second mark, and media-key presses. Nothing here reads
// storage or bandcamp.com (BP-3, BP-8).
import { SCHEDULER } from "../scheduler/config";
import { artUrl, OffscreenToWorker, WorkerToOffscreen } from "../messages";

export interface AudioLike {
  src: string; currentTime: number; duration: number; paused: boolean; volume: number; readonly buffered: { length: number; start(i: number): number; end(i: number): number };
  play(): Promise<void>; pause(): void; load(): void;
  addEventListener(type: string, cb: () => void): void; removeEventListener(type: string, cb: () => void): void;
}
export interface PortLike { postMessage(m: unknown): void; onMessage: { addListener(cb: (m: unknown) => void): void }; onDisconnect: { addListener(cb: () => void): void } }

export const TICK_MS = 250;
/** Seconds of cumulative playback before the story is seen: one number, shared with the host-player observer (three since 2026-09-09). */
export const SEEN_AFTER_SECONDS = SCHEDULER.seenAfterSeconds;

export function startAudio(audio: AudioLike, port: PortLike, mediaSession: MediaSession | null = typeof navigator !== "undefined" ? navigator.mediaSession ?? null : null): () => void {
  const send = (m: OffscreenToWorker) => { try { port.postMessage(m); } catch { /* worker gone; it will reconnect */ } };
  let timer: ReturnType<typeof setInterval> | null = null;
  let last: number | null = null;
  let played = 0;
  let reported = false;
  let currentUrl = "";

  const buffered = () => { try { const b = audio.buffered; return b.length && audio.duration ? Math.min(1, b.end(b.length - 1) / audio.duration) : 0; } catch { return 0; } };
  const tick = () => send({ type: "tick", position: audio.currentTime || 0, buffered: buffered(), duration: Number.isFinite(audio.duration) ? audio.duration : 0, played });
  const startTicks = () => { if (!timer) timer = setInterval(tick, TICK_MS); };
  const stopTicks = () => { if (timer) { clearInterval(timer); timer = null; } };

  const onTime = () => {
    const now = audio.currentTime;
    if (last !== null) { const d = now - last; if (d > 0 && d < 30) played += d; }
    last = now;
    if (!reported && played >= SEEN_AFTER_SECONDS) { reported = true; send({ type: "playedSeen" }); }
  };
  const onPlay = () => { startTicks(); send({ type: "playing", playing: true }); tick(); };
  const onPause = () => { stopTicks(); send({ type: "playing", playing: false }); tick(); };
  const onEnded = () => { stopTicks(); send({ type: "ended" }); };
  const onError = () => { stopTicks(); send({ type: "error", kind: "network" }); };
  audio.addEventListener("timeupdate", onTime);
  audio.addEventListener("play", onPlay);
  audio.addEventListener("pause", onPause);
  audio.addEventListener("ended", onEnded);
  audio.addEventListener("error", onError);

  const setMetadata = (m: { title: string; artist: string; album: string; artId: number } | null) => {
    if (!mediaSession) return;
    try {
      if (!m) { mediaSession.metadata = null; return; }
      const src = artUrl(m.artId, 5);
      mediaSession.metadata = new MediaMetadata({ title: m.title, artist: m.artist, album: m.album, artwork: src ? [{ src, sizes: "700x700", type: "image/jpeg" }] : [] });
    } catch { /* metadata is cosmetic */ }
  };
  if (mediaSession) {
    const handlers: Array<[MediaSessionAction, () => void]> = [
      ["play", () => send({ type: "mediaKey", command: "resume" })],
      ["pause", () => send({ type: "mediaKey", command: "pause" })],
      ["nexttrack", () => send({ type: "mediaKey", command: "next" })],
      ["previoustrack", () => send({ type: "mediaKey", command: "prev" })],
    ];
    for (const [action, cb] of handlers) { try { mediaSession.setActionHandler(action, cb); } catch { /* unsupported action */ } }
  }

  const handle = (raw: unknown) => {
    const p = WorkerToOffscreen.safeParse(raw);
    if (!p.success) return;
    const m = p.data;
    try {
      switch (m.type) {
        case "load": {
          last = null; played = 0; reported = false;
          currentUrl = m.stream.url;
          audio.src = m.stream.url;
          const seekThenPlay = () => {
            audio.removeEventListener("loadedmetadata", seekThenPlay);
            if (m.startAt > 0) audio.currentTime = m.startAt;
            if (m.autoplay) void audio.play().catch(() => send({ type: "error", kind: "other" }));
            else tick();
          };
          audio.addEventListener("loadedmetadata", seekThenPlay);
          audio.load();
          setMetadata(m.metadata);
          break;
        }
        case "pause": audio.pause(); break;
        case "resume": void audio.play().catch(() => send({ type: "error", kind: "other" })); break;
        case "seek": {
          // Bandcamp's stream is rate-limited on range requests; its own player reloads with `&nl=1`
          // for a seek outside what is buffered, and so does this one.
          let inBuffer = false;
          try { const b = audio.buffered; for (let i = 0; i < b.length; i++) if (b.start(i) <= m.position && m.position <= b.end(i)) inBuffer = true; } catch { inBuffer = true; }
          if (!inBuffer && currentUrl && !/[?&]nl=1$/.test(currentUrl)) {
            const wasPlaying = !audio.paused;
            currentUrl = `${currentUrl}${currentUrl.includes("?") ? "&" : "?"}nl=1`;
            const seekThenPlay = () => { audio.removeEventListener("loadedmetadata", seekThenPlay); audio.currentTime = m.position; last = m.position; if (wasPlaying) void audio.play().catch(() => send({ type: "error", kind: "other" })); tick(); };
            audio.addEventListener("loadedmetadata", seekThenPlay);
            audio.src = currentUrl; audio.load();
            break;
          }
          audio.currentTime = m.position; last = m.position; tick(); break;
        }
        case "volume": audio.volume = m.level; break;
        case "unload": audio.pause(); audio.src = ""; setMetadata(null); stopTicks(); last = null; played = 0; reported = false; break;
      }
    } catch { send({ type: "error", kind: "other" }); }
  };
  port.onMessage.addListener(handle);
  send({ type: "ready" });
  return () => {
    stopTicks();
    for (const [t, cb] of [["timeupdate", onTime], ["play", onPlay], ["pause", onPause], ["ended", onEnded], ["error", onError]] as const) audio.removeEventListener(t, cb);
    setMetadata(null);
  };
}
