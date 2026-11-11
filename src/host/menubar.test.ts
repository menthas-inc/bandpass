import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CART_EVENT, cartCount } from "./menubar";

const fx = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/menubar.html"), "utf8");

describe("Bandcamp's menubar cart count (2026-11-11)", () => {
  afterEach(() => { document.body.innerHTML = ""; });
  const seen = () => { const counts: unknown[] = []; document.addEventListener(CART_EVENT, (e) => counts.push((e as CustomEvent).detail?.count)); return counts; };

  it("an add tells the menubar the count it started with plus one, then follows Bandcamp's own cart", () => {
    document.body.innerHTML = fx;
    const counts = seen();
    const c = cartCount(document);
    c.added();
    expect(counts).toEqual([16]);
    document.dispatchEvent(new CustomEvent(CART_EVENT, { detail: { count: 20 } })); // Bandcamp's sidecart
    c.added();
    expect(counts.at(-1)).toBe(21);
    c.stop();
  });
  it("falls back to the page's cart_quantity, then to an empty cart; a malformed context never throws", () => {
    document.body.innerHTML = fx.replace(/<menu-bar[^>]*>/, '<menu-bar page-context="{not json">');
    let counts = seen();
    let c = cartCount(document); c.added(); c.stop();
    expect(counts).toEqual([16]);
    document.body.innerHTML = "";
    counts = seen();
    c = cartCount(document); c.added(); c.stop();
    expect(counts.at(-1)).toBe(1);
  });
});
