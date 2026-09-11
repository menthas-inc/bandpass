import { defineContentScript } from "wxt/utils/define-content-script";
import { browser } from "wxt/browser";
import { startBandpass } from "@/src/content/run";
import { discoverPage } from "@/src/content/discoverPage";

// One page module per script (the per-page split, 2026-09-10 night): this script bundles the discover page alone.
export default defineContentScript({
  matches: ["https://bandcamp.com/discover*"],

  runAt: "document_idle",
  main() {
    // Everything inside is fenced; nothing of ours may reach the page (BP-1).
    void startBandpass(document, location, (p) => browser.runtime.getURL(p as never), { pages: [discoverPage] }).catch(() => undefined);
  },
});
