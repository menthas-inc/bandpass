import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { getSettings, onSettingsChanged, setBackground, setEnabled } from "./settings";

describe("settings storage", () => {
  beforeEach(() => fakeBrowser.reset());

  it("defaults to enabled with background on", async () => {
    expect(await getSettings()).toEqual({ enabled: true, background: true });
  });
  it("fills a partial or malformed value with defaults (001's shape still reads)", async () => {
    await fakeBrowser.storage.local.set({ settings: { enabled: false } });
    expect(await getSettings()).toEqual({ enabled: false, background: true });
    await fakeBrowser.storage.local.set({ settings: { enabled: "nope", background: 3 } });
    expect(await getSettings()).toEqual({ enabled: true, background: true });
  });
  it("persists each switch in local storage only, independently", async () => {
    await setEnabled(false);
    await setBackground(false);
    expect(await getSettings()).toEqual({ enabled: false, background: false });
    await setEnabled(true);
    expect(await getSettings()).toEqual({ enabled: true, background: false });
    expect(await fakeBrowser.storage.sync.get("settings")).toEqual({});
  });
  it("notifies once per change and unsubscribes", async () => {
    const cb = vi.fn();
    const off = onSettingsChanged(cb);
    await setEnabled(false);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenLastCalledWith({ enabled: false, background: true });
    off();
    await setEnabled(true);
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
