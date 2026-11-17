interface GlyphProps { size?: number; fill?: string; filled?: boolean }
export declare function IconMark(props: GlyphProps): JSX.Element;
export declare function IconPrev(props: GlyphProps): JSX.Element;
export declare function IconNext(props: GlyphProps): JSX.Element;
export declare function IconPlay(props: GlyphProps): JSX.Element;
export declare function IconPause(props: GlyphProps): JSX.Element;
export declare function IconHeart(props: GlyphProps): JSX.Element;
export declare function IconExternal(props: GlyphProps): JSX.Element;
export declare function IconClose(props: GlyphProps): JSX.Element;
/** A dollar sign in a ring; `filled` when the item is in the cart (2026-09-08). */
export declare function IconCart(props: GlyphProps): JSX.Element;
/** A person and a plus; `filled` when following (2026-09-08). */
export declare function IconFollow(props: GlyphProps): JSX.Element;
export declare function Glyphs(): null;
/** A record among a fan's purchases (2026-09-15); announced as "Album". */
export declare function IconAlbum(props: { size?: number }): JSX.Element;
/** A check in the album glyph's frame, announced "You own this" (2026-09-15 night). */
export declare function IconOwned(props: { size?: number }): JSX.Element;
/** Headphones with a check between the cups, in the 16 box, decorative (`aria-hidden`): the heard chip's glyph (011, 2026-10-14). A bare headphone would read as "playing now". */
export declare function IconHeadphones(props: { size?: number; /** false: the bare headphones (2026-11-17). */ check?: boolean }): JSX.Element;
