import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { Window } from "happy-dom";

const html = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");

describe("feed fixture", () => {
  it("is cut from the capture: story list with ten stories, no shadow templates", () => {
    const win = new Window();
    win.document.body.innerHTML = html;
    const list = win.document.querySelector("ol#story-list");
    expect(list).not.toBeNull();
    expect(list!.querySelectorAll(":scope > li.story").length).toBe(10);
    expect(html.includes("shadowrootmode")).toBe(false);
    expect(win.document.querySelector("#dash-container")).not.toBeNull();
    expect(html.length).toBeLessThan(400_000);
  });
});
