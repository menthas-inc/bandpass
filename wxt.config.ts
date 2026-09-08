import { defineConfig } from "wxt";
import { kitAlias, kitReactGlobal, root } from "./kit.vite";

export default defineConfig({
  modules: ["@wxt-dev/module-react"],
  manifest: {
    name: "Bandpass",
    description: "A player and a reordering layer on top of bandcamp.com, for the fan who is logged in.",
    permissions: ["storage"],
    host_permissions: ["https://*.bandcamp.com/*"],
    web_accessible_resources: [
      { resources: ["fonts/*.woff2"], matches: ["https://*.bandcamp.com/*"], use_dynamic_url: true },
    ],
    content_security_policy: { extension_pages: "script-src 'self'; object-src 'self'" },
  },
  vite: () => ({
    plugins: [kitReactGlobal()],
    resolve: { alias: kitAlias },
    server: { fs: { allow: [root] } },
  }),
});
