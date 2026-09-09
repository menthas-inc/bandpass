import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startAudio, TICK_MS, type AudioLike, type PortLike } from "./audio";

class FakeAudio implements AudioLike {
  src = ""; currentTime = 0; duration = 200; paused = true; volume = 1; buffered = { length: 1, start: () => 0, end: () => 100 };
  private listeners = new Map<string, Set<() => void>>();
  loaded = 0;
  async play() { this.paused = false; this.emit("play"); }
  pause() { this.paused = true; this.emit("pause"); }
  load() { this.loaded++; queueMicrotask(() => this.emit("loadedmetadata")); }
  addEventListener(t: string, cb: () => void) { (this.listeners.get(t) ?? this.listeners.set(t, new Set()).get(t)!).add(cb); }
  removeEventListener(t: string, cb: () => void) { this.listeners.get(t)?.delete(cb); }
  emit(t: string) { for (const cb of this.listeners.get(t) ?? []) cb(); }
  time(t: number) { this.currentTime = t; this.emit("timeupdate"); }
}
class FakePort implements PortLike {
  sent: unknown[] = [];
  private cbs: Array<(m: unknown) => void> = [];
  postMessage(m: unknown) { this.sent.push(m); }
  onMessage = { addListener: (cb: (m: unknown) => void) => { this.cbs.push(cb); } };
  onDisconnect = { addListener: () => undefined };
  receive(m: unknown) { for (const cb of this.cbs) cb(m); }
  types() { return this.sent.map((m) => (m as { type: string }).type); }
}
const meta = { title: "T", artist: "A", album: "B", artId: 7 };
const load = (url = "https://t4.bcbits.com/s/1", startAt = 0, autoplay = true) => ({ type: "load", stream: { trackId: 1, url }, startAt, autoplay, metadata: meta });

describe("offscreen audio (004 AC-8, AC-14, AC-15, AC-16)", () => {
  let audio: FakeAudio; let port: FakePort; let session: { metadata: unknown; setActionHandler: ReturnType<typeof vi.fn> };
  let stop: () => void;
  beforeEach(() => {
    vi.useFakeTimers();
    audio = new FakeAudio(); port = new FakePort();
    session = { metadata: null, setActionHandler: vi.fn() };
    vi.stubGlobal("MediaMetadata", class { constructor(public init: unknown) {} });
    stop = startAudio(audio, port, session as unknown as MediaSession);
  });
  afterEach(() => { stop(); vi.useRealTimers(); });

  it("loads the stream, seeks, plays, ticks four times a second, and sets media metadata from the art id", async () => {
    expect(port.types()).toEqual(["ready"]);
    port.receive(load("https://t4.bcbits.com/s/1", 42));
    await vi.advanceTimersByTimeAsync(0);
    expect(audio.src).toBe("https://t4.bcbits.com/s/1");
    expect(audio.currentTime).toBe(42);
    expect(audio.paused).toBe(false);
    await vi.advanceTimersByTimeAsync(TICK_MS * 4 + 5);
    expect(port.types().filter((t) => t === "tick").length).toBeGreaterThanOrEqual(4);
    const md = (session.metadata as { init: { title: string; artwork: Array<{ src: string }> } }).init;
    expect(md.title).toBe("T");
    expect(md.artwork[0]!.src).toBe("https://f4.bcbits.com/img/a7_5.jpg");
    expect(JSON.stringify(port.sent)).not.toContain("bcbits.com/s");
  });
  it("reports the seen threshold (three cumulative seconds) once, ignoring seeks, and reports the end", async () => {
    port.receive(load()); await vi.advanceTimersByTimeAsync(0);
    audio.time(0); audio.time(1.5); audio.time(90); audio.time(91); // 1.5 + 1, the seek skipped
    expect(port.types()).not.toContain("playedSeen");
    audio.time(92.5);
    expect(port.types().filter((t) => t === "playedSeen").length).toBe(1);
    audio.time(120);
    expect(port.types().filter((t) => t === "playedSeen").length).toBe(1);
    audio.emit("ended");
    expect(port.types()).toContain("ended");
  });
  it("pause, resume, seek and unload do what they say; unload clears metadata and stops ticking", async () => {
    port.receive(load()); await vi.advanceTimersByTimeAsync(0);
    port.receive({ type: "pause" }); expect(audio.paused).toBe(true);
    port.receive({ type: "resume" }); await vi.advanceTimersByTimeAsync(0); expect(audio.paused).toBe(false);
    port.receive({ type: "seek", position: 77 }); expect(audio.currentTime).toBe(77); // inside the buffered range
    port.receive({ type: "seek", position: 150 }); await vi.advanceTimersByTimeAsync(0);
    expect(audio.src.endsWith("&nl=1") || audio.src.endsWith("?nl=1")).toBe(true); // outside: reloaded like Bandcamp's player
    expect(audio.currentTime).toBe(150);
    port.receive({ type: "unload" });
    expect(audio.src).toBe(""); expect(session.metadata).toBeNull();
    const n = port.types().filter((t) => t === "tick").length;
    await vi.advanceTimersByTimeAsync(TICK_MS * 4);
    expect(port.types().filter((t) => t === "tick").length).toBe(n);
  });
  it("registers the four media-key handlers and forwards them as commands; rejects a bad url", () => {
    const actions = session.setActionHandler.mock.calls.map((c) => c[0]);
    expect(actions.sort()).toEqual(["nexttrack", "pause", "play", "previoustrack"]);
    const next = session.setActionHandler.mock.calls.find((c) => c[0] === "nexttrack")![1] as () => void;
    next();
    expect(port.sent.at(-1)).toEqual({ type: "mediaKey", command: "next" });
    port.receive(load("http://evil.example/x"));
    expect(audio.src).toBe("");
  });
});

describe("volume (2026-09-09)", () => {
  it("sets the element's volume from the worker, clamped, and keeps it across loads", async () => {
    vi.useFakeTimers();
    const audio = new FakeAudio(); const port = new FakePort();
    const stop = startAudio(audio, port, null);
    port.receive({ type: "volume", level: 0.4 });
    expect(audio.volume).toBe(0.4);
    port.receive(load()); await vi.advanceTimersByTimeAsync(0);
    expect(audio.volume).toBe(0.4);
    port.receive({ type: "volume", level: 7 });
    expect(audio.volume).toBe(0.4); // out of range fails the schema and changes nothing
    port.receive({ type: "volume", level: 0 });
    expect(audio.volume).toBe(0);
    stop(); vi.useRealTimers();
  });
});
