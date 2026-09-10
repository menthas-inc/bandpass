import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Window } from "happy-dom";
import { readPageData } from "./pagedata";

const blob = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/pagedata.json"), "utf8");
function docWithBlob(value: string | null) {
  const win = new Window({ url: "https://bandcamp.com/fan/feed" });
  win.document.body.innerHTML = value === null ? "<div id='pagedata'></div>" : "<div id='pagedata'></div>";
  if (value !== null) win.document.querySelector("#pagedata")!.setAttribute("data-blob", value);
  return win.document as unknown as Document;
}

describe("readLoggedInFanId (009)", () => {
  it("reads identities.fan.id, falls back to the feed's fan_info, and is null when logged out or unreadable", async () => {
    const { readLoggedInFanId } = await import("./pagedata");
    const set = (blob: unknown) => { document.body.innerHTML = `<div id="pagedata"></div>`; document.getElementById("pagedata")!.setAttribute("data-blob", typeof blob === "string" ? blob : JSON.stringify(blob)); };
    set({ identities: { fan: { id: 42, username: "x" } }, fan_info: { fan_id: 7 } });
    expect(readLoggedInFanId(document)).toBe(42);
    set({ fan_info: { fan_id: 7 } });
    expect(readLoggedInFanId(document)).toBe(7);
    set({ identities: { fan: null } });
    expect(readLoggedInFanId(document)).toBeNull();
    set("{nope");
    expect(readLoggedInFanId(document)).toBeNull();
    document.body.innerHTML = "";
    expect(readLoggedInFanId(document)).toBeNull();
  });
});

describe("readPageData", () => {
  it("projects only what Bandpass needs, from the isolated world", () => {
    const pd = readPageData(docWithBlob(blob))!;
    expect(pd).not.toBeNull();
    expect(pd.fanId).toEqual(expect.any(Number));
    expect(pd.oldestStoryDate).toEqual(expect.any(Number));
    expect(pd.newestStoryDate).toEqual(expect.any(Number));
    expect(Object.keys(pd.followingBands).length).toBeGreaterThan(0);
    expect(pd.tracks.length).toBe(110);
    expect(pd.tracks[0]).toEqual({ trackId: expect.any(Number), title: expect.any(String), duration: expect.any(Number), albumId: expect.any(Number), bandId: expect.any(Number), artId: expect.any(Number), trackNum: expect.any(Number) });
    expect(Object.keys(pd.supporters).length).toBeGreaterThan(0);
    // The initial thumbs' fan ids and slugs, for the page session's directory (2026-09-10); memory only.
    expect(pd.thumbFans).toContainEqual({ fanId: 1305919, slug: "fan" });
    const json = JSON.stringify(pd);
    for (const bad of ["streaming_url", "username", "email", "http", "menubar", "fan_url", "trackpipe"]) expect(json).not.toContain(bad);
  });
  it("returns null for a missing, empty or malformed blob, without throwing", () => {
    expect(readPageData(docWithBlob(null))).toBeNull();
    expect(readPageData(docWithBlob("{not json"))).toBeNull();
    expect(readPageData(docWithBlob("{}"))).toBeNull();
    expect(readPageData(docWithBlob(JSON.stringify({ fan_info: { fan_id: "x" }, feed: {} })))).toBeNull();
  });
  it("projects item_lookup into owned and wishlisted keys", () => {
    const b = JSON.parse(blob);
    b.item_lookup = { "123": { item_type: "a", purchased: true }, "456": { item_type: "t", purchased: false }, "x": { item_type: "a" } };
    const pd = readPageData(docWithBlob(JSON.stringify(b)))!;
    expect(pd.owned).toEqual(["a123"]);
    expect(pd.wishlisted).toEqual(["t456"]);
  });
  it("tolerates a track list with junk entries by dropping them", () => {
    const b = JSON.parse(blob);
    b.track_list = [b.track_list[0], { title: 5 }, null];
    const pd = readPageData(docWithBlob(JSON.stringify(b)))!;
    expect(pd.tracks.length).toBe(1);
  });
});
