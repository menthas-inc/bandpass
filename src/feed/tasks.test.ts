import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";

vi.mock("../host/supporters", () => ({ fetchCollectors: vi.fn(async () => ({ ok: true, value: { fanIds: [1, 2], total: 2, complete: true, fans: [{ id: 1, slug: "one" }, { id: 2, slug: "two" }] } })) }));
vi.mock("../host/release", () => ({ fetchRelease: vi.fn(async () => ({ ok: false, failure: { kind: "http", status: 500 } })) }));

describe("runTask (003 C4)", () => {
  beforeEach(() => fakeBrowser.reset());
  it("runs a collectors task into the collectors store and nothing else", async () => {
    const { runTask } = await import("./tasks");
    const r = await runTask({ kind: "collectors", tralbumType: "a", tralbumId: 5, priority: 2 });
    expect(r.ok).toBe(true);
    const all = await fakeBrowser.storage.local.get(null);
    expect(Object.keys(all)).toEqual(["collectors:a5"]);
    expect((all["collectors:a5"] as { fanIds: number[] }).fanIds).toEqual([1, 2]);
    expect(JSON.stringify(all)).not.toContain("slug");
    // The fans' slugs go to the page session's directory (2026-09-10), never to storage.
    const { fanIdOf } = await import("./fanDirectory");
    expect(fanIdOf("one")).toBe(1);
  });
  it("still dispatches release tasks and passes their failure through", async () => {
    const { runTask } = await import("./tasks");
    const r = await runTask({ kind: "release", tralbumType: "a", tralbumId: 5, bandId: 1, priority: 2 });
    expect(r.ok).toBe(false);
  });
});
