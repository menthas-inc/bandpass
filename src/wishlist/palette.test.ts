import { describe, expect, it } from "vitest";
import { paletteFromColor } from "./palette";

describe("paletteFromColor (007 fix: dark pages)", () => {
  it("derives ink, muted, rule and the row tints from the host's text colour", () => {
    expect(paletteFromColor("rgb(255, 255, 255)")).toEqual({ ink: "rgb(255, 255, 255)", muted: "rgba(255, 255, 255, 0.72)", rule: "rgba(255, 255, 255, 0.22)", passband: "rgba(255, 255, 255, 0.12)", passbandSoft: "rgba(255, 255, 255, 0.06)" });
    expect(paletteFromColor("rgba(44, 44, 42, 1)")?.ink).toBe("rgb(44, 44, 42)");
  });
  it("gives nothing for a colour it cannot read, so the kit's tokens stay", () => {
    expect(paletteFromColor("")).toBeUndefined();
    expect(paletteFromColor("transparent")).toBeUndefined();
    expect(paletteFromColor("rgba(0, 0, 0, 0)")).toBeUndefined();
  });
});
