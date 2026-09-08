import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
