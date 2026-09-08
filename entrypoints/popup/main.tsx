import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";
import { registerFonts } from "@/src/fonts";
import { App } from "@/src/popup/App";

registerFonts(document, (p) => browser.runtime.getURL(p as never));
createRoot(document.getElementById("root")!).render(<App />);
