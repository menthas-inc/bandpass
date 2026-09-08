import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { getSettings, onSettingsChanged, setEnabled } from "./settings";

describe("settings storage", () => {
  beforeEach(() => fakeBrowser.reset());

  it("defaults to enabled", async () => {
    expect(await getSettings()).toEqual({ enabled: true });
  });
  it("reads a malformed value as enabled", async () => {
    await fakeBrowser.storage.local.set({ settings: { enabled: "nope" } });
    expect(await getSettings()).toEqual({ enabled: true });
  });
  it("persists the switch in local storage only", async () => {
    await setEnabled(false);
    expect(await getSettings()).toEqual({ enabled: false });
    expect(await fakeBrowser.storage.local.get("settings")).toEqual({ settings: { enabled: false } });
    expect(await fakeBrowser.storage.sync.get("settings")).toEqual({});
  });
  it("notifies once per change and unsubscribes", async () => {
    const cb = vi.fn();
    const off = onSettingsChanged(cb);
    await setEnabled(false);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenLastCalledWith({ enabled: false });
    off();
    await setEnabled(true);
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
