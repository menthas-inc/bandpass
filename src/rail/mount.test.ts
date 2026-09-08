import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountRail, MIN_VIEWPORT, RAIL_HOST_SELECTOR } from "./mount";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
const View = ({ n }: { n: number }) => createElement("button", null, `${n} shown`);

function fakeMatchMedia(matches: boolean) {
  const listeners = new Set<(e: { matches: boolean }) => void>();
  const mql = {
    matches,
    addEventListener: (_: string, cb: (e: { matches: boolean }) => void) => listeners.add(cb),
    removeEventListener: (_: string, cb: (e: { matches: boolean }) => void) => listeners.delete(cb),
    fire(next: boolean) { mql.matches = next; listeners.forEach((cb) => cb({ matches: next })); },
  };
  vi.stubGlobal("matchMedia", () => mql);
  return mql;
}

describe("mountRail (003 AC-1, AC-4)", () => {
  beforeEach(() => { document.body.innerHTML = fixture; });
  afterEach(() => { document.body.innerHTML = ""; });

  it("mounts one host first in body, in a shadow root, at the rail's geometry, bounded to the viewport", () => {
    fakeMatchMedia(true);
    let n = 10;
    const h = mountRail(document, View, () => ({ n }));
    const hosts = document.querySelectorAll<HTMLElement>(RAIL_HOST_SELECTOR);
    expect(hosts.length).toBe(1);
    const host = hosts[0]!;
    expect(document.body.firstElementChild).toBe(host);
    expect(host.shadowRoot!.textContent).toContain("10 shown");
    expect(host.style.position).toBe("fixed");
    expect(host.style.left).toBe("8px");
    expect(host.style.width).toBe("274px");
    expect(host.style.maxHeight).toMatch(/^calc\(100vh - \d+px\)$/);
    expect(host.style.zIndex).toBe("2147482000");
    expect(document.querySelectorAll("style, link[rel=stylesheet]").length).toBe(0);
    n = 11; h.refresh();
    expect(host.shadowRoot!.textContent).toContain("11 shown");
    expect(h.mounted()).toBe(true);
    h.unmount();
    expect(document.querySelectorAll(RAIL_HOST_SELECTOR).length).toBe(0);
    expect(h.mounted()).toBe(false);
  });
  it("is not mounted under the breakpoint and follows the media query both ways", () => {
    expect(MIN_VIEWPORT).toBe(975 + 2 * (8 + 274));
    const mql = fakeMatchMedia(false);
    const h = mountRail(document, View, () => ({ n: 1 }));
    expect(document.querySelectorAll(RAIL_HOST_SELECTOR).length).toBe(0);
    mql.fire(true);
    expect(document.querySelectorAll(RAIL_HOST_SELECTOR).length).toBe(1);
    mql.fire(false);
    expect(document.querySelectorAll(RAIL_HOST_SELECTOR).length).toBe(0);
    h.unmount();
  });
  it("replaces a stale host and registers fonts only while mounted", () => {
    fakeMatchMedia(true);
    const stale = document.createElement("div"); stale.setAttribute("data-bandpass", "rail"); document.body.append(stale);
    const added = new Set<unknown>();
    vi.stubGlobal("FontFace", class { constructor(public family: string) {} load() { return Promise.resolve(this); } });
    Object.defineProperty(document, "fonts", { configurable: true, value: { add: (f: unknown) => added.add(f), delete: (f: unknown) => added.delete(f) } });
    const h = mountRail(document, View, () => ({ n: 2 }), (p) => p);
    expect(document.querySelectorAll(RAIL_HOST_SELECTOR).length).toBe(1);
    expect(added.size).toBe(3);
    h.unmount();
    expect(added.size).toBe(0);
  });
  it("never throws to the page when the view throws", () => {
    fakeMatchMedia(true);
    vi.spyOn(console, "debug").mockImplementation(() => {});
    const Bad = () => { throw new Error("boom"); };
    expect(() => mountRail(document, Bad, () => ({}))).not.toThrow();
    expect(document.querySelectorAll(RAIL_HOST_SELECTOR).length).toBe(0);
  });
});
