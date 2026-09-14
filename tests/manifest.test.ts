import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const expected = JSON.parse(readFileSync(path.resolve(process.cwd(), "manifest.expected.json"), "utf8"));

describe("expected manifest (AC-9)", () => {
  it("requests exactly storage, unlimitedStorage (003), offscreen (004) and https bandcamp hosts", () => {
    expect(expected.manifest_version).toBe(3);
    expect(expected.minimum_chrome_version).toBe("116"); // getContexts for the offscreen document (004); :has() needs 105
    expect(expected.permissions).toEqual(["storage", "unlimitedStorage", "offscreen"]);
    for (const p of ["commands", "alarms", "tabs", "scripting", "activeTab"]) expect(expected.permissions).not.toContain(p);
    expect(expected.host_permissions.some((h: string) => /bcbits/.test(h))).toBe(false);
    expect(expected.host_permissions).toEqual(["https://*.bandcamp.com/*"]);
  });
  it("runs four content scripts, one per page, on https bandcamp only, with no css and no MAIN world (the per-page split, 2026-09-10 night)", () => {
    expect(expected.content_scripts).toHaveLength(4);
    const byJs = Object.fromEntries(expected.content_scripts.map((cs: { js: string[] }) => [cs.js[0], cs]));
    expect(Object.keys(byJs).sort()).toEqual(["content-scripts/discover.js", "content-scripts/fan.js", "content-scripts/feed.js", "content-scripts/host.js"]);
    for (const cs of expected.content_scripts) {
      expect(cs.matches.every((m: string) => /^https:\/\/(\*\.)?bandcamp\.com\//.test(m))).toBe(true);
      expect(cs.css).toBeUndefined();
      expect(cs.world).toBeUndefined();
      expect(cs.run_at).toBe("document_idle");
    }
    // The apex is carved so one script runs per page: the feed and discover scripts on their paths, the fan script on the rest, the watcher on artists' subdomains only.
    expect(byJs["content-scripts/feed.js"].matches).toEqual(["https://bandcamp.com/*/feed*"]);
    expect(byJs["content-scripts/discover.js"].matches).toEqual(["https://bandcamp.com/discover*"]);
    expect(byJs["content-scripts/fan.js"].exclude_matches).toEqual(["https://bandcamp.com/*/feed*", "https://bandcamp.com/discover*"]);
    expect(byJs["content-scripts/host.js"].exclude_matches).toEqual(["https://bandcamp.com/*"]);
  });
  it("exposes only the fonts, to bandcamp only", () => {
    expect(expected.web_accessible_resources).toHaveLength(1);
    const war = expected.web_accessible_resources[0];
    expect(war.matches).toEqual(["https://*.bandcamp.com/*"]);
    expect(war.resources.every((r: string) => r.startsWith("fonts/") && r.endsWith(".woff2"))).toBe(true);
  });
  it("is named as the store shows it (the person's call, 2026-09-14: the plain hyphen, never an em-dash), with the plain name where space is short (BRAND.md, Naming and legal)", () => {
    expect(expected.name).toBe("Bandpass - Bandcamp digging tools");
    expect(expected.short_name).toBe("Bandpass");
    // The store's summary line is this field, 132 characters at most.
    expect(expected.description).toBe("A better player, filters, navigation and recommendations");
    expect(expected.description.length).toBeLessThanOrEqual(132);
  });
  it("ships no em-dash in any string Chrome shows", () => {
    expect(JSON.stringify(expected)).not.toContain("\u2014");
  });
  it("carries the brand mark as its icons, nothing else new", () => {
    expect(expected.icons).toEqual({ "16": "icon/16.png", "32": "icon/32.png", "48": "icon/48.png", "128": "icon/128.png" });
    expect(expected.action).toEqual({ default_title: "Bandpass", default_popup: "popup.html" });
  });
  it("locks the CSP, has one service worker and none of the keys 001 forbids", () => {
    expect(expected.content_security_policy).toEqual({ extension_pages: "script-src 'self'; object-src 'self'; worker-src 'self'; media-src https://*.bcbits.com https://bandcamp.com; img-src https://*.bcbits.com; connect-src https://bandcamp.com; frame-src 'none'" });
    expect(expected.background).toEqual({ service_worker: "background.js" });
    for (const k of ["externally_connectable", "optional_permissions", "optional_host_permissions"]) {
      expect(expected[k]).toBeUndefined();
    }
    // The offscreen page is reachable by the worker only, never by a web page.
    expect(JSON.stringify(expected.web_accessible_resources)).not.toContain("offscreen");
    for (const p of ["tabs", "scripting", "activeTab"]) expect(expected.permissions).not.toContain(p);
  });
});
