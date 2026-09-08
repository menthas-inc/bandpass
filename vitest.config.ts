import { defineConfig } from "vitest/config";
import { WxtVitest } from "wxt/testing/vitest-plugin";
import { kitAlias, kitReactGlobal } from "./kit.vite";

export default defineConfig({
  define: { __BANDPASS_BUILD__: JSON.stringify("test") },
  plugins: [WxtVitest(), kitReactGlobal()],
  resolve: { alias: kitAlias },
  test: {
    environment: "happy-dom",
    include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}", "entrypoints/**/*.test.{ts,tsx}"],
    restoreMocks: true,
  },
});
