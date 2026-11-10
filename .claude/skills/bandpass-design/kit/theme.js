// Bandpass kit — shared values. Components inline every style from here rather than
// relying on a stylesheet: injected UI has to survive bandcamp.com's 291 KB of CSS
// (and Bandcamp Enhancement Suite's) without collisions in either direction.
export const BP = {
  ochre: '#BA7517', ochreLight: '#EF9F27', ink: '#2C2C2A', paper: '#F1EFE8', muted: '#5F5E5A',
  passband: 'rgba(186,117,23,0.22)', passbandSoft: 'rgba(186,117,23,0.09)', hairline: 'rgba(186,117,23,0.38)',
  ground: '#FDFBF6', onInk: '#9a978f', ruleInk: 'rgba(241,239,232,0.12)', ruleOchre: 'rgba(186,117,23,0.16)',
  /* The hairline used under card sections and between a control and its price. Pulled out
     of WishlistExtras/WishlistToolbar's literal '#e6e0d4' so both consume the one token (005 C). */
  rule: '#e6e0d4',
  /* Ink at 55% — the wash under NowPlayingCover on host artwork. Pulled out of FeedMarks'
     literal `rgba(44,44,42,…)` so the component holds no colour of its own (UX review). */
  inkScrim: 'rgba(44, 44, 42, 0.55)',
  /* Paper at 35% — the separator dot between StoryBadge's two counts on the ink chip.
     Pulled out of the same literal FeedMarks carried inline (UX review). */
  paperFaint: 'rgba(241, 239, 232, 0.35)',
  ui: 'Inter, "Helvetica Neue", Helvetica, Arial, sans-serif',
  wordmark: '"Inter Tight", Inter, "Helvetica Neue", Helvetica, Arial, sans-serif',
  mono: '"IBM Plex Mono", ui-monospace, "SF Mono", Menlo, monospace',
};
/* 009 (2026-09-10): the recommendations mode's accent, moss, beside ochre. The rail and the cards
   read the accent through `accent()`, set by the root that renders them; the player and the marks
   keep ochre. Mirrors `--bp-recs-*` in styles.css. */
export const RECS = {
  ochre: '#3D7A57', ochreLight: '#BFD9C8', ground: '#F5FAF7',
  passband: 'rgba(61,122,87,0.22)', passbandSoft: 'rgba(61,122,87,0.09)', hairline: 'rgba(61,122,87,0.38)', ruleOchre: 'rgba(61,122,87,0.16)',
};
/* 019 (2026-11-10): Like this's accent, a deep blue (the person's call), beside ochre and moss. The same keys as
   RECS: `setAccent` spreads over BP, so a key of another name would fall back to ochre. Hue 230, L 28: off the host's
   link blue (#0687f5, hue 208, L 49) and its cyans. Mirrors `--bp-like-*` in styles.css. */
export const LIKE = {
  ochre: '#2B3566', ochreLight: '#C5CDE8', ground: '#F7F8FC',
  passband: 'rgba(43,53,102,0.22)', passbandSoft: 'rgba(43,53,102,0.09)', hairline: 'rgba(43,53,102,0.38)', ruleOchre: 'rgba(43,53,102,0.16)',
};
let current = BP;
/** The accent in force for the root being rendered: BP, or BP with RECS over it. */
export const accent = () => current;
/** Set by a root component at the top of its render; null restores ochre. */
export function setAccent(a) { current = a ? { ...BP, ...a } : BP; }
/* The host's measured values (styles.css `--host-*`, bandcamp.com/<fan>/feed 2026-09-07), for UI drawn in
   the host's own idiom: the recommendations feed's story-shaped cards (2026-09-10 evening). */
