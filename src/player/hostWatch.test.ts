import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { readTralbumPage } from "../host/bandpage";
import { watchHostAudio } from "./hostWatch";

describe("watchHostAudio (004 AC-3)", () => {
  beforeEach(() => { document.body.innerHTML = "<audio></audio>"; vi.useFakeTimers(); });
  afterEach(() => { document.body.innerHTML = ""; vi.useRealTimers(); });
  it("opens a short-lived port per host play, says so, and lets it go", async () => {
    const sent: unknown[] = []; let connects = 0; let disconnected = 0;
    const stop = watchHostAudio(document, () => { connects++; return { postMessage: (m: unknown) => sent.push(m), onDisconnect: { addListener: () => undefined }, disconnect: () => { disconnected++; } }; });
    expect(connects).toBe(0);
    const a = document.querySelector("audio")!;
    a.dispatchEvent(new Event("play"));
    a.dispatchEvent(new Event("play"));
    expect(connects).toBe(2);
    expect(sent).toEqual([{ type: "hostPlaying" }, { type: "hostPlaying" }]);
    await vi.advanceTimersByTimeAsync(1_100);
    expect(disconnected).toBe(2);
    stop();
  });
});

describe("watchHostAudio on a release's own page (011 AC-8)", () => {
  const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/bandpage-album.html"), "utf8");
  const port = () => ({ postMessage: () => undefined, onDisconnect: { addListener: () => undefined }, disconnect: () => undefined });
  const tick = (el: HTMLAudioElement, t: number) => { Object.defineProperty(el, "currentTime", { configurable: true, value: t }); el.dispatchEvent(new Event("timeupdate")); };
  const flush = () => new Promise((r) => setTimeout(r, 0));
  beforeEach(() => { fakeBrowser.reset(); document.documentElement.innerHTML = fixture.replace(/^<!--[\s\S]*?-->\s*<html>/, "").replace(/<\/html>\s*$/, ""); });
  afterEach(() => { document.body.innerHTML = ""; });

  it("three seconds of Bandcamp's own player write the playing track and its album to the heard record, and nothing else", async () => {
    const page = readTralbumPage(document)!;
    const stop = watchHostAudio(document, port, { heard: { fanId: 99, page } });
    const a = document.querySelector<HTMLAudioElement>("body > audio")!;
    tick(a, 0); tick(a, 1.5);
    await flush();
    expect((await fakeBrowser.storage.local.get("heard:99"))["heard:99"]).toBeUndefined();
    tick(a, 3.2);
    await vi.waitFor(async () => {
      const rec = (await fakeBrowser.storage.local.get("heard:99"))["heard:99"] as { keys: Record<string, number> } | undefined;
      expect(Object.keys(rec?.keys ?? {}).sort()).toEqual(["a2103265278", "t1245141080"]);
    });
    expect(Object.keys(await fakeBrowser.storage.local.get(null))).toEqual(["heard:99"]);
    stop();
  });
  it("without the heard options it only says Bandcamp's player started", async () => {
    const stop = watchHostAudio(document, port);
    const a = document.querySelector<HTMLAudioElement>("body > audio")!;
    tick(a, 0); tick(a, 5);
    await flush();
    expect(await fakeBrowser.storage.local.get(null)).toEqual({});
    stop();
  });
});

