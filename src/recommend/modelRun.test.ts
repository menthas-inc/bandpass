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
});
