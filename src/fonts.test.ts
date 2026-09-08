import { beforeEach, describe, expect, it, vi } from "vitest";
import { registerFonts } from "./fonts";

class FakeFontFace {
  constructor(public family: string, public source: string, public descriptors?: Record<string, string>) {}
  load() { return Promise.resolve(this); }
}

describe("registerFonts", () => {
  beforeEach(() => {
    vi.stubGlobal("FontFace", FakeFontFace);
    const added: unknown[] = [];
    Object.defineProperty(document, "fonts", { configurable: true, value: { add: (f: unknown) => added.push(f), _added: added } });
  });

  it("registers the three faces once, from extension urls, and never twice", () => {
    const getURL = (p: string) => `chrome-extension://abc/${p}`;
    registerFonts(document, getURL);
    registerFonts(document, getURL);
    const added = (document.fonts as unknown as { _added: FakeFontFace[] })._added;
    expect(added.map((f) => f.family).sort()).toEqual(["IBM Plex Mono", "Inter", "Inter Tight"]);
    expect(added.every((f) => f.source.startsWith("url(chrome-extension://abc/fonts/"))).toBe(true);
    const inter = added.find((f) => f.family === "Inter")!;
    expect(inter.descriptors?.weight).toBe("400 500");
  });
  it("swallows a missing FontFace API", () => {
    vi.stubGlobal("FontFace", undefined);
    expect(() => registerFonts(document, (p) => p)).not.toThrow();
  });
});
