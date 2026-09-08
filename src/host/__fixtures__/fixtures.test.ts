import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = path.resolve(process.cwd(), "src/host/__fixtures__");
const read = (f: string) => readFileSync(path.join(dir, f), "utf8");
const SECRETS = [/streaming_url/, /stream_redirect/, /"email"/, /paypal/, /examplefan/];
const NAMES = [/"username":\s*"(?!fan")/, /"name":\s*"(?!Fan Name")/];

describe("recorded fixtures are redacted (AC-3, AC-14, AC-15)", () => {
  it.each(["pagedata.json", "feed-updates.json", "collection-summary.json", "tralbum-details.json", "feed.html"])("%s carries no stream url, email or the fan's username", (f) => {
    const text = read(f);
    for (const re of SECRETS) expect(text, String(re)).not.toMatch(re);
  });
  it.each(["pagedata.json", "feed-updates.json", "collection-summary.json", "tralbum-details.json"])("%s carries no third-party names", (f) => {
    const text = read(f);
    for (const re of NAMES) expect(text, String(re)).not.toMatch(re);
  });
  it("pagedata has the keys the adapter reads", () => {
    const pd = JSON.parse(read("pagedata.json"));
    expect(pd.fan_info.fan_id).toEqual(expect.any(Number));
    expect(pd.feed.following_bands).toBeTruthy();
    expect(pd.feed.oldest_story_date).toEqual(expect.any(Number));
    expect(Array.isArray(pd.track_list)).toBe(true);
    expect(pd.track_list[0].streaming_url).toBeUndefined();
  });
  it("feed-updates has entries with sidecars", () => {
    const fu = JSON.parse(read("feed-updates.json"));
    expect(fu.ok).toBe(true);
    expect(fu.stories.entries.length).toBe(20);
    expect(fu.stories.oldest_story_date).toEqual(expect.any(Number));
    expect(Object.keys(fu.fan_info).length).toBeGreaterThan(0);
  });
  it("collection-summary keys its lookup by type and id", () => {
    const cs = JSON.parse(read("collection-summary.json")).collection_summary;
    const key = Object.keys(cs.tralbum_lookup)[0]!;
    expect(key).toMatch(/^[at]\d+$/);
    expect(cs.follows.following).toBeTruthy();
  });
  it("tralbum-details is an album with its tracks", () => {
    const td = JSON.parse(read("tralbum-details.json"));
    expect(td.type).toBe("a");
    expect(td.tracks.length).toBeGreaterThan(1);
    expect(td.tracks[0].streaming_url).toBeUndefined();
  });
});
