import { defineContentScript } from "wxt/utils/define-content-script";
import { browser } from "wxt/browser";
import { startBandpass } from "@/src/content/run";
import { fanPage } from "@/src/content/fanPage";

// One page module per script (the per-page split, 2026-09-10 night): this script bundles the fan page alone.
export default defineContentScript({
  matches: ["https://bandcamp.com/*"],
  excludeMatches: ["https://bandcamp.com/*/feed*", "https://bandcamp.com/discover*"],
  runAt: "document_idle",
  main() {
    // Everything inside is fenced; nothing of ours may reach the page (BP-1).
    void startBandpass(document, location, (p) => browser.runtime.getURL(p as never), { pages: [fanPage] }).catch(() => undefined);
  },
});
