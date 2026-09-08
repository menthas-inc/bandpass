import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerFonts } from "./fonts";

class FakeFontFace {
  constructor(public family: string, public source: string, public descriptors?: Record<string, string>) {}
  load() { return Promise.resolve(this); }
}

/** A fresh document per test: registration is remembered per document. */
function docWithFonts() {
  const doc = document.implementation.createHTMLDocument("t");
  const added: FakeFontFace[] = [];
  Object.defineProperty(doc, "fonts", {
    configurable: true,
    value: { add: (f: FakeFontFace) => { added.push(f); }, delete: (f: FakeFontFace) => { const i = added.indexOf(f); if (i >= 0) added.splice(i, 1); } },
  });
  return { doc, added };
}

describe("registerFonts", () => {
  beforeEach(() => { vi.stubGlobal("FontFace", FakeFontFace); });

  it("registers the three faces once, from extension urls, and never twice", () => {
    const { doc, added } = docWithFonts();
    const getURL = (p: string) => `chrome-extension://abc/${p}`;
    registerFonts(doc, getURL);
    registerFonts(doc, getURL);
    expect(added.map((f) => f.family).sort()).toEqual(["IBM Plex Mono", "Inter", "Inter Tight"]);
    expect(added.every((f) => f.source.startsWith("url(chrome-extension://abc/fonts/"))).toBe(true);
    expect(added.find((f) => f.family === "Inter")!.descriptors?.weight).toBe("400 500");
  });
  it("removes what it added, and can register again afterwards", () => {
    const { doc, added } = docWithFonts();
    const remove = registerFonts(doc, (p) => p);
    expect(added.length).toBe(3);
    remove();
    expect(added.length).toBe(0);
    registerFonts(doc, (p) => p);
    expect(added.length).toBe(3);
  });
  it("swallows a missing FontFace API", () => {
    vi.stubGlobal("FontFace", undefined);
    const { doc } = docWithFonts();
    expect(() => registerFonts(doc, (p) => p)).not.toThrow();
  });
});
