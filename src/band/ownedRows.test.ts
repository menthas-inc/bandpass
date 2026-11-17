import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readTralbumPage } from "../host/bandpage";
import { markOwnedRows, OWNED_HOST_SELECTOR } from "./ownedRows";

const fx = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/bandpage-album.html"), "utf8");

describe("owned marks on an album page's track rows (2026-11-17)", () => {
  afterEach(() => { document.body.innerHTML = ""; });
  it("marks each track the person owns after its title, named, once however often it runs; the cleanup takes them all away", () => {
    document.body.innerHTML = new DOMParser().parseFromString(fx, "text/html").body.innerHTML;
    document.head.innerHTML = new DOMParser().parseFromString(fx, "text/html").head.innerHTML;
    const page = readTralbumPage(document)!;
    const owned = new Set(["t1245141080", "t2835855981"]);
    const stop = markOwnedRows(document, page, (k) => owned.has(k));
    markOwnedRows(document, page, (k) => owned.has(k));
    const hosts = [...document.querySelectorAll<HTMLElement>(OWNED_HOST_SELECTOR)];
    expect(hosts.length).toBe(2);
    expect(hosts.map((h) => h.closest("tr")!.getAttribute("rel"))).toEqual(["tracknum=2", "tracknum=4"]);
    expect(hosts.every((h) => h.previousElementSibling?.querySelector(".track-title"))).toBe(true);
    expect(hosts[0]!.getAttribute("title")).toBe("You own this");
    expect(hosts[0]!.getAttribute("role")).toBe("img"); expect(hosts[0]!.getAttribute("aria-label")).toBe("You own this");
    stop();
    expect(document.querySelectorAll(OWNED_HOST_SELECTOR).length).toBe(0);
  });
});
