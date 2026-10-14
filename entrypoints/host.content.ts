import { defineContentScript } from "wxt/utils/define-content-script";
import { browser } from "wxt/browser";
import { startBandpass } from "@/src/content/run";
import { bandPage } from "@/src/content/bandPage";

// Artists' and labels' own pages on bandcamp.com subdomains (011): the band page module where the discography grid is;
// elsewhere the watcher that pauses Bandpass when Bandcamp's player starts (004 AC-3) and, on a release's own page,
// marks what that player plays as heard.
export default defineContentScript({
  matches: ["https://*.bandcamp.com/*"],
  excludeMatches: ["https://bandcamp.com/*"],
  runAt: "document_idle",
  main() {
    void startBandpass(document, location, (p) => browser.runtime.getURL(p as never), { pages: [bandPage] }).catch(() => undefined);
  },
});
