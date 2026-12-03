// 027 AC-4: whether Like this exists on a page (its tab on the feed, More like this on any card), kept current for the five wirings that draw cards.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { SYNC_STATE } from "../sync/client";
import { watchLikeOn } from "./likeOn";

const settings = (over: object = {}) => ({ enabled: true, background: true, recommend: true, buyAtMinimum: true, ...over });
const sync = (fanId = 9, error?: string) => ({ fanId, heardSeq: 0, pushedAt: 0, syncedAt: 0, ...(error ? { error } : {}) });

describe("watchLikeOn", () => {
  beforeEach(() => { fakeBrowser.reset(); vi.stubEnv("WXT_BANDPASS_SERVER", "https://server.test"); });
  it("is off until the stored standing is read, on while Recommendations is on and the sync is connected as this fan, and follows both", async () => {
    await fakeBrowser.storage.local.set({ settings: settings(), [SYNC_STATE]: sync() });
    const changed = vi.fn(); const w = watchLikeOn(9, changed);
    expect(w.on()).toBe(false);                                                    // nothing drawn on a guess
    await vi.waitFor(() => expect(w.on()).toBe(true));
    expect(changed).toHaveBeenCalledTimes(1);
    await fakeBrowser.storage.local.remove(SYNC_STATE);                             // Disconnect
    await vi.waitFor(() => expect(w.on()).toBe(false));
    await fakeBrowser.storage.local.set({ [SYNC_STATE]: sync(9, "refused") });      // a token that stopped working still gets its sentence on the feed
    await vi.waitFor(() => expect(w.on()).toBe(true));
    await fakeBrowser.storage.local.set({ settings: settings({ recommend: false }) });
    await vi.waitFor(() => expect(w.on()).toBe(false));
    const calls = changed.mock.calls.length;
    w.stop();
    await fakeBrowser.storage.local.set({ settings: settings() });
    await new Promise((r) => setTimeout(r, 10));
    expect(changed.mock.calls.length).toBe(calls);
  });
  it("027 A7: a card's More like this carries an id minted when the card is drawn, with nothing written; the press writes the record; a seed already listed keeps its id", async () => {
    document.body.innerHTML = `<menu-bar page-context="${JSON.stringify({ identity: { fanUsername: "fan" } }).replace(/"/g, "&quot;")}"></menu-bar>`;
    const known = { id: "00000000000000aa", seeds: ["a5"], kind: "release", bandId: 2, title: "Known", artist: "A", at: 1 };
    await fakeBrowser.storage.local.set({ settings: settings(), [SYNC_STATE]: sync(), "recommend:likes:9": [known] });
    const w = watchLikeOn(9, () => undefined);
    expect(w.href(document, "a7")).toBeUndefined();                                // off until the standing is read: no link on a guess
    await vi.waitFor(() => expect(w.on()).toBe(true));
    const href = w.href(document, "a7")!;
    expect(href).toMatch(/^https:\/\/bandcamp\.com\/fan\/feed#bandpass-like=[0-9a-f]{16}$/);
    expect(w.href(document, "a7")).toBe(href);                                     // the same address on every draw of the card
    expect(w.href(document, "t8")).not.toBe(href);
    expect((await fakeBrowser.storage.local.get("recommend:likes:9"))["recommend:likes:9"]).toEqual([known]);   // drawing writes nothing
    await vi.waitFor(() => expect(w.href(document, "a5")).toBe("https://bandcamp.com/fan/feed#bandpass-like=00000000000000aa"));   // already listed: its own address
    w.press({ key: "a7", bandId: 3 });
    await vi.waitFor(async () => expect(((await fakeBrowser.storage.local.get("recommend:likes:9"))["recommend:likes:9"] as unknown[]).length).toBe(2));
    const [first] = (await fakeBrowser.storage.local.get("recommend:likes:9"))["recommend:likes:9"] as Array<Record<string, unknown>>;
    expect(first).toMatchObject({ id: href.split("=")[1], seeds: ["a7"], kind: "release", bandId: 3, title: "", artist: "" });   // ids and no words: the answer names it
    expect(w.href(document, "a7")).toBe(href);
    document.querySelector("menu-bar")!.remove();
    expect(w.href(document, "a9")).toBeUndefined();                                // no feed known on this page: no link
    w.stop(); document.body.innerHTML = "";
  });
  it("another fan's connection, or Bandpass off, is off", async () => {
    await fakeBrowser.storage.local.set({ settings: settings(), [SYNC_STATE]: sync(8) });
    const w = watchLikeOn(9, () => undefined);
    await new Promise((r) => setTimeout(r, 10));
    expect(w.on()).toBe(false);
    await fakeBrowser.storage.local.set({ settings: settings({ enabled: false }), [SYNC_STATE]: sync(9) });
    await new Promise((r) => setTimeout(r, 10));
    expect(w.on()).toBe(false);
    w.stop();
  });
});
