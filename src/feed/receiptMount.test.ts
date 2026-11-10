import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FeedReceiptProps } from "@kit/FeedMarks/FeedMarks";
import { mountReceipt, RECEIPT_HOST_SELECTOR, receiptShadow } from "./receiptMount";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");

describe("mountReceipt: the receipt as a row above the story list (tweak 2026-09-09)", () => {
  beforeEach(() => { document.body.innerHTML = fixture; });
  afterEach(() => { document.body.innerHTML = ""; });

  it("mounts one host inside #stories before the Fan Activity heading, in a shadow root, at the story column's width", () => {
    let props: FeedReceiptProps | null = { orderLabel: "supporters", rangeLabel: "last 14 days", shown: 582, total: 630, onReset: vi.fn() };
    const h = mountReceipt(document, () => props);
    const hosts = document.querySelectorAll<HTMLElement>(RECEIPT_HOST_SELECTOR);
    expect(hosts.length).toBe(1);
    const host = hosts[0]!;
    expect(host.parentElement?.id).toBe("stories");
    expect(host.nextElementSibling?.tagName).toBe("H2");
    expect(host.style.width).toBe("645px");
    // 019 security review: closed, as every other mount; the Like tab's seed line is the person's own intent.
    expect(host.shadowRoot).toBeNull();
    expect(receiptShadow(host)!.textContent).toContain("Reordered by supporters · last 14 days · 582 of 630 stories");
    expect(receiptShadow(host)!.querySelector("button")?.textContent).toBe("Bandcamp order");
    expect(document.querySelectorAll("style, link[rel=stylesheet]").length).toBe(0);
    expect(h.mounted()).toBe(true);
    // Nothing to say: the host goes, so the page is Bandcamp's again.
    props = null; h.refresh();
    expect(document.querySelectorAll(RECEIPT_HOST_SELECTOR).length).toBe(0);
    expect(h.mounted()).toBe(false);
    props = { orderLabel: "release date", shown: 3, total: 3 }; h.refresh();
    expect(document.querySelectorAll(RECEIPT_HOST_SELECTOR).length).toBe(1);
    h.unmount();
    expect(document.querySelectorAll(RECEIPT_HOST_SELECTOR).length).toBe(0);
    expect(document.querySelector("#stories > h2")?.textContent).toBe("Fan Activity");
  });
  it("mounts nothing without the heading and never throws", () => {
    document.body.innerHTML = "<div id='stories'><ol id='story-list'></ol></div>";
    const h = mountReceipt(document, () => ({ orderLabel: "supporters", shown: 1, total: 1 }));
    expect(document.querySelectorAll(RECEIPT_HOST_SELECTOR).length).toBe(0);
    expect(h.mounted()).toBe(false);
    h.refresh(); h.unmount();
  });
});
