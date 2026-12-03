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
