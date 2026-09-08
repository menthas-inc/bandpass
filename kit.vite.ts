// Shared by wxt.config.ts and vitest.config.ts: the kit compiles from the
// design-system mirror directly, one source (BP-9), and its .jsx files get the
// React global they expect.
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.dirname(fileURLToPath(import.meta.url));
export const kitDir = path.join(root, ".claude/skills/bandpass-design/kit");

/** Structural plugin type: wxt builds on Vite 8 and vitest 3 on Vite 7, so neither's Plugin type fits both. */
interface KitPlugin {
  name: string;
  enforce: "pre";
  transform(code: string, id: string): { code: string; map: null } | null;
}

export function kitReactGlobal(): KitPlugin {
  return {
    name: "bandpass:kit-react-global",
    enforce: "pre",
    transform(code: string, id: string) {
      if (id.startsWith(kitDir) && id.endsWith(".jsx")) {
        return { code: `import React from "react";\n${code}`, map: null };
      }
      return null;
    },
  };
}

export const kitAlias = { "@kit": kitDir };
