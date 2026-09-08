import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { watchHostAudio } from "./hostWatch";

describe("watchHostAudio (004 AC-3)", () => {
  beforeEach(() => { document.body.innerHTML = "<audio></audio>"; });
  afterEach(() => { document.body.innerHTML = ""; });
  it("connects on the first host play and says so, once per play, and disconnects on stop", () => {
    const sent: unknown[] = []; let connects = 0; let disconnected = false;
    const stop = watchHostAudio(document, () => { connects++; return { postMessage: (m: unknown) => sent.push(m), onDisconnect: { addListener: () => undefined }, disconnect: () => { disconnected = true; } }; });
    expect(connects).toBe(0);
    const a = document.querySelector("audio")!;
    a.dispatchEvent(new Event("play"));
    a.dispatchEvent(new Event("play"));
    expect(connects).toBe(1);
    expect(sent).toEqual([{ type: "hostPlaying" }, { type: "hostPlaying" }]);
    stop();
    expect(disconnected).toBe(true);
  });
});
