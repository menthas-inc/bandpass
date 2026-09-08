import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mountBadge, BADGE_HOST_SELECTOR, MIN_VIEWPORT } from "./mount";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");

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

describe("mountBadge", () => {
  beforeEach(() => { document.body.innerHTML = fixture; });
  afterEach(() => { document.body.innerHTML = ""; });

  it("mounts one host on body with a shadow root and nothing in the light DOM", () => {
    fakeMatchMedia(true);
    const unmount = mountBadge(document, () => 10);
    const hosts = document.querySelectorAll(BADGE_HOST_SELECTOR);
    expect(hosts.length).toBe(1);
    const host = hosts[0] as HTMLElement;
    expect(host.parentElement).toBe(document.body);
    expect(host.shadowRoot).not.toBeNull();
    expect(host.shadowRoot!.textContent).toContain("10 stories");
    expect(document.querySelectorAll("style, link[rel=stylesheet]").length).toBe(0);
    expect(document.querySelector("#dash-container")!.querySelector(BADGE_HOST_SELECTOR)).toBeNull();
    unmount();
    expect(document.querySelectorAll(BADGE_HOST_SELECTOR).length).toBe(0);
  });
  it("mounting twice leaves one host, and a stale host is replaced", () => {
    fakeMatchMedia(true);
    const stale = document.createElement("div");
    stale.setAttribute("data-bandpass", "badge");
    document.body.append(stale);
    mountBadge(document, () => 1);
    mountBadge(document, () => 2);
    const hosts = document.querySelectorAll(BADGE_HOST_SELECTOR);
    expect(hosts.length).toBe(1);
    expect(hosts[0]!.shadowRoot!.textContent).toContain("2 stories");
  });
  it("sits at the rail's geometry and is not mounted at all under the breakpoint", () => {
    expect(MIN_VIEWPORT).toBe(975 + 2 * (8 + 216));
    const mql = fakeMatchMedia(true);
    mountBadge(document, () => 3);
    const host = document.querySelector(BADGE_HOST_SELECTOR) as HTMLElement;
    expect(host.style.position).toBe("fixed");
    expect(host.style.left).toBe("8px");
    expect(host.style.width).toBe("216px");
    expect(host.style.zIndex).toBe("2147482000");
    mql.fire(false);
    expect(document.querySelectorAll(BADGE_HOST_SELECTOR).length).toBe(0);
    mql.fire(true);
    expect(document.querySelectorAll(BADGE_HOST_SELECTOR).length).toBe(1);
  });
  it("starts unmounted in a narrow viewport and mounts when it widens", () => {
    const mql = fakeMatchMedia(false);
    const handle = mountBadge(document, () => 3);
    expect(document.querySelectorAll(BADGE_HOST_SELECTOR).length).toBe(0);
    mql.fire(true);
    expect(document.querySelector(BADGE_HOST_SELECTOR)!.shadowRoot!.textContent).toContain("3 stories");
    handle.unmount();
    expect(document.querySelectorAll(BADGE_HOST_SELECTOR).length).toBe(0);
  });
  it("registers fonts only while mounted", () => {
    fakeMatchMedia(true);
    const added = new Set<unknown>();
    vi.stubGlobal("FontFace", class { constructor(public family: string) {} load() { return Promise.resolve(this); } });
    Object.defineProperty(document, "fonts", { configurable: true, value: { add: (f: unknown) => added.add(f), delete: (f: unknown) => added.delete(f) } });
    const handle = mountBadge(document, () => 1, (p) => p);
    expect(added.size).toBe(3);
    handle.unmount();
    expect(added.size).toBe(0);
  });
  it("updates when told the count changed", () => {
    fakeMatchMedia(true);
    let n = 5;
    const handle = mountBadge(document, () => n);
    n = 6;
    handle.refresh();
    expect(document.querySelector(BADGE_HOST_SELECTOR)!.shadowRoot!.textContent).toContain("6 stories");
  });
  it("never throws to the page and makes no network call", () => {
    fakeMatchMedia(true);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const xhr = vi.spyOn(XMLHttpRequest.prototype, "open");
    const debug = vi.spyOn(console, "debug").mockImplementation(() => {});
    expect(() => mountBadge(document, () => { throw new Error("boom"); })).not.toThrow();
    expect(document.querySelectorAll(BADGE_HOST_SELECTOR).length).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(xhr).not.toHaveBeenCalled();
    expect(debug.mock.calls.every((c) => !JSON.stringify(c).includes("examplefan"))).toBe(true);
  });
});
