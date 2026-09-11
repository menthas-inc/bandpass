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
  ochre: '#3D7A57', ochreLight: '#BFD9C8',
  passband: 'rgba(61,122,87,0.22)', passbandSoft: 'rgba(61,122,87,0.09)', hairline: 'rgba(61,122,87,0.38)', ruleOchre: 'rgba(61,122,87,0.16)',
};
let current = BP;
/** The accent in force for the root being rendered: BP, or BP with RECS over it. */
export const accent = () => current;
/** Set by a root component at the top of its render; null restores ochre. */
export function setAccent(a) { current = a ? { ...BP, ...a } : BP; }
/* The host's measured values (styles.css `--host-*`, bandcamp.com/<fan>/feed 2026-09-07), for UI drawn in
   the host's own idiom: the recommendations feed's story-shaped cards (2026-09-10 evening). */
export const HOST = {
  page: '#f0f0f0', card: '#ffffff', tagrow: '#fcfdfd', rule: '#e4e8e8', text: '#000000', cardText: '#50595a', title: '#333333', heading: '#3c5a65', link: '#0687f5', timestamp: '#cccccc', tagLabel: '#999999',
  font: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  storiesCol: 645, cardW: 595, cardPad: 15, cardGap: 15, art: 300, sidebar: 50,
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
