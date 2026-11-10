// Types for the kit modules that ship without a .d.ts. The component contracts
// (Glyphs.d.ts and friends) resolve through the @kit path on their own.
declare module "@kit/theme" {
  /** 009: the recommendations mode's accent and its switch (see kit/theme.js). */
  export const RECS: { ochre: string; ochreLight: string; ground: string; passband: string; passbandSoft: string; hairline: string; ruleOchre: string };
  /** 019: Like this's accent, the same keys as RECS. */
  export const LIKE: typeof RECS;
  export const HOST: {
    page: string; card: string; tagrow: string; rule: string; text: string; cardText: string; title: string; heading: string; link: string; timestamp: string; tagLabel: string; dot: string; artOutline: string;
    font: string; story: string; item: string; meta: string; stamp: string; action: string; deetsHeader: string;
    storiesCol: number; cardW: number; cardPad: number; cardGap: number; art: number; sidebar: number;
    avatar: number; bodyPadY: number; titleGap: number; artGap: number; colGap: number; play: number; playInset: number; playBg: string; playGlyph: string; tailW: number; tailH: number; actionsGap: number; footerH: number;
    storyGap: number; thumb: number; sidebarFollow: string;
    /** 013: the fan page's collection card. */
    ccItemW: number; ccMinH: number; ccFontSize: number; ccMargin: string; ccInset: number; ccArt: number; ccGridBleed: number; ccArtistGap: number; ccLink: string; ccTitle: string; ccArtist: string; ccAction: string;
  };
  export function accent(): typeof BP;
  export function setAccent(a: Partial<typeof BP> | null): void;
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
