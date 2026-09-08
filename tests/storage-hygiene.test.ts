import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { readFileSync } from "node:fs";
import path from "node:path";
import { projectRelease } from "../src/host/release";
import { putRelease } from "../src/feed/releaseCache";
import { setBackground, setEnabled } from "../src/storage/settings";
import { writeState } from "../src/scheduler/store";
import { emptyState, enqueue } from "../src/scheduler/queue";
import { appendWalk, toWalked } from "../src/feed/walkStore";
import { rememberFans } from "../src/feed/fansStore";
import { setSelection, DEFAULT_SELECTION } from "../src/feed/selectionStore";
import { markSeen } from "../src/feed/seenStore";
import { parseFeedUpdates } from "../src/host/stories";

const td = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/tralbum-details.json"), "utf8"));
const initial = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/supporters-initial.json"), "utf8"));
const fu = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed-updates.json"), "utf8"));

vi.mock("../src/host/http", () => ({
  bandcampFetch: vi.fn(async (p: string) => {
    if (p.endsWith("/initial")) return { ok: true, value: { ...initial, more_thumbs_available: false, thumbs: initial.thumbs.map((t: object) => ({ ...t, name: "DISTINCTIVE NAME", username: "distinctive_user", token: "SECRET-TOKEN-VALUE", why: "A distinctive buyer comment", image_id: 424242 })) } };
    return { ok: false, failure: { kind: "http", status: 500 } };
  }),
}));

describe("storage hygiene after a session (002 AC-8, AC-15; 003 AC-18)", () => {
  beforeEach(() => fakeBrowser.reset());
  it("holds no stream url, no http scheme, no username, no token, no comment and no free text from Bandcamp beyond the projections", async () => {
    const raw = { ...td, tracks: td.tracks.map((t: object) => ({ ...t, streaming_url: { "mp3-128": "https://t4.bcbits.com/stream/abc?token=1" } })) };
    const r = projectRelease(raw);
    if (!r.ok) throw new Error("projection failed");
    await putRelease(r.value);
    await setEnabled(true);
    await setBackground(true);
    await writeState(enqueue(enqueue(emptyState(), { kind: "release", tralbumType: "a", tralbumId: 1, bandId: 2, priority: 1 }), { kind: "collectors", tralbumType: "t", tralbumId: 3, priority: 2 }));
    await fakeBrowser.storage.local.set({ "collection:1": { writtenAt: 1, owned: ["a1"], wishlisted: [], following: [2] } });
    // 003: a walked page with distinctive names and titles, a supporters task, a selection, a seen mark.
    const page = parseFeedUpdates({ ...fu, fan_info: Object.fromEntries(Object.entries(fu.fan_info).map(([k, v]) => [k, { ...(v as object), name: "DISTINCTIVE FAN", username: "distinctive_fan" }])), stories: { ...fu.stories, entries: fu.stories.entries.map((e: object) => ({ ...e, item_title: "DISTINCTIVE TITLE", item_url: "https://x.bandcamp.com/track/distinctive", band_name: "DISTINCTIVE BAND" })) } });
    if (!page.ok) throw new Error("feed page failed");
    await appendWalk(1, page.value.stories.map(toWalked), { oldest: page.value.oldest, end: false }, Math.floor(Date.now() / 1000));
    await rememberFans(1, { 5: "Kept Display Name" });
    const { runTask } = await import("../src/feed/tasks");
    expect((await runTask({ kind: "collectors", tralbumType: "a", tralbumId: 429290614, priority: 2 })).ok).toBe(true);
    await setSelection(1, { ...DEFAULT_SELECTION, order: "following", fansOff: [5] });
    await markSeen(1, "t1", 100);
    const all = await fakeBrowser.storage.local.get(null);
    const json = JSON.stringify(all);
    for (const bad of [/streaming_url/, /stream_redirect/, /https?:/, /username/, /"about"/, /"credits"/, /"bio"/, /email/, /DISTINCTIVE/, /distinctive/, /SECRET-TOKEN/, /buyer comment/, /424242/, /"token"/, /"why"/, /image_id/]) expect(json, String(bad)).not.toMatch(bad);
    expect(json).toContain("Kept Display Name");
    expect(Object.keys(all).sort()).toEqual(["collection:1", "collectors:a429290614", "fans:1", "release:a" + r.value.id, "scheduler", "seen:1", "selection:1", "settings", "walk:1"].sort());
  });
});
