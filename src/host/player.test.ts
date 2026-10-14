import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { observePlayback } from "./player";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/player.html"), "utf8");

function audio(): HTMLAudioElement { return document.querySelector("body > audio") as HTMLAudioElement; }
function setPlaying(key: string | null) {
  for (const s of document.querySelectorAll(".story-innards")) s.classList.remove("playing");
  if (key) document.querySelector(`li[data-story-tralbum-key="${key}"] .story-innards`)!.classList.add("playing");
}
function tick(el: HTMLAudioElement, currentTime: number) {
  Object.defineProperty(el, "currentTime", { configurable: true, value: currentTime });
  el.dispatchEvent(new Event("timeupdate"));
}

describe("observePlayback (003 AC-15)", () => {
  let played: Array<[string, number]>;
  let stop: () => void;
  beforeEach(() => { document.body.innerHTML = fixture; played = []; });
  afterEach(() => { stop?.(); document.body.innerHTML = ""; });

  it("reports the playing story once ten cumulative seconds have passed, once", () => {
    stop = observePlayback(document, (key, s) => played.push([key, s]), { threshold: 10 });
    setPlaying("t100");
    const a = audio();
    tick(a, 0); tick(a, 3); tick(a, 6); tick(a, 9.5);
    expect(played).toEqual([]);
    tick(a, 10.2);
    expect(played).toEqual([["t100", expect.any(Number)]]);
    tick(a, 20);
    expect(played.length).toBe(1);
  });
  it("accumulates across a seek and resets when the source changes", () => {
    stop = observePlayback(document, (key, s) => played.push([key, s]), { threshold: 10 });
    setPlaying("a200");
    const a = audio();
    tick(a, 0); tick(a, 4); tick(a, 60); tick(a, 64);
    expect(played).toEqual([]);
    tick(a, 66.5);
    expect(played).toEqual([["a200", expect.any(Number)]]);
    a.dispatchEvent(new Event("loadstart"));
    setPlaying("t100");
    tick(a, 0); tick(a, 5);
    expect(played.length).toBe(1);
    tick(a, 11);
    expect(played[1]).toEqual(["t100", expect.any(Number)]);
  });
  it("resolves the story from the playing class on every tick, so a swap mid-track starts over", () => {
    stop = observePlayback(document, (key, s) => played.push([key, s]), { threshold: 10 });
    setPlaying("t100");
    const a = audio();
    tick(a, 0); tick(a, 6);
    setPlaying("a200");
    tick(a, 7); tick(a, 12);
    expect(played).toEqual([]);
    tick(a, 18);
    expect(played).toEqual([["a200", expect.any(Number)]]);
  });
  it("re-binds when Bandcamp replaces the audio element, and stops cleanly", async () => {
    stop = observePlayback(document, (key, s) => played.push([key, s]), { threshold: 10 });
    const old = audio();
    old.remove();
    const fresh = document.createElement("audio");
    document.body.append(fresh);
    await new Promise((r) => setTimeout(r, 0));
    setPlaying("t100");
    tick(fresh, 0); tick(fresh, 5); tick(fresh, 11);
    expect(played.length).toBe(1);
    stop();
    tick(fresh, 30); tick(fresh, 50);
    expect(played.length).toBe(1);
  });
  it("adds passive listeners only and never prevents default", () => {
    const spy = vi.spyOn(HTMLMediaElement.prototype, "addEventListener");
    stop = observePlayback(document, () => undefined);
    expect(spy).toHaveBeenCalled();
    for (const call of spy.mock.calls) expect((call[2] as AddEventListenerOptions)?.passive).toBe(true);
    const ev = new Event("timeupdate", { cancelable: true });
    audio().dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
  });
  it("does nothing without an audio element", () => {
    document.querySelector("audio")!.remove();
    expect(() => { stop = observePlayback(document, () => undefined); }).not.toThrow();
  });
  it("reports when Bandcamp's audio starts, gates seen writes, and stands down when the page has two audio elements (004 AC-3, AC-15)", () => {
    const started = vi.fn();
    let seenOn = false;
    stop = observePlayback(document, (key, s) => played.push([key, s]), { threshold: 10, onStart: started, seenEnabled: () => seenOn });
    const a = audio();
    a.dispatchEvent(new Event("play"));
    expect(started).toHaveBeenCalledTimes(1);
    setPlaying("t100");
    tick(a, 0); tick(a, 6); tick(a, 12);
    expect(played).toEqual([]); // Bandpass owns play: nothing marked
    seenOn = true;
    tick(a, 15);
    expect(played.length).toBe(1);
    stop();
    // Album pages carry two audio elements; both are Bandcamp's and both are watched.
    const second = document.createElement("audio");
    document.body.append(second);
    const started2 = vi.fn();
    stop = observePlayback(document, () => undefined, { onStart: started2 });
    second.dispatchEvent(new Event("play"));
    a.dispatchEvent(new Event("play"));
    expect(started2).toHaveBeenCalledTimes(2);
    // Another extension's player, in its own container, is not.
    const bes = document.createElement("div"); bes.className = "bes-player"; const foreign = document.createElement("audio"); bes.append(foreign); document.body.append(bes);
    stop(); stop = observePlayback(document, () => undefined, { onStart: started2 });
    foreign.dispatchEvent(new Event("play"));
    expect(started2).toHaveBeenCalledTimes(2);
  });
});

describe("observePlayback with a resolver (011 AC-8)", () => {
  afterEach(() => { document.body.innerHTML = ""; });
  it("counts whatever key the resolver names, not the feed's story", () => {
    document.body.innerHTML = "<audio></audio>";
    let key: string | null = "t7";
    const played: string[] = [];
    const stop = observePlayback(document, (k) => played.push(k), { threshold: 3, resolve: () => key });
    const a = audio();
    tick(a, 0); tick(a, 2); tick(a, 3.5);
    expect(played).toEqual(["t7"]);
    key = null;
    a.dispatchEvent(new Event("loadstart"));
    tick(a, 0); tick(a, 9);
    expect(played).toEqual(["t7"]);
    stop();
  });
});

