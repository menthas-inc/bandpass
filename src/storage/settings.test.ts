import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { getSettings, onSettingsChanged, setBackground, setEnabled, setRecommend } from "./settings";

describe("settings storage", () => {
  beforeEach(() => fakeBrowser.reset());

  it("defaults to enabled with background on, and recommendations off (009 AC-1)", async () => {
    expect(await getSettings()).toEqual({ enabled: true, background: true, recommend: false, buyAtMinimum: true });
  });
  it("round-trips the Recommendations switch, drops a stored Exploration level (027: the pass it set is gone), and reads the two earlier switches as one", async () => {
    await fakeBrowser.storage.local.set({ settings: { enabled: true, background: true, recommend: false, recommendExplore: "wide", buyAtMinimum: true } });
    await setRecommend({ on: true });
    expect(await getSettings()).toEqual({ enabled: true, background: true, recommend: true, buyAtMinimum: true });
    expect((await fakeBrowser.storage.local.get("settings")).settings).toEqual({ enabled: true, background: true, recommend: true, buyAtMinimum: true });
    await fakeBrowser.storage.local.set({ settings: { enabled: true, background: true, recommend: 1 } });
    expect(await getSettings()).toMatchObject({ recommend: false });
    await fakeBrowser.storage.local.set({ settings: { enabled: true, background: true, recommendCollect: false, recommendShow: true } });
    expect(await getSettings()).toMatchObject({ recommend: true });
  });
  it("fills a partial or malformed value with defaults (001's shape still reads)", async () => {
    await fakeBrowser.storage.local.set({ settings: { enabled: false } });
    expect(await getSettings()).toMatchObject({ enabled: false, background: true });
    await fakeBrowser.storage.local.set({ settings: { enabled: "nope", background: 3 } });
    expect(await getSettings()).toMatchObject({ enabled: true, background: true });
  });
  it("persists each switch in local storage only, independently", async () => {
    await setEnabled(false);
    await setBackground(false);
    expect(await getSettings()).toMatchObject({ enabled: false, background: false });
    await setEnabled(true);
    expect(await getSettings()).toMatchObject({ enabled: true, background: false });
    expect(await fakeBrowser.storage.sync.get("settings")).toEqual({});
  });
  it("notifies once per change and unsubscribes", async () => {
    const cb = vi.fn();
    const off = onSettingsChanged(cb);
    await setEnabled(false);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false, background: true }));
    off();
    await setEnabled(true);
    expect(cb).toHaveBeenCalledTimes(1);
  });
  it("buys at the minimum by default; the switch round-trips (2026-09-14)", async () => {
    const { getSettings, setBuyAtMinimum } = await import("./settings");
    expect((await getSettings()).buyAtMinimum).toBe(true);
    await setBuyAtMinimum(false);
    expect((await getSettings()).buyAtMinimum).toBe(false);
  });
});
