import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { DEFAULT_COLL_SELECTION } from "./rank";
import { getCollSelection, onCollSelectionChanged, setCollSelection } from "./selection";

describe("the collection tab's selection (013 H7)", () => {
  beforeEach(() => fakeBrowser.reset());
  it("round-trips under selection:collection:<viewer>, the default when absent or malformed", async () => {
    expect(await getCollSelection(1)).toEqual(DEFAULT_COLL_SELECTION);
    const s = { order: "random" as const, reversed: false, seed: 42, filters: { ...DEFAULT_COLL_SELECTION.filters, notOwned: true } };
    await setCollSelection(1, s);
    expect(Object.keys(await fakeBrowser.storage.local.get(null))).toEqual(["selection:collection:1"]);
    expect(await getCollSelection(1)).toEqual(s);
    expect(await getCollSelection(2)).toEqual(DEFAULT_COLL_SELECTION);
    await fakeBrowser.storage.local.set({ "selection:collection:1": { order: "loudest", reversed: 1 } });
    expect(await getCollSelection(1)).toEqual(DEFAULT_COLL_SELECTION);
  });
  it("026 AC-14: Your taste round-trips; a stored choice of the removed Your scenes reads as purchase order, newest first, with its filters kept", async () => {
    const taste = { order: "taste" as const, reversed: true, filters: { ...DEFAULT_COLL_SELECTION.filters, unheard: true } };
    await setCollSelection(1, taste);
    expect(await getCollSelection(1)).toEqual(taste);
    await fakeBrowser.storage.local.set({ "selection:collection:1": { order: "scenes", reversed: true, filters: { ...DEFAULT_COLL_SELECTION.filters, notOwned: true, albumsOnly: true } } });
    expect(await getCollSelection(1)).toEqual({ order: "purchase", reversed: false, filters: { ...DEFAULT_COLL_SELECTION.filters, notOwned: true, albumsOnly: true } });
    const seen: unknown[] = []; const stop = onCollSelectionChanged(1, (s) => seen.push(s.order));
    await fakeBrowser.storage.local.set({ "selection:collection:1": { order: "scenes", reversed: false, filters: DEFAULT_COLL_SELECTION.filters } });
    await new Promise((r) => setTimeout(r, 0)); stop();
    expect(seen).toEqual(["purchase"]);
  });
  it("tells a listener when the viewer's selection changes in another tab", async () => {
    const seen: string[] = [];
    const stop = onCollSelectionChanged(1, (s) => seen.push(s.order));
    await setCollSelection(1, { ...DEFAULT_COLL_SELECTION, order: "following" });
    await new Promise((r) => setTimeout(r, 0));
    stop();
    expect(seen).toEqual(["following"]);
  });
});
