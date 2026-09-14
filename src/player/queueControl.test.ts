import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUEUE_HOST_SELECTOR, queuedKeysOf, startQueueControls } from "./queueControl";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");

describe("queue controls (004 AC-5)", () => {
  beforeEach(() => { document.body.innerHTML = fixture; });
  afterEach(() => { document.body.innerHTML = ""; });
  it("an album card reads Queued when any of its tracks is in the queue: the keys cover the track and its album (usability run 2, 2026-09-14: Queue never read Queued on an album story)", () => {
    const keys = queuedKeysOf([{ trackId: 5, albumId: 9 }, { trackId: 6, albumId: 0 }]);
    expect(keys.has("t5")).toBe(true); expect(keys.has("a9")).toBe(true); expect(keys.has("t6")).toBe(true); expect(keys.has("a0")).toBe(false);
  });
  it("adds one Queue button per playable card inside Bandcamp's actions list, reads Queued once queued, and removes all on stop", async () => {
    const queued = new Set<string>();
    let change: (() => void) | null = null;
    const onQueue = vi.fn(async (card: { key: string }) => { queued.add(card.key); change?.(); return true; });
    const stop = startQueueControls(document, { onQueue, queuedKeys: () => queued, onQueueChange: (cb) => { change = cb; return () => undefined; } });
    const hosts = document.querySelectorAll<HTMLElement>(QUEUE_HOST_SELECTOR);
    expect(hosts.length).toBe(10);
    expect(hosts[0]!.parentElement!.tagName).toBe("UL");
    expect(hosts[0]!.closest(".collect-item")).not.toBeNull();
    // The shadow root lives on a span inside the li: Chrome refuses attachShadow on an li.
    expect(hosts[0]!.shadowRoot).toBeNull();
    const btn = hosts[0]!.querySelector("span")!.shadowRoot!.querySelector("button")!;
    expect(btn.getAttribute("aria-label")).toBe("Queue in Bandpass");
    btn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(onQueue).toHaveBeenCalledTimes(1);
    expect(hosts[0]!.querySelector("span")!.shadowRoot!.querySelector("button")!.getAttribute("aria-label")).toBe("Queued in Bandpass");
    stop();
    expect(document.querySelectorAll(QUEUE_HOST_SELECTOR).length).toBe(0);
  });
});
