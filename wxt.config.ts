import { defineConfig } from "wxt";
import { kitAlias, kitReactGlobal, root } from "./kit.vite";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  // The person loads .output/chrome-mv3 unpacked into their own logged-in profile;
  // WXT must not launch a separate browser.
  webExt: { disabled: true },
  // A visible folder, because the Finder picker hides dot-folders by default.
  outDir: "dist",
  // The dev build's worker talks to WXT's reload server over a local websocket; the shipped CSP
  // names bandcamp.com alone, so the dev manifest widens connect-src to localhost and nothing else, plus
  // worker-src for the model worker Vite serves from the dev server (2026-09-14: 'self' alone blocked it in dev).
  manifest: (env) => ({
    // The store title comes from the manifest; the descriptor form is the one in BRAND.md, Naming and legal. No em-dash in anything shipped.
    name: "Bandpass - Bandcamp digging tools",
    short_name: "Bandpass",
    description: "A better player, filters, navigation and recommendations",
    // 116: chrome.runtime.getContexts, the race-free check for the offscreen document (004).
    minimum_chrome_version: "116",
    permissions: ["storage", "unlimitedStorage", "offscreen"],
    // 012: the development build's worker also reaches the local research service (ml/crawler); the shipped manifest does not.
    host_permissions: ["https://*.bandcamp.com/*", ...(env.mode === "development" ? ["http://127.0.0.1:8787/*"] : [])],
    web_accessible_resources: [
      { resources: ["fonts/*.woff2"], matches: ["https://*.bandcamp.com/*"], use_dynamic_url: true },
    ],
    // Audio only from Bandcamp's stream host, said rather than left to omission (004).
    content_security_policy: { extension_pages: `script-src 'self'; object-src 'self'; worker-src 'self'; media-src https://*.bcbits.com https://bandcamp.com; img-src https://*.bcbits.com; connect-src https://bandcamp.com${env.mode === "development" ? " ws://localhost:3000 http://localhost:3000 http://127.0.0.1:8787" : ""}; frame-src 'none'` },
  }),
  vite: () => ({
    // A build stamp for dev logs, so a driver can tell which build a page is running.
    define: { __BANDPASS_BUILD__: JSON.stringify(new Date().toISOString().slice(11, 19)) },
    plugins: [kitReactGlobal()],
    resolve: { alias: kitAlias },
    // Vite's dependency scan otherwise crawls every .html under the repo: research
    // captures, design canvases, fixtures and its own output, which it deletes mid-scan.
    optimizeDeps: { entries: ["entrypoints/**/*.html"] },
    server: { fs: { allow: [root] } },
  }),
});
