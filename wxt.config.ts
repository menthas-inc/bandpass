import { defineConfig } from "wxt";
import { kitAlias, kitReactGlobal, root } from "./kit.vite";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  // The person loads .output/chrome-mv3 unpacked into their own logged-in profile;
  // WXT must not launch a separate browser.
  webExt: { disabled: true },
  // A visible folder, because the Finder picker hides dot-folders by default.
  outDir: "dist",
  manifest: {
    name: "Bandpass",
    description: "A player and a reordering layer on top of bandcamp.com, for the fan who is logged in.",
    minimum_chrome_version: "105",
    permissions: ["storage", "unlimitedStorage"],
    host_permissions: ["https://*.bandcamp.com/*"],
    web_accessible_resources: [
      { resources: ["fonts/*.woff2"], matches: ["https://*.bandcamp.com/*"], use_dynamic_url: true },
    ],
    content_security_policy: { extension_pages: "script-src 'self'; object-src 'self'" },
  },
  vite: () => ({
    plugins: [kitReactGlobal()],
    resolve: { alias: kitAlias },
    // Vite's dependency scan otherwise crawls every .html under the repo: research
    // captures, design canvases, fixtures and its own output, which it deletes mid-scan.
    optimizeDeps: { entries: ["entrypoints/**/*.html"] },
    server: { fs: { allow: [root] } },
  }),
});
