import { describe, expect, it } from "vitest";
import { BP } from "@kit/theme";

describe("toolchain", () => {
  it("resolves the kit through the @kit alias and reads the brand ochre", () => {
    expect(BP.ochre).toBe("#BA7517");
    expect(BP.ui.startsWith("Inter")).toBe(true);
  });
});
