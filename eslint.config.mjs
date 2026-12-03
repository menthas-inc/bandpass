// Lint gate: correctness plus the two things the hooks only warn about.
// The design system's adherence rules load as warnings for our code; the kit
// itself (.claude/skills/bandpass-design) is not linted here, it has its own owner.
import { readFileSync } from "node:fs";
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import react from "eslint-plugin-react";
import globals from "globals";

const adherence = JSON.parse(readFileSync(new URL("./.claude/skills/bandpass-design/_adherence.oxlintrc.json", import.meta.url), "utf8"));
// The px rule is dropped for our code: the kit's geometry (216 px rail, 8 px gutter,
// 1250 px breakpoint) has no JS-side token yet, and those numbers live in one place each.
const adherenceSyntax = (adherence.rules?.["no-restricted-syntax"] ?? []).slice(1).filter((r) => !/px/.test(r.selector));

const bannedMarkup = [
  { selector: "AssignmentExpression > MemberExpression.left[property.name=/^(innerHTML|outerHTML)$/]", message: "Markup from a string. Render text nodes or React children (SEC-1)." },
  { selector: "CallExpression[callee.property.name='insertAdjacentHTML']", message: "Markup from a string. Render text nodes or React children (SEC-1)." },
  { selector: "CallExpression[callee.name='eval'], NewExpression[callee.name='Function']", message: "No eval in an extension (BP-5)." },
];

export default tseslint.config(
  { ignores: [".output/**", "dist/**", "ml/crawler/worker/dist/**", "ml/harness/**", "ml/research/**", "ml/data/**", ".wxt/**", "node_modules/**", ".claude/**", "design/**", "research/**", "public/**", "android/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx,mjs}"],
    plugins: { react },
    languageOptions: { globals: { ...globals.browser, ...globals.node, chrome: "readonly" } },
    settings: { react: { version: "18.3" } },
    rules: {
      "react/no-danger": "error",
      "no-restricted-syntax": ["error", ...bannedMarkup],
    },
  },
  {
    // The operator's hosted page (spec 028): plain scripts the server sends to a browser. No markup from strings there either.
    files: ["server/ops/*.js"],
    languageOptions: { sourceType: "script", globals: { ...globals.browser } },
    rules: { "no-restricted-syntax": ["error", ...bannedMarkup] },
  },
  {
    // Tests build fixtures from captured markup; the eval ban still applies.
    files: ["**/*.test.{ts,tsx}"],
    rules: { "no-restricted-syntax": ["error", bannedMarkup[2]] },
  },
  {
    files: ["src/**/*.{ts,tsx}", "entrypoints/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": ["error", ...bannedMarkup, ...adherenceSyntax.map((r) => ({ ...r, message: `design system: ${r.message}` }))],
    },
  },
);
