import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { readFileSync } from "node:fs";
import path from "node:path";
import { projectRelease } from "../src/host/release";
import { putRelease } from "../src/feed/releaseCache";
import { setBackground, setEnabled } from "../src/storage/settings";
import { writeState } from "../src/scheduler/store";
import { emptyState, enqueue } from "../src/scheduler/queue";
import { walk } from "../src/feed/walk";
import { setSelection, DEFAULT_SELECTION } from "../src/feed/selectionStore";
import { markSeen } from "../src/feed/seenStore";
import { parseFeedUpdates } from "../src/host/stories";
import { PLAYER_KEY, PlayerWorker } from "../src/worker/player";
import { PlayerRecord } from "../src/messages";
import { CartFlow } from "../src/player/cartFlow";

const td = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/tralbum-details.json"), "utf8"));
const initial = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/supporters-initial.json"), "utf8"));
const fu = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed-updates.json"), "utf8"));

vi.mock("../src/host/http", () => ({
  bandcampFetch: vi.fn(async (p: string) => {
    if (p === "/cart/cb") return { ok: true, value: { req: "add", id: 7, sync_num: 3, unit_price: 9.5, item_title: "DISTINCTIVE TITLE" } };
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
    // The real walk, one page then the end, over the DISTINCTIVE page.
    // Anchored to the fixture's own newest story, not the clock: by the real clock the captured page falls out of any range (2026-10-07).
    const nowS = page.value.newest || Math.floor(Date.now() / 1000);
    let calls = 0;
    let clock = (nowS + 60) * 1000; // the fixture's own day, advancing ten seconds a look so the pacing never waits on the real clock
    const walked = await walk({ fanId: 1, holder: "t", untilSeconds: nowS - 86_400 * 30, daysAsked: 30, newestOnPage: nowS, now: () => (clock += 10_000), fetchPage: async () => (calls++ === 0 ? page : { ok: true, value: { stories: [], oldest: 0, newest: 0, end: true } }), isVisible: () => true });
    expect(walked.stopped).toBe("end");
    expect(walked.walk.stories.length).toBeGreaterThan(0);
    // 010: a label's discography through the band adapter and store; its names and titles may live under `band:` alone.
    const { projectBandDetails } = await import("../src/host/band");
    const { putBand } = await import("../src/recommend/bandStore");
    const labelRaw = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/band-details-label.json"), "utf8"));
    await putBand(projectBandDetails(labelRaw, 1096119241, Date.now())!, Date.now());
    const { runTask } = await import("../src/feed/tasks");
    expect((await runTask({ kind: "collectors", tralbumType: "a", tralbumId: 429290614, priority: 2 })).ok).toBe(true);
    await setSelection(1, { ...DEFAULT_SELECTION, order: "following", fansOff: [5] });
    await markSeen(1, "t1", 100);
    // 004: a play with a signed stream url and a queued item goes through the worker; the record it saves has neither url nor crumb.
    const worker = new PlayerWorker({ ownId: "ext", ensureOffscreen: async () => undefined, closeOffscreen: async () => undefined });
    await worker.start();
    const feed = { name: "bandpass/feed", sender: { id: "ext", url: "https://bandcamp.com/fan/feed" }, postMessage: () => undefined, onMessage: { addListener: (cb: (m: unknown) => void) => { feedCb = cb; } }, onDisconnect: { addListener: () => undefined } };
    let feedCb: ((m: unknown) => void) | null = null;
    worker.accept(feed);
    const current = { storyKey: "t1", trackId: 1, albumId: 2, bandId: 3, title: "DISTINCTIVE SONG", artist: "A", album: "B", artId: 4, duration: 100, num: 1, tracks: [] };
    feedCb!({ type: "play", fanId: 1, run: [{ key: "t1", type: "t", id: 1, bandId: 3, featuredTrackId: 1, title: "DISTINCTIVE SONG", artist: "A", artId: 4 }], cursor: 0, current, streams: [{ trackId: 1, url: "https://t4.bcbits.com/stream/SECRET-STREAM/mp3-128/1?p=0&ts=1&t=SIGNATURE" }] });
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
    feedCb!({ type: "command", command: { command: "queue", item: { trackId: 9, albumId: 2, bandId: 3, title: "Q", artist: "A", artId: 4, duration: 10, num: 1 } } });
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
    // The cart memory (005): one add through the shared flow leaves keys and times only, under the session id.
    const cart = new CartFlow({ fanId: 1 });
    await cart.load();
    expect((await cart.add({ key: "a5", itemType: "a", itemId: 5, bandId: 3, unitPrice: 9.5, currency: "USD" })).ok).toBe(true);
    const all = await fakeBrowser.storage.local.get(null);
    // The one url storage holds: a release's own page, origin and path, https (2026-09-10 night); everything else below is checked without it.
    for (const [k, v] of Object.entries(all)) if (k.startsWith("release:")) { const page = (v as { release?: { pageUrl?: string } }).release?.pageUrl; if (page !== undefined) { expect(page, k).toMatch(/^https:\/\/[a-z0-9.-]+\/[^?#]*$/i); delete (v as { release: { pageUrl?: string } }).release.pageUrl; } }
    const json = JSON.stringify(all);
    for (const bad of [/unit_price/, /9\.5/, /item_title/, /USD/, /band_id/, /DISTINCTIVE/]) expect(JSON.stringify(all["cart:1"]), String(bad)).not.toMatch(bad);
    expect(all["cart:1"]).toMatchObject({ version: 1, items: { a5: expect.any(Number) }, pending: {}, syncNum: 3 });
    for (const bad of [/streaming_url/, /stream_redirect/, /https?:/, /username/, /"about"/, /"credits"/, /"bio"/, /email/, /SECRET-TOKEN/, /SECRET-STREAM/, /SIGNATURE/, /bcbits/, /crumb/, /buyer comment/, /424242/, /"token"/, /"why"/, /image_id/]) expect(json, String(bad)).not.toMatch(bad);
    // The walk keeps no name or title from Bandcamp; the player record keeps the titles the drawers show, and nothing else.
    const { [PLAYER_KEY]: player, "band:1096119241": bandRecord, ...rest } = all as Record<string, unknown>;
    expect(JSON.stringify(bandRecord)).toContain("Dance Fountain");
    for (const bad of [/Hyperdub/, /Dance Fountain/, /REDACTED/, /bandcamp_url/, /"bio"/]) expect(JSON.stringify(rest), String(bad)).not.toMatch(bad);
    for (const bad of [/REDACTED/, /bandcamp_url/, /"bio"/, /https?:/]) expect(JSON.stringify(bandRecord), String(bad)).not.toMatch(bad);
    for (const bad of [/DISTINCTIVE/, /distinctive/]) expect(JSON.stringify(rest), String(bad)).not.toMatch(bad);
    const rec = PlayerRecord.safeParse(player);
    expect(rec.success).toBe(true);
    expect(rec.success && rec.data.queue.length).toBe(1);
    expect(Object.keys(all).sort()).toEqual(["cart:1", "collection:1", "collectors:a429290614", "metrics:1", "player", "release:a" + r.value.id, "band:1096119241", "scheduler", "seen:1", "selection:1", "session", "settings", "walk:1"].sort());
    // 012: the metrics' action log holds a key, a kind and a time per add, nothing else.
    expect(all["metrics:1"]).toMatchObject({ v: 1, actions: [[expect.stringMatching(/^[at]\d+$/), "cart", expect.any(Number)]] });
  });
});
