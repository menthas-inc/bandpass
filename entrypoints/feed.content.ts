import { defineContentScript } from "wxt/utils/define-content-script";
import { browser } from "wxt/browser";
import { startBandpass } from "@/src/content/run";
import { feedPage } from "@/src/content/feedPage";

// One page module per script (the per-page split, 2026-09-10 night): this script bundles the feed page alone.
export default defineContentScript({
  matches: ["https://bandcamp.com/*/feed*"],

  runAt: "document_idle",
  main() {
    // Everything inside is fenced; nothing of ours may reach the page (BP-1).
    void startBandpass(document, location, (p) => browser.runtime.getURL(p as never), { pages: [feedPage] }).catch(() => undefined);
  },
});
