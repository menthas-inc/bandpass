import { defineContentScript } from "wxt/utils/define-content-script";
import { browser } from "wxt/browser";
import { startBandpass } from "@/src/content/run";

// Artists' and labels' own pages on bandcamp.com subdomains: no page module, only the watcher that pauses Bandpass
// when Bandcamp's player starts (004 AC-3), so this script stays small (the per-page split, 2026-09-10 night).
export default defineContentScript({
  matches: ["https://*.bandcamp.com/*"],
  excludeMatches: ["https://bandcamp.com/*"],
  runAt: "document_idle",
  main() {
    void startBandpass(document, location, (p) => browser.runtime.getURL(p as never)).catch(() => undefined);
  },
});
