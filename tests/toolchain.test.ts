import { describe, expect, it } from "vitest";
import { BP } from "@kit/theme";
import * as ReactDomClient from "react-dom/client";
import * as PreactClient from "preact/compat/client";

describe("toolchain", () => {
  it("resolves the kit through the @kit alias and reads the brand ochre", () => {
    expect(BP.ochre).toBe("#BA7517");
    expect(BP.ui.startsWith("Inter")).toBe(true);
  });
  it("resolves react-dom/client to preact/compat (AC-16)", () => {
    expect(ReactDomClient.createRoot).toBe(PreactClient.createRoot);
  });
});
