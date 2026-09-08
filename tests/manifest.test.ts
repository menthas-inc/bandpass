import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const expected = JSON.parse(readFileSync(path.resolve(process.cwd(), "manifest.expected.json"), "utf8"));

describe("expected manifest (AC-9)", () => {
  it("requests exactly storage, unlimitedStorage (003, buyer lists) and https bandcamp hosts", () => {
    expect(expected.manifest_version).toBe(3);
    expect(expected.minimum_chrome_version).toBe("105"); // :has() in the story selector
    expect(expected.permissions).toEqual(["storage", "unlimitedStorage"]);
    expect(expected.host_permissions).toEqual(["https://*.bandcamp.com/*"]);
  });
  it("runs one content script on https bandcamp only, with no css and no MAIN world", () => {
    expect(expected.content_scripts).toHaveLength(1);
    const cs = expected.content_scripts[0];
    expect(cs.matches).toEqual(["https://*.bandcamp.com/*"]);
    expect(cs.css).toBeUndefined();
    expect(cs.world).toBeUndefined();
    expect(cs.run_at).toBe("document_idle");
  });
  it("exposes only the fonts, to bandcamp only", () => {
    expect(expected.web_accessible_resources).toHaveLength(1);
    const war = expected.web_accessible_resources[0];
    expect(war.matches).toEqual(["https://*.bandcamp.com/*"]);
    expect(war.resources.every((r: string) => r.startsWith("fonts/") && r.endsWith(".woff2"))).toBe(true);
  });
  it("carries the brand mark as its icons, nothing else new", () => {
    expect(expected.icons).toEqual({ "16": "icon/16.png", "32": "icon/32.png", "48": "icon/48.png", "128": "icon/128.png" });
    expect(expected.action).toEqual({ default_title: "Bandpass", default_popup: "popup.html" });
  });
  it("locks the CSP and has none of the keys 001 forbids", () => {
    expect(expected.content_security_policy).toEqual({ extension_pages: "script-src 'self'; object-src 'self'" });
    for (const k of ["background", "externally_connectable", "optional_permissions", "optional_host_permissions"]) {
      expect(expected[k]).toBeUndefined();
    }
    for (const p of ["tabs", "scripting", "activeTab"]) expect(expected.permissions).not.toContain(p);
  });
});
