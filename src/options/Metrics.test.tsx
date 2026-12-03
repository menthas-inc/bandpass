// 012: the per-algorithm metrics table on the options page of the development build.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/preact";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { MetricsSection, originLabel, readReport } from "./Metrics";
import { GraphStore } from "../recommend/graphStore";
import { putRelease } from "../feed/releaseCache";

const D = 86_400_000;
describe("options: per-algorithm metrics (012)", () => {
  beforeEach(() => { fakeBrowser.reset(); Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true }); });
  afterEach(cleanup);
  it("names each origin plainly", () => {
    expect(originLabel("albums@012.1")).toBe("Albums 012.1");
    expect(originLabel("labels@012.1")).toBe("Labels 012.1");
    expect(originLabel("fans@010")).toBe("Fans 010");
    expect(originLabel("feed")).toBe("Bandcamp feed");
    expect(originLabel("other")).toBe("Elsewhere");
    expect(originLabel("newtome@014")).toBe("New to me 014");
    expect(originLabel("local@1")).toBe("For you 1");   // 023: the server's list, under the name the rail and the phone give it
    // 026 AC-15: a play from a list in taste order reads as that list, by your taste.
    expect(originLabel("band")).toBe("Band"); expect(originLabel("band@026")).toBe("Band, by your taste");
    expect(originLabel("collection@026")).toBe("Collection, by your taste"); expect(originLabel("fan@026")).toBe("Fan, by your taste");
    expect(originLabel("wishlist@026")).toBe("Wishlist, by your taste"); expect(originLabel("discover@026")).toBe("Discover, by your taste");
    expect(originLabel("feed@026")).toBe("Bandcamp feed, by your taste");
    // 027 AC-21: a Like this list by its engine and its order; a row from before 027 keeps the server's version.
    expect(["1", "2", "3", "4", "5", "6"].map((n) => originLabel(`like@027.${n}`))).toEqual([
      "Like this · Fans also bought · List order", "Like this · Fans also bought · Blended", "Like this · Fans also bought · Your taste",
      "Like this · Nearby albums · List order", "Like this · Nearby albums · Blended", "Like this · Nearby albums · Your taste"]);
    expect(originLabel("like@020.1")).toBe("Like 020.1"); expect(originLabel("like@027.7")).toBe("Like 027.7");
  });
  it("reads the listen log, the action log and the person's purchases, folding a track into its album from the release cache (027: the graph's items are gone)", async () => {
    const now = 40 * D;
    const s = await GraphStore.open();
    await putRelease({ key: "t11", type: "t", id: 11, albumId: 1, bandId: 1, title: "x", artist: "y", trackCount: 1, tracks: [{ id: 11, title: "x", duration: 100, num: 1 }], artId: 1, label: "", releaseDate: 0 }, now);
    await s.putListen({ key: "a1", at: 20 * D, seconds: 200, outcome: "ended", origin: "albums@012.1" }, { cap: 100, maxAgeMs: 1e12 });
    s.close();
    await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: now, owned: ["t11"], wishlisted: [], following: [], purchasedAt: { t11: 22 * D } }, "metrics:9": { v: 1, actions: [["a1", "cart", 21 * D]] }, "metrics:imp:9": [["a1", 0, 20 * D, "albums@012.1", 1], ["a2", 1, 20 * D, "albums@012.1", 1]] });
    const rows = await readReport(now);
    expect(rows).toEqual([{ origin: "albums@012.1", albums: 1, listenSeconds: 200, fullListens: 1, earlySkips: 0, wishlisted: 0, carted: 1, bought: 1, shown: 2 }]);
  });
  it("draws a row per origin with its rates, and says so when nothing was played from a list", async () => {
    const row = { origin: "albums@012.1", albums: 12, listenSeconds: 155, fullListens: 0.25, earlySkips: 0.5, wishlisted: 1 / 12, carted: 0, bought: 0, shown: 240 };
    render(<MetricsSection load={async () => [row]} />);
    await waitFor(() => expect(screen.getByText("Albums 012.1")).toBeTruthy());
    for (const t of ["12", "2m 35s", "25 %", "50 %", "8 %", "240", "Shown"]) expect(screen.getAllByText(t).length).toBeGreaterThan(0);
    cleanup();
    render(<MetricsSection load={async () => []} />);
    await waitFor(() => expect(screen.getByText(/Nothing played from a list in the last 30 days yet/)).toBeTruthy());
  });
});
