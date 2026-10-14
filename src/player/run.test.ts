import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findStoryList, stories } from "../host/feed";
import type { ReleaseStreams } from "../host/streams";
import { buildRun, playsCard, toCurrent, toQueueItem } from "./run";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
const release = (over: Partial<ReleaseStreams> = {}): ReleaseStreams => ({
  type: "a", id: 900, albumId: 900, bandId: 5, title: "Album", artist: "Band", artId: 3, label: "", releaseDate: 0, featuredTrackId: 11, streamingLimit: 0, releaseUrl: null,
  tracks: [
    { id: 10, num: 1, title: "One", duration: 100, streamable: true, url: "https://t4.bcbits.com/s/10" },
    { id: 11, num: 2, title: "Two", duration: 120, streamable: true, url: "https://t4.bcbits.com/s/11" },
    { id: 12, num: 3, title: "Three", duration: 90, streamable: false, url: null },
  ], ...over,
});

describe("run (004 AC-4)", () => {
  it("builds from visible cards in order with the cursor at the pressed card, skipping hidden and unplayable ones", () => {
    document.body.innerHTML = fixture;
    const list = findStoryList(document)!;
    const cards = stories(list);
    cards[1]!.li.setAttribute("data-bandpass-hidden", "");
    cards[3]!.li.querySelector<HTMLElement>(".story-innards")!.removeAttribute("data-trackid");
    const fresh = stories(list);
    const run = buildRun(fresh, fresh[2]!)!;
    expect(run.items.map((i) => i.key)).not.toContain(fresh[1]!.key);
    expect(run.items.map((i) => i.key)).not.toContain(fresh[3]!.key);
    expect(run.items[run.cursor]!.key).toBe(fresh[2]!.key);
    expect(run.items.length).toBe(8);
    expect(run.items[0]!.featuredTrackId).toBeGreaterThan(0);
    document.body.innerHTML = "";
  });
  it("a release with more tracks than the message carries keeps the first hundred and only their streams, so the play message still passes its schema (2026-10-10: a 150-track sample pack played nothing)", async () => {
    const { FeedToWorker } = await import("../messages");
    const many = release({ tracks: Array.from({ length: 150 }, (_, i) => ({ id: 1000 + i, num: i + 1, title: `S${i}`, duration: 5, streamable: true, url: `https://t4.bcbits.com/s/${1000 + i}` })) });
    const built = toCurrent("a900", many, 1000, { title: "t", artist: "a", artId: 0 })!;
    expect(built.current.tracks.length).toBe(100);
    expect(built.streams.length).toBe(100);
    expect(built.streams.every((st) => built.current.tracks.some((t) => t.trackId === st.trackId))).toBe(true);
    const msg = { type: "play", fanId: 1, run: [{ key: "a900", type: "a", id: 900, bandId: 5, featuredTrackId: 1000, title: "t", artist: "a", artId: 0 }], cursor: 0, current: built.current, streams: built.streams };
    expect(FeedToWorker.safeParse(msg).success).toBe(true);
    // The asked track past the hundred: the first kept streamable one plays rather than nothing.
    expect(toCurrent("a900", many, 1140, { title: "t", artist: "a", artId: 0 })!.current.trackId).toBe(1000);
  });
  it("toCurrent starts at the asked track, keeps the release's streams, and refuses when the start is not streamable", () => {
    const built = toCurrent("a900", release(), 11, { title: "t", artist: "a", artId: 0 })!;
    expect(built.current.trackId).toBe(11);
    expect(built.current.artist).toBe("a"); // the card's artist wins over the release call's label account
    expect(toCurrent("a900", release(), 11, { title: "t", artist: "", artId: 0 })!.current.artist).toBe("Band");
    expect(built.current.album).toBe("Album");
    expect(built.current.tracks.length).toBe(3);
    expect(built.streams.map((s) => s.trackId)).toEqual([10, 11]);
    expect(built.current.tracks.map((t) => t.streamable)).toEqual([undefined, undefined, false]); // the one without a stream is marked for the drawer (the person, 2026-10-07)
    expect(JSON.stringify(built.current)).not.toContain("bcbits");
    expect(toCurrent("a900", release(), 12, { title: "t", artist: "a", artId: 0 })!.current.trackId).toBe(10); // falls to the first streamable
    expect(toCurrent("a900", release({ tracks: [{ id: 12, num: 1, title: "x", duration: 1, streamable: false, url: null }] }), 12, { title: "t", artist: "a", artId: 0 })).toBeNull();
  });
  it("toQueueItem picks the card's featured track from the release", () => {
    document.body.innerHTML = fixture;
    const card = stories(findStoryList(document)!)[0]!;
    card.featuredTrackId = 11;
    const q = toQueueItem(card, release())!;
    expect(q).toMatchObject({ trackId: 11, albumId: 900, title: "Two", num: 2 });
    expect(toQueueItem(card, null)).toBeNull();
    document.body.innerHTML = "";
  });
  it("windows the run around the pressed card when the list is longer than the cap, so play past the cap works (005 AC-6)", () => {
    document.body.innerHTML = fixture;
    const list = findStoryList(document)!;
    const cards = stories(list);
    const run = buildRun(cards, cards[7]!, 4, { window: true })!;
    expect(run.items.length).toBe(4);
    expect(run.items[run.cursor]!.key).toBe(cards[7]!.key);
    expect(run.items.map((i) => i.key)).toEqual(cards.slice(5, 9).map((c) => c.key)); // centred on the pressed card
    const early = buildRun(cards, cards[0]!, 4, { window: true })!;
    expect(early.items.map((i) => i.key)).toEqual(cards.slice(0, 4).map((c) => c.key));
    expect(early.cursor).toBe(0);
    // Without the window the old rule holds: a pressed card past the cap is no run.
    expect(buildRun(cards, cards[7]!, 4)).toBeNull();
  });
  it("with anyTrack a card without a track id stays in the run with 0 as its start, so the player takes its first streamable track when it gets there (the recommendations, 2026-09-10 night)", () => {
    document.body.innerHTML = fixture;
    const list = findStoryList(document)!;
    const cards = stories(list);
    cards[3]!.li.querySelector<HTMLElement>(".story-innards")!.removeAttribute("data-trackid");
    const fresh = stories(list);
    expect(fresh[3]!.featuredTrackId).toBe(0);
    const run = buildRun(fresh, fresh[2]!, 800, { anyTrack: true })!;
    expect(run.items.map((i) => i.key)).toContain(fresh[3]!.key);
    expect(run.items.find((i) => i.key === fresh[3]!.key)!.featuredTrackId).toBe(0);
    expect(buildRun(fresh, fresh[3]!, 800, { anyTrack: true })!.items[run.cursor + 1]!.key).toBe(fresh[3]!.key);
    expect(buildRun(fresh, fresh[3]!)).toBeNull();
  });
});

describe("playsCard (bug 2026-10-14)", () => {
  const cur = { storyKey: "t11", trackId: 12, albumId: 900 };
  it("lights the card the play came from, the playing track's own card and its album's card, whichever track of the album plays", () => {
    expect(playsCard(cur, "t11")).toBe(true);
    expect(playsCard(cur, "t12")).toBe(true);
    expect(playsCard(cur, "a900")).toBe(true);
    expect(playsCard(cur, "t10")).toBe(false);
    expect(playsCard(cur, "a901")).toBe(false);
  });
  it("a track on no album lights no album card, and nothing plays nothing", () => {
    expect(playsCard({ storyKey: "t5", trackId: 5, albumId: 0 }, "a0")).toBe(false);
    expect(playsCard(null, "t5")).toBe(false);
    expect(playsCard(undefined, "t5")).toBe(false);
  });
});
