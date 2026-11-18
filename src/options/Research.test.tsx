// 012: the research section of the development build's options page: this profile's fetcher switch, and an
// export of everything Bandpass keeps locally, for the research harness (ml/).
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { ResearchSection, buildExport } from "./Research";
import { GraphStore } from "../recommend/graphStore";

describe("options: research (012)", () => {
  beforeEach(() => { fakeBrowser.reset(); Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true }); });
  afterEach(cleanup);
  it("the fetcher switch is off by default and writes this profile's flag", async () => {
    render(<ResearchSection />);
    const sw = await screen.findByRole("switch", { name: "Research fetcher in this profile" });
    expect((sw as HTMLInputElement).checked).toBe(false);
    fireEvent.click(sw);
    await waitFor(async () => expect((await fakeBrowser.storage.local.get("research:fetcher"))["research:fetcher"]).toBe(true));
  });
  it("the export holds every stored key and the graph's stores", async () => {
    await fakeBrowser.storage.local.set({ "collection:9": { owned: ["a1"] }, "metrics:9": { v: 1, actions: [] } });
    const s = await GraphStore.open();
    await s.putFan({ fanId: 5, fetchedAt: 1, items: [{ key: "a1", month: 202609 }], shared: 1, source: "buyers" });
    await s.putListen({ key: "a1", at: 2, seconds: 30, outcome: "ended" }, { cap: 10, maxAgeMs: 1e12 });
    await s.putFollows({ fanId: 5, ids: [6], fetchedAt: 1 });
    s.close();
    const x = await buildExport(123);
    expect(x.exportedAt).toBe(123);
    expect(x.storage["collection:9"]).toEqual({ owned: ["a1"] });
    expect(x.graph.fans.map((f) => f.fanId)).toEqual([5]);
    expect(x.graph.listen.map((l) => l.key)).toEqual(["a1"]);
    expect(x.graph.follows).toEqual([{ fanId: 5, ids: [6], fetchedAt: 1 }]);
    expect(Object.keys(x.graph).sort()).toEqual(["fans", "fetches", "follows", "items", "listen"]);
  });
  it("006: the export never holds the sync's token or cursor", async () => {
    await fakeBrowser.storage.local.set({ "sync:token": "bp_secret", "sync:state": { fanId: 9, heardSeq: 1, pushedAt: 1, syncedAt: 1 }, "heard:9": { writtenAt: 1, keys: { a1: 5 } } });
    const x = await buildExport(123);
    expect(Object.keys(x.storage).filter((k) => k.startsWith("sync:"))).toEqual([]);
    expect(JSON.stringify(x)).not.toContain("bp_secret");
    expect(x.storage["heard:9"]).toEqual({ writtenAt: 1, keys: { a1: 5 } });
  });
  it("Export saves the file through a download link", async () => {
    const url = vi.fn(() => "blob:x"); Object.defineProperty(URL, "createObjectURL", { value: url, configurable: true }); Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(<ResearchSection />);
    fireEvent.click(await screen.findByRole("button", { name: "Export local data" }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(url).toHaveBeenCalled();
  });
});
