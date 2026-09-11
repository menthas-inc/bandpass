import { describe, expect, it } from "vitest";
import { onThumbsChanged, rememberThumbs, resetThumbs, thumbsOf } from "./supportersPreview";

describe("supporters preview (009: the card's supporter row, memory only)", () => {
  it("remembers an item's first thumbs for the page session, tells listeners which key, answers by key, and drops the oldest tenth past its cap", () => {
    resetThumbs();
    const seen: string[] = []; const off = onThumbsChanged((k) => seen.push(k));
    expect(thumbsOf("a1")).toBeUndefined();
    rememberThumbs("a1", [{ id: 5, slug: "five", imageId: 22536411, name: "Five" }, { id: 6, slug: "", imageId: 0, name: "" }]);
    expect(thumbsOf("a1")).toEqual([{ id: 5, slug: "five", imageId: 22536411, name: "Five" }, { id: 6, slug: "", imageId: 0, name: "" }]);
    expect(seen).toEqual(["a1"]);
    off(); rememberThumbs("a2", []);
    expect(seen).toEqual(["a1"]); expect(thumbsOf("a2")).toEqual([]);
    for (let i = 0; i < 2_000; i++) rememberThumbs(`t${i}`, []);
    expect(thumbsOf("a1")).toBeUndefined(); expect(thumbsOf("t1999")).toEqual([]);
  });
});
