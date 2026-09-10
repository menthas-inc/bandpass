import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fx = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/collect-item.json"), "utf8"));
const calls: Array<{ path: string; form: Record<string, string> | undefined; allow: number[] | undefined }> = [];
let answers: unknown[] = [];
vi.mock("./http", () => ({
  bandcampFetch: vi.fn(async (p: string, init?: { form?: Record<string, string>; allow?: number[] }) => {
    calls.push({ path: p, form: init?.form, allow: init?.allow });
    const next = answers.shift();
    return next ?? { ok: false, failure: { kind: "network" } };
  }),
}));

const withCrumbs = (crumbs: Record<string, string> | null) => {
  document.head.querySelectorAll("#js-crumbs-data").forEach((m) => m.remove());
  if (!crumbs) return;
  const meta = document.createElement("meta"); meta.id = "js-crumbs-data"; meta.setAttribute("data-crumbs", JSON.stringify(crumbs)); document.head.append(meta);
};

describe("setWishlisted (004 AC-13)", () => {
  beforeEach(() => { calls.length = 0; answers = []; withCrumbs(null); });
  it("posts the four fields and succeeds on ok; without a page crumb the first post carries none", async () => {
    const { setWishlisted } = await import("./wishlist");
    answers = [{ ok: true, value: fx.ok }];
    const r = await setWishlisted({ fanId: 1, itemId: 2, itemType: "a", bandId: 3 }, true);
    expect(r.ok).toBe(true);
    expect(calls[0]!.path).toBe("/collect_item_cb");
    expect(calls[0]!.form).toEqual({ fan_id: "1", item_id: "2", item_type: "a", band_id: "3" });
    expect(calls[0]!.allow).toEqual([400, 403]);
  });
  it("reads the page's crumb for the path from meta#js-crumbs-data and sends it up front", async () => {
    const { setWishlisted, readCrumb } = await import("./wishlist");
    withCrumbs({ collect_item_cb: "page-crumb", uncollect_item_cb: "other" });
    expect(readCrumb(document, "/collect_item_cb")).toBe("page-crumb");
    expect(readCrumb(document, "nope")).toBeNull();
    answers = [{ ok: true, value: fx.ok }];
    await setWishlisted({ fanId: 1, itemId: 2, itemType: "a", bandId: 3 }, true);
    expect(calls[0]!.form!.crumb).toBe("page-crumb");
  });
  it("answers a crumb challenge once, with the crumb it was handed, and never leaks it in a failure", async () => {
    const { setWishlisted } = await import("./wishlist");
    answers = [{ ok: true, value: fx.challenge }, { ok: true, value: fx.ok }];
    const r = await setWishlisted({ fanId: 1, itemId: 2, itemType: "t", bandId: 3 }, false);
    expect(r.ok).toBe(true);
    expect(calls.length).toBe(2);
    expect(calls[1]!.path).toBe("/uncollect_item_cb");
    expect(calls[1]!.form!.crumb).toBe("c");
    answers = [{ ok: true, value: fx.challenge }, { ok: true, value: fx.challenge }];
    const twice = await setWishlisted({ fanId: 1, itemId: 2, itemType: "t", bandId: 3 }, true);
    expect(twice.ok).toBe(false);
    expect(JSON.stringify(twice)).not.toContain("c\"");
    expect(calls.length).toBe(4); // two calls each time: the same crumb offered twice is not retried
  });
  it("a refusal is a failure without a body; bad ids never post", async () => {
    const { setWishlisted } = await import("./wishlist");
    answers = [{ ok: true, value: fx.refused }];
    const r = await setWishlisted({ fanId: 1, itemId: 2, itemType: "a", bandId: 3 }, true);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("not_allowed");
    const bad = await setWishlisted({ fanId: 1.5, itemId: 2, itemType: "a", bandId: 3 }, true);
    expect(bad.ok).toBe(false);
    expect(calls.length).toBe(1);
  });
  it("reflects the state on the card's block with Bandcamp's own class", async () => {
    const { reflectWishlisted } = await import("./wishlist");
    const el = document.createElement("div"); el.className = "collect-item";
    reflectWishlisted(el, true);
    expect(el.className).toBe("collect-item wishlisted");
    reflectWishlisted(el, false);
    expect(el.className).toBe("collect-item");
    expect(() => reflectWishlisted(null, true)).not.toThrow();
    const { isPurchased } = await import("./wishlist");
    el.classList.add("purchased");
    expect(isPurchased(el)).toBe(true);
  });
});

describe("the card's own wishlist state (fix 2026-09-10)", () => {
  it("reads the class Bandcamp's stylesheet reads, and reports every change until stopped", async () => {
    const { isWishlisted, observeWishlisted } = await import("./wishlist");
    const el = document.createElement("div"); el.className = "collect-item"; document.body.append(el);
    expect(isWishlisted(el)).toBe(false);
    el.classList.add("wishlisted");
    expect(isWishlisted(el)).toBe(true);
    expect(isWishlisted(null)).toBe(false);
    const cb = vi.fn();
    const stop = observeWishlisted(el, cb);
    el.classList.remove("wishlisted");
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).toHaveBeenCalledWith(false);
    el.classList.add("wishlisted");
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).toHaveBeenLastCalledWith(true);
    stop();
    el.classList.remove("wishlisted");
    await new Promise((r) => setTimeout(r, 0));
    expect(cb).toHaveBeenCalledTimes(2);
    el.remove();
  });
});
