import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { DEFAULT_SHORTCUTS, getShortcuts, onShortcutsChanged, setShortcuts } from "./shortcuts";

describe("shortcuts storage (2026-09-09)", () => {
  beforeEach(() => fakeBrowser.reset());
  it("defaults: on, the seven keys, digits seek", async () => {
    expect(await getShortcuts()).toEqual(DEFAULT_SHORTCUTS);
    expect(DEFAULT_SHORTCUTS).toEqual({ enabled: true, digitsSeek: true, keys: { toggle: "Space", nextTrack: "ArrowRight", prevTrack: "ArrowLeft", nextRelease: "ArrowDown", prevRelease: "ArrowUp", seekForward: "Shift+ArrowRight", seekBack: "Shift+ArrowLeft" } });
  });
  it("fills a partial or malformed value with defaults, key by key", async () => {
    await fakeBrowser.storage.local.set({ shortcuts: { enabled: false, keys: { nextTrack: "J", prevTrack: 7, toggle: "<img src=x>" } } });
    const s = await getShortcuts();
    expect(s.enabled).toBe(false);
    expect(s.digitsSeek).toBe(true);
    expect(s.keys.nextTrack).toBe("J");
    expect(s.keys.prevTrack).toBe("ArrowLeft");
    expect(s.keys.toggle).toBe("Space");
  });
  it("persists a patch locally only and notifies once per change", async () => {
    const cb = vi.fn();
    const off = onShortcutsChanged(cb);
    await setShortcuts({ keys: { nextTrack: "J" }, digitsSeek: false });
    expect(await getShortcuts()).toEqual({ ...DEFAULT_SHORTCUTS, digitsSeek: false, keys: { ...DEFAULT_SHORTCUTS.keys, nextTrack: "J" } });
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0]![0].keys.nextTrack).toBe("J");
    expect(await fakeBrowser.storage.sync.get("shortcuts")).toEqual({});
    off();
    await setShortcuts({ enabled: false });
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
