import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PlayerCommand, PlayerView } from "../messages";
import { DEFAULT_SHORTCUTS, type Shortcuts } from "../storage/shortcuts";
import { ownShadow, startShortcuts } from "./shortcuts";

const view = (over: Partial<PlayerView> = {}): PlayerView => ({
  current: { storyKey: "t1", trackId: 1, albumId: 2, bandId: 3, title: "T", artist: "A", album: "B", artId: 4, duration: 200, num: 1, tracks: [] },
  position: 60, duration: 200, buffered: 200, playing: true, busy: false, restored: false, needsFeed: false, note: null, queue: [], run: null, history: [], upcoming: [], volume: 1, ...over,
});

function press(target: EventTarget, key: string, mods: Partial<Pick<KeyboardEventInit, "shiftKey" | "ctrlKey" | "altKey" | "metaKey" | "repeat" | "code">> = {}): KeyboardEvent {
  const e = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, composed: true, ...mods });
  target.dispatchEvent(e);
  return e;
}

describe("keyboard shortcuts on the page (2026-09-09)", () => {
  let commands: PlayerCommand[]; let v: PlayerView | null; let bindings: Shortcuts; let stop: () => void;
  beforeEach(() => {
    document.body.innerHTML = '<input id="q"><div id="e" contenteditable="true"></div><p id="p">text</p>';
    commands = []; v = view(); bindings = DEFAULT_SHORTCUTS;
    stop = startShortcuts(document, { view: () => v, command: (c) => commands.push(c), bindings: () => bindings });
  });
  afterEach(() => { stop(); document.body.innerHTML = ""; });

  it("does nothing, and lets the page have the key, without a current track", () => {
    v = view({ current: null });
    const e = press(document.body, " ");
    expect(commands).toEqual([]);
    expect(e.defaultPrevented).toBe(false);
  });
  it("space toggles: pause while playing, resume while paused; the key is consumed", () => {
    const e = press(document.body, " ");
    expect(commands).toEqual([{ command: "pause" }]);
    expect(e.defaultPrevented).toBe(true);
    v = view({ playing: false });
    press(document.body, " ");
    expect(commands.at(-1)).toEqual({ command: "resume" });
  });
  it("left and right step tracks; up and down step releases in the run", () => {
    press(document.body, "ArrowRight"); press(document.body, "ArrowLeft"); press(document.body, "ArrowDown"); press(document.body, "ArrowUp");
    expect(commands).toEqual([{ command: "next" }, { command: "prev" }, { command: "runStep", delta: 1 }, { command: "runStep", delta: -1 }]);
  });
  it("shift with left and right seeks 15 seconds, clamped to the track", () => {
    press(document.body, "ArrowRight", { shiftKey: true });
    press(document.body, "ArrowLeft", { shiftKey: true });
    expect(commands).toEqual([{ command: "seek", position: 75 }, { command: "seek", position: 45 }]);
    v = view({ position: 195 }); press(document.body, "ArrowRight", { shiftKey: true });
    expect(commands.at(-1)).toEqual({ command: "seek", position: 200 });
    v = view({ position: 5 }); press(document.body, "ArrowLeft", { shiftKey: true });
    expect(commands.at(-1)).toEqual({ command: "seek", position: 0 });
  });
  it("2026-11-11: digits 0 to 9 seek to 0 % to 90 % of the track; held too; consumed while a track is current even before its length is known (the fan page's own 1 to 4 switch its tabs); switched off, the page keeps the key", () => {
    press(document.body, "3"); press(document.body, "0"); press(document.body, "9", { repeat: true });
    expect(commands).toEqual([{ command: "seek", position: 60 }, { command: "seek", position: 0 }, { command: "seek", position: 180 }]);
    v = view({ duration: 0 });
    let e = press(document.body, "2");
    expect(e.defaultPrevented).toBe(true); expect(commands).toHaveLength(3);
    v = view({ current: null }); // ours with nothing playing too: the fan page's 1 to 4 no longer switch its tabs (2026-11-11)
    e = press(document.body, "4");
    expect(e.defaultPrevented).toBe(true); expect(commands).toHaveLength(3);
    v = view();
    press(document.body, "1", { metaKey: true });
    bindings = { ...DEFAULT_SHORTCUTS, digitsSeek: false };
    e = press(document.body, "1");
    expect(e.defaultPrevented).toBe(false);
    expect(commands).toHaveLength(3);
  });
  it("2026-11-11: ` plays the playing album from its first track with audio; a held key fires once; nothing to play, the page keeps the key", () => {
    const t = (id: number, num: number, streamable?: false) => ({ trackId: id, albumId: 2, bandId: 3, title: "T", artist: "A", artId: 4, duration: 100, num, ...(streamable === false ? { streamable } : {}) });
    v = view({ current: { ...view().current!, tracks: [t(10, 1, false), t(11, 2), t(12, 3)] } });
    const e = press(document.body, "`", { code: "Backquote" });
    expect(commands).toEqual([{ command: "playTrack", trackId: 11 }]); expect(e.defaultPrevented).toBe(true);
    press(document.body, "`", { code: "Backquote", repeat: true }); press(document.body, "`", { code: "Backquote", ctrlKey: true });
    v = view({ current: { ...view().current!, releaseType: "a", tracks: [t(10, 1, false)] } });
    expect(press(document.body, "`", { code: "Backquote" }).defaultPrevented).toBe(false);
    expect(commands).toHaveLength(1);
  });
  it("2026-11-10: < and > seek back and forward 20 seconds, clamped to the track, a held key repeating; never with Ctrl, Alt or Meta", () => {
    const e = press(document.body, "<", { shiftKey: true });
    press(document.body, ">", { shiftKey: true });
    expect(commands).toEqual([{ command: "seek", position: 40 }, { command: "seek", position: 80 }]);
    expect(e.defaultPrevented).toBe(true);
    v = view({ position: 195 }); press(document.body, ">", { shiftKey: true, repeat: true });
    expect(commands.at(-1)).toEqual({ command: "seek", position: 200 });
    v = view({ position: 5 }); press(document.body, "<");
    expect(commands.at(-1)).toEqual({ command: "seek", position: 0 });
    press(document.body, ">", { shiftKey: true, ctrlKey: true }); press(document.body, "<", { metaKey: true });
    expect(commands.length).toBe(4);
  });
  it("2026-11-10 (the person: < and > did nothing): the keys that carry < and > scrub without Shift too, read by their place on the keyboard", () => {
    const e = press(document.body, ",", { code: "Comma" });
    press(document.body, ".", { code: "Period" });
    expect(commands).toEqual([{ command: "seek", position: 40 }, { command: "seek", position: 80 }]);
    expect(e.defaultPrevented).toBe(true);
    press(document.body, ",", { code: "Comma", metaKey: true });
    expect(commands.length).toBe(2);
  });
  it("leaves typing alone: inputs, editable regions, and keys with modifiers that are not bound", () => {
    press(document.getElementById("q")!, " ");
    press(document.getElementById("e")!, "ArrowRight");
    press(document.body, "ArrowRight", { ctrlKey: true });
    press(document.body, "ArrowRight", { metaKey: true });
    expect(commands).toEqual([]);
  });
  it("2026-11-11: ` on a single track (a wishlisted track) plays its album from the first track there, once the album is loaded; before, nothing", () => {
    const t = (id: number, num: number) => ({ trackId: id, albumId: 2, bandId: 3, title: "T", artist: "A", artId: 4, duration: 100, num });
    const single = { ...view().current!, storyKey: "t13", trackId: 13, releaseType: "t" as const, tracks: [t(13, 3)] };
    v = view({ current: single });
    let album: PlayerView["current"] = null; const playIn: number[] = [];
    stop(); stop = startShortcuts(document, { view: () => v, command: (c) => commands.push(c), bindings: () => bindings, album: () => album, playIn: (id) => playIn.push(id) });
    expect(press(document.body, "`", { code: "Backquote" }).defaultPrevented).toBe(true);
    expect(playIn).toEqual([]); expect(commands).toEqual([]);
    album = { ...single, storyKey: "t13", tracks: [t(11, 1), t(12, 2), t(13, 3)] };
    press(document.body, "`", { code: "Backquote" });
    expect(playIn).toEqual([11]); expect(commands).toEqual([]);
  });
  it("019: leaves typing alone inside our own closed roots, where a document listener sees only the host", () => {
    const host = document.createElement("div"); document.body.append(host);
    const shadow = host.attachShadow({ mode: "closed" });
    shadow.innerHTML = '<input id="f"><button id="b">x</button>';
    v = view({ current: { ...view().current!, tracks: [1, 2, 3].map((n) => ({ trackId: 10 + n, albumId: 2, bandId: 3, title: "T", artist: "A", artId: 4, duration: 100, num: n })) } });
    (shadow.getElementById("f") as HTMLInputElement).focus();
    // Dispatched on the host: what a capture listener on the document sees of a key typed in a closed root.
    press(host, "3"); press(host, "<"); press(host, "ArrowRight"); press(host, " ");
    expect(commands.length).toBeGreaterThan(0);
    commands.length = 0;
    ownShadow(host, shadow);
    for (const k of ["3", "<", ">", "ArrowRight", " "]) expect(press(host, k).defaultPrevented).toBe(false);
    (shadow.getElementById("b") as HTMLButtonElement).focus();
    press(host, " ");
    expect(commands).toEqual([]);
    (shadow.getElementById("b") as HTMLButtonElement).blur();
    press(host, "3");
    expect(commands).toEqual([{ command: "seek", position: 60 }]);
  });
  it("leaves a focused slider alone (the bar's scrubber and volume take the arrows themselves)", () => {
    document.body.innerHTML += '<div id="s" role="slider" tabindex="0"></div>';
    press(document.getElementById("s")!, "ArrowUp"); press(document.getElementById("s")!, "ArrowRight");
    expect(commands).toEqual([]);
  });
  it("013: a focused control keeps its own keys: Space and Enter on a button or a checkbox, the arrows inside a radio group (live pass)", () => {
    document.body.innerHTML += '<button id="b">Show</button><div role="checkbox" id="c" tabindex="0"></div><div role="radiogroup"><button role="radio" id="r">One</button></div>';
    press(document.getElementById("b")!, " "); press(document.getElementById("b")!, "Enter");
    press(document.getElementById("c")!, " ");
    press(document.getElementById("r")!, "ArrowRight"); press(document.getElementById("r")!, " ");
    expect(commands).toEqual([]);
    // A plain button still lets the arrows step tracks: only a group that moves on arrows keeps them.
    press(document.getElementById("b")!, "ArrowRight");
    expect(commands.length).toBe(1);
  });
  it("a held key repeats seeks but not transport", () => {
    press(document.body, " ", { repeat: true }); press(document.body, "ArrowRight", { repeat: true });
    expect(commands).toEqual([]);
    press(document.body, "ArrowRight", { shiftKey: true, repeat: true });
    expect(commands).toEqual([{ command: "seek", position: 75 }]);
  });
  it("follows the person's bindings and the master switch, and stops listening on stop", () => {
    bindings = { ...DEFAULT_SHORTCUTS, keys: { ...DEFAULT_SHORTCUTS.keys, nextTrack: "J", toggle: "K" } };
    press(document.body, "j"); press(document.body, "k"); press(document.body, "ArrowRight");
    expect(commands).toEqual([{ command: "next" }, { command: "pause" }]);
    bindings = { ...DEFAULT_SHORTCUTS, enabled: false };
    press(document.body, " ");
    expect(commands.length).toBe(2);
    bindings = DEFAULT_SHORTCUTS;
    stop();
    press(document.body, " ");
    expect(commands.length).toBe(2);
  });
});
