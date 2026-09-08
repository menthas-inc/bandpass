import { defineContentScript } from "wxt/utils/define-content-script";
import { browser } from "wxt/browser";
import { startBandpass } from "@/src/content/run";

export default defineContentScript({
  matches: ["https://*.bandcamp.com/*"],
  runAt: "document_idle",
  main() {
    // Everything inside is fenced; nothing of ours may reach the page (BP-1).
    void startBandpass(document, location, (p) => browser.runtime.getURL(p as never)).catch(() => undefined);
  },
});