const HOST_FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';
export const HOST = {
  page: '#f0f0f0', card: '#ffffff', tagrow: '#fcfdfd', rule: '#e4e8e8', text: '#000000', cardText: '#50595a', title: '#333333', heading: '#3c5a65', link: '#0687f5', timestamp: '#cccccc', tagLabel: '#999999',
  /* The dot between a story's actions, and the hairline outline the host keeps inside its art (fan_dash.css, 2026-09-10). */
  dot: '#bebebe', artOutline: 'rgba(0,0,0,0.05)',
  font: HOST_FONT,
  /* The story card's type, as styles.css names it: the story line, the item title, the meta line, the date stamp,
     the actions row (`.collect-item li`) and the "supported by" header (`.collected-by-header`). */
  /* The story's item title is `.collection-item-title`: 1.1667em bold on the 12 px base, 14 px on a 16 px line (fan_dash.css; corrected 2026-09-10 night, the 12 px was the sidebar's h3). */
  story: `400 14px/17px ${HOST_FONT}`, item: `700 14px/16px ${HOST_FONT}`, meta: `400 12px/14px ${HOST_FONT}`, stamp: `400 11px/20px ${HOST_FONT}`,
  action: `700 14px/17px ${HOST_FONT}`, deetsHeader: `400 13px/16px ${HOST_FONT}`,
  storiesCol: 645, cardW: 595, cardPad: 15, cardGap: 15, art: 300, sidebar: 50,
  /* The story's inner measurements (fan_dash.css, 2026-09-10): the 42 px avatar, the body's 10 px vertical padding,
     the 10 px under the story line, the 8 px under the art, the 30 px between the art and "supported by", the 50 px
     play button 8 px in from the art's corner, the 7 x 12 px tail at the card's top left, the 25 px under the actions
     row, the 35 px footer. */
  avatar: 42, bodyPadY: 10, titleGap: 10, artGap: 8, colGap: 30, play: 50, playInset: 8, tailW: 7, tailH: 12, actionsGap: 25, footerH: 35,
  /* The art's play control as the host draws it at rest (`.play-button`: black at 75 % and a white 18 x 20 triangle, bandcamp.com/<fan>/feed 2026-10-14);
     its 2 px radius is left out, as everywhere Bandpass draws. */
  playBg: 'rgba(0,0,0,0.75)', playGlyph: '#ffffff',
  /* The story's own margin (`.story { margin: 20px 0 }`, collapsing to 20 between stories and under the heading) and the supporter thumb (`.deets img.thumb`, 28 px), fan_dash.css 2026-09-10 night. */
  storyGap: 20, thumb: 28,
  /* The sidebar's follow link (`.story-sidebar .follow-fan`: 11 px, #ccc, underlined #999 on hover). */
  sidebarFollow: '#cccccc',
  /* 013: the fan page's collection card (`li.collection-item-container`, collection.css, research/fan 2026-10-15): 230 px wide, at least 360 tall,
     `margin: 0 10px 15px 11px` with its children 9 px in, the 210 px art, the title 700 14/16 and "by artist" 12 px with 10 px under it, both in
     `.item-link`'s grey; the grid's `ol` runs 10 px past the wrapper on each side and the cards wrap in its width. */
  ccItemW: 230, ccMinH: 360, ccFontSize: 12, ccMargin: '0 10px 15px 11px', ccInset: 9, ccArt: 210, ccGridBleed: 10, ccArtistGap: 10,
  ccLink: '#505958', ccTitle: `700 14px/16px ${HOST_FONT}`, ccArtist: `400 12px/14px ${HOST_FONT}`, ccAction: `400 12px/16px ${HOST_FONT}`,
};
export const micro = { font: `500 11px/1.4 ${BP.ui}`, letterSpacing: '.5px', textTransform: 'uppercase' };
export const numeric = { font: `12px/1 ${BP.mono}`, fontVariantNumeric: 'tabular-nums' };
export const hatch = (a = '#e3e1dc', b = '#dcdad4') =>
  `repeating-linear-gradient(135deg,${a} 0 5px,${b} 5px 10px)`;
export const fmt = (s) => {
  if (!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60), r = Math.floor(s % 60);
  return `${m}:${r < 10 ? '0' : ''}${r}`;
};
/* Bandcamp hands prices back as a number plus a currency code. Whole amounts print
   without decimals so a row of cards does not turn into a column of ".00". (Pulled 2026-09-09.) */
export const SYMBOLS = { USD: '$', GBP: '\u00a3', EUR: '\u20ac', JPY: '\u00a5', AUD: '$', CAD: '$' };
export const fmtPrice = (n, currency = 'USD') => {
  if (n == null || !isFinite(n)) return '';
  if (n === 0) return 'free';
  const sym = SYMBOLS[currency] || '';
  const body = Number.isInteger(n) ? String(n) : n.toFixed(2);
  return sym ? sym + body : body + '\u2009' + currency;
};
/* The extension's older name for the same thing. */
export const money = fmtPrice;
