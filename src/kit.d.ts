// Types for the kit modules that ship without a .d.ts. The component contracts
// (Glyphs.d.ts and friends) resolve through the @kit path on their own.
declare module "@kit/theme" {
  export const BP: {
    ochre: string; ochreLight: string; ink: string; paper: string; muted: string;
    passband: string; passbandSoft: string; hairline: string;
    ground: string; onInk: string; ruleInk: string; ruleOchre: string;
    ui: string; wordmark: string; mono: string;
  };
  export const micro: { font: string; letterSpacing: string; textTransform: "uppercase" };
  export const numeric: { font: string; fontVariantNumeric: string };
  export function hatch(a?: string, b?: string): string;
  export function fmt(seconds: number): string;
}
