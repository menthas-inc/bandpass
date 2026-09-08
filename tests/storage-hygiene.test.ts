import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { readFileSync } from "node:fs";
import path from "node:path";
import { projectRelease } from "../src/host/release";
import { putRelease } from "../src/feed/releaseCache";
import { setBackground, setEnabled } from "../src/storage/settings";
import { writeState } from "../src/scheduler/store";
import { emptyState, enqueue } from "../src/scheduler/queue";

const td = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/tralbum-details.json"), "utf8"));

describe("storage hygiene after a session (AC-8, AC-15)", () => {
  beforeEach(() => fakeBrowser.reset());
  it("holds no stream url, no http scheme, no username and no free text from Bandcamp beyond the projection", async () => {
    const raw = { ...td, tracks: td.tracks.map((t: object) => ({ ...t, streaming_url: { "mp3-128": "https://t4.bcbits.com/stream/abc?token=1" } })) };
    const r = projectRelease(raw);
    if (!r.ok) throw new Error("projection failed");
    await putRelease(r.value);
    await setEnabled(true);
    await setBackground(true);
    await writeState(enqueue(emptyState(), { kind: "release", tralbumType: "a", tralbumId: 1, bandId: 2, priority: 1 }));
    await fakeBrowser.storage.local.set({ "collection:1": { writtenAt: 1, owned: ["a1"], wishlisted: [], following: [2] } });
    const json = JSON.stringify(await fakeBrowser.storage.local.get(null));
    for (const bad of [/streaming_url/, /stream_redirect/, /https?:/, /username/, /"about"/, /"credits"/, /"bio"/, /email/]) expect(json).not.toMatch(bad);
  });
});
