import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fx = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/follow-band.json"), "utf8"));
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

describe("setFollowing (004 AC-19)", () => {
  beforeEach(() => { calls.length = 0; answers = []; withCrumbs(null); });
  it("posts fan, band and the action, with the page's crumb for the path, and answers with the new state", async () => {
    const { setFollowing } = await import("./follow");
    withCrumbs({ fan_follow_band_cb: "page-crumb", collect_item_cb: "other" });
    answers = [{ ok: true, value: fx.followed }];
    const r = await setFollowing({ fanId: 1, bandId: 3 }, true);
    expect(r).toEqual({ ok: true, value: true });
    expect(calls[0]!.path).toBe("/fan_follow_band_cb");
    expect(calls[0]!.form).toEqual({ fan_id: "1", band_id: "3", action: "follow", crumb: "page-crumb" });
    expect(calls[0]!.allow).toEqual([400, 403]);
    answers = [{ ok: true, value: fx.unfollowed }];
    const u = await setFollowing({ fanId: 1, bandId: 3 }, false);
    expect(u).toEqual({ ok: true, value: false });
    expect(calls[1]!.form!.action).toBe("unfollow");
  });
  it("answers a crumb challenge once with the crumb it was handed, and never leaks it in a failure", async () => {
    const { setFollowing } = await import("./follow");
    answers = [{ ok: true, value: fx.challenge }, { ok: true, value: fx.followed }];
    const r = await setFollowing({ fanId: 1, bandId: 3 }, true);
    expect(r.ok).toBe(true);
    expect(calls.length).toBe(2);
    expect(calls[0]!.form!.crumb).toBeUndefined();
    expect(calls[1]!.form!.crumb).toBe("c");
    answers = [{ ok: true, value: fx.challenge }, { ok: true, value: fx.challenge }];
    const twice = await setFollowing({ fanId: 1, bandId: 3 }, true);
    expect(twice.ok).toBe(false);
    expect(JSON.stringify(twice)).not.toContain("\"c\"");
    expect(calls.length).toBe(4);
  });
  it("a refusal is a failure without a body; bad ids never post; a shape change is a shape failure", async () => {
    const { setFollowing } = await import("./follow");
    answers = [{ ok: true, value: fx.refused }];
    const r = await setFollowing({ fanId: 1, bandId: 3 }, true);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("not_allowed");
    expect(calls.length).toBe(1);
    const bad = await setFollowing({ fanId: -1, bandId: 3 }, true);
    expect(bad).toEqual({ ok: false, failure: { kind: "shape" } });
    expect(calls.length).toBe(1);
    answers = [{ ok: true, value: { ok: true } }];
    const odd = await setFollowing({ fanId: 1, bandId: 3 }, true);
    expect(odd.ok && odd.value).toBe(true); // `is_following` absent: the request's own intent stands
  });
});
