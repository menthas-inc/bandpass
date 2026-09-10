import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { normaliseEntry, olderStories, parseFeedUpdates, type Story } from "./stories";

const fu = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed-updates.json"), "utf8"));

describe("normaliseEntry", () => {
  it("normalises every recorded entry into the story shape with bounded integers", () => {
    const stories = fu.stories.entries.map((e: unknown) => normaliseEntry(e, fu.fan_info, fu.band_info)).filter(Boolean) as Story[];
    expect(stories.length).toBe(20);
    for (const s of stories) {
      expect(["fp", "nr", "np", "fw", "df", "bp", "fs"]).toContain(s.type);
      expect(s.key).toMatch(/^[at]\d+$/);
      expect(Number.isInteger(s.item.id) && s.item.id >= 0).toBe(true);
      expect(Number.isInteger(s.band.id)).toBe(true);
      expect(typeof s.storyDate).toBe("number");
      expect(typeof s.fan.name).toBe("string");
      expect(Array.isArray(s.tags)).toBe(true);
      expect(typeof s.supporters).toBe("number");
    }
  });
  it("merges the fan and band sidecars and blanks a missing fan name", () => {
    const e = fu.stories.entries[0];
    const withFan = normaliseEntry(e, fu.fan_info, fu.band_info)!;
    expect(withFan.fan.name).toBe("Fan Name");
    const without = normaliseEntry(e, {}, {})!;
    expect(without.fan.name).toBe("");
    expect(without.band.name).toBe(e.band_name);
  });
  it("returns null for an entry without an id, and ignores unknown fields", () => {
    expect(normaliseEntry({ story_type: "fp" }, {}, {})).toBeNull();
    const s = normaliseEntry({ ...fu.stories.entries[0], mystery: { deep: true } }, {}, {})!;
    expect(JSON.stringify(s)).not.toContain("mystery");
  });
  it("never keeps a stream url or an http string beyond the item url", () => {
    const s = normaliseEntry(fu.stories.entries[0], fu.fan_info, fu.band_info)!;
    const json = JSON.stringify({ ...s, item: { ...s.item, url: "" } });
    expect(json).not.toMatch(/https?:/);
  });
});

describe("parseFeedUpdates and olderStories", () => {
  afterEach(() => vi.restoreAllMocks());
  it("returns stories, the response cursor and 'end' on an empty page", () => {
    const page = parseFeedUpdates(fu);
    expect(page.ok && page.value.stories.length).toBe(20);
    expect(page.ok && page.value.oldest).toBe(fu.stories.oldest_story_date);
    expect(page.ok && page.value.end).toBe(false);
    const empty = parseFeedUpdates({ ok: true, stories: { entries: [], oldest_story_date: 5, newest_story_date: 6 }, fan_info: {}, band_info: {} });
    expect(empty.ok && empty.value.end).toBe(true);
    expect(parseFeedUpdates({ ok: false })).toEqual({ ok: false, failure: { kind: "shape" } });
  });
  it("posts fan_id and older_than in seconds and builds the url itself", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(fu), { status: 200, headers: { "content-type": "application/json" } }));
    const r = await olderStories(9000001, 1788800428);
    expect(r.ok).toBe(true);
    expect(String(spy.mock.calls[0]![0])).toBe("https://bandcamp.com/fan_dash_feed_updates");
    expect(String((spy.mock.calls[0]![1] as RequestInit).body)).toBe("fan_id=9000001&older_than=1788800428");
  });
});

describe("parseFeedUpdates keeps the thumbs' fans for the page session's directory (2026-09-10)", () => {
  it("projects fan id and slug per thumb, once per fan, and nothing else about them", async () => {
    const { parseFeedUpdates } = await import("./stories");
    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const fu = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed-updates.json"), "utf8"));
    const r = parseFeedUpdates(fu);
    if (!r.ok) throw new Error("page failed");
    expect(r.value.thumbFans).toContainEqual({ fanId: 6957807, slug: "fan" });
    expect(new Set(r.value.thumbFans!.map((f) => f.fanId)).size).toBe(r.value.thumbFans!.length);
    expect(Object.keys(r.value.thumbFans![0]!).sort()).toEqual(["fanId", "slug"]);
  });
});
