// The model run (2026-09-15): an input in another shape answers with where it failed, never silence.
import { describe, expect, it } from "vitest";
import { runModel, type ModelOut } from "./modelRun";

describe("runModel", () => {
  it("posts an error naming the failing path for an input the schema refuses", () => {
    const out: ModelOut[] = [];
    runModel({ command: "generate", snapshot: { fanId: 1 }, settings: { what: "albums", taste: 1, seed: "all" }, now: 1, seed: 1 }, (o) => out.push(o));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ type: "error" });
    expect((out[0] as { reason: string }).reason).toMatch(/^snapshot: /);
  });
  it("023: the model builds no list: a generate command is an input of another shape, whatever it carries", () => {
    const out: ModelOut[] = [];
    const snapshot = { fanId: 9, owned: [], purchasedAt: {}, wished: [], followed: [], negatives: { items: [], fans: [] }, buyers: {}, items: {}, fans: [] };
    runModel({ command: "generate", snapshot, settings: { what: "local" }, now: 1, seed: 1 }, (o) => out.push(o));
    expect(out).toEqual([{ type: "error", reason: expect.stringMatching(/^snapshot: command /) }]);
  });
  it("019: a like answers likeResult from the walk, no progress, no learning", () => {
    const out: ModelOut[] = [];
    const snapshot = { fanId: 9, owned: [], purchasedAt: {}, wished: [], followed: [], negatives: { items: [], fans: [] }, buyers: {}, items: {},
      fans: [{ fanId: 1, items: [{ key: "a1", month: 202609 }, { key: "a2", month: 202609 }] }, { fanId: 2, items: [{ key: "a1", month: 202609 }, { key: "a2", month: 202609 }] }] };
    runModel({ command: "like", snapshot, like: { kind: "release", key: "a1", bandId: 3, title: "T", artist: "A" }, now: 1 }, (o) => out.push(o));
    expect(out).toEqual([{ type: "likeResult", releases: [expect.objectContaining({ key: "a2", fans: 2 })], graph: expect.any(Object) }]);
  });
});
