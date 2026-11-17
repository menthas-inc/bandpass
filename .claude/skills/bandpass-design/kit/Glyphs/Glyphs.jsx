import { BP } from '../theme.js';

const box = (w, h) => ({ display: 'block', width: w, height: h, flexShrink: 0 });

export function IconMark({ size = 14, fill = BP.ochre, style }) {
  return <svg style={{ ...box(size, size), ...(style || {}) }} viewBox="0 0 16 16" aria-hidden="true"><polygon points="1,13 4,4 12,4 15,13" fill={fill}></polygon></svg>;
}
export function IconPrev({ size = 13 }) {
  return <svg style={box(size, size * 11 / 13)} viewBox="0 0 13 11" fill="currentColor" aria-hidden="true"><polygon points="12,0 4,5.5 12,11"></polygon><rect x="0" y="0" width="2.4" height="11"></rect></svg>;
}
export function IconNext({ size = 13 }) {
  return <svg style={box(size, size * 11 / 13)} viewBox="0 0 13 11" fill="currentColor" aria-hidden="true"><polygon points="1,0 9,5.5 1,11"></polygon><rect x="10.6" y="0" width="2.4" height="11"></rect></svg>;
}
export function IconPlay({ size = 12 }) {
  return <svg style={box(size, size * 14 / 12)} viewBox="0 0 12 14" fill="currentColor" aria-hidden="true"><polygon points="0,0 12,7 0,14"></polygon></svg>;
}
export function IconPause({ size = 12 }) {
  return <svg style={box(size, size * 14 / 12)} viewBox="0 0 12 14" fill="currentColor" aria-hidden="true"><rect x="0" y="0" width="4" height="14"></rect><rect x="8" y="0" width="4" height="14"></rect></svg>;
}
export function IconHeart({ size = 16, filled = false }) {
  return <svg style={box(size, size * 22 / 24)} viewBox="0 0 24 22" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M12 20.5 3.2 11.7A5 5 0 0 1 10.3 4.6L12 6.3l1.7-1.7a5 5 0 0 1 7.1 7.1z"></path></svg>;
}
export function IconExternal({ size = 15 }) {
  return <svg style={box(size, size)} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M6 2H2v10h10V8"></path><path d="M9 1h4v4M13 1 7.5 6.5"></path></svg>;
}
export function IconClose({ size = 11 }) {
  return <svg style={box(size, size)} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11"></path></svg>;
}
/* A dollar sign in a ring: the cart (2026-09-08). Filled ring when the item is in the cart. */
export function IconCart({ size = 16, filled = false }) {
  return <svg style={box(size, size)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="8" cy="8" r="6.8" fill={filled ? 'currentColor' : 'none'}></circle><path d="M8 3.6v8.8M10.2 6.1c0-1-1-1.6-2.2-1.6s-2.2.6-2.2 1.5c0 2.2 4.4 1 4.4 3.2 0 .9-1 1.6-2.2 1.6s-2.2-.7-2.2-1.6" stroke={filled ? BP.ink : 'currentColor'} strokeLinecap="round"></path></svg>;
}
/* A person and a plus: follow (2026-09-08). Filled when following. */
export function IconFollow({ size = 16, filled = false }) {
  return <svg style={box(size, size)} viewBox="0 0 16 16" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="6.5" cy="5" r="2.6"></circle><path d="M1.5 14c0-2.8 2.2-4.6 5-4.6s5 1.8 5 4.6" strokeLinecap="round"></path><path d="M13 3.5v5M10.5 6h5" fill="none" strokeLinecap="round"></path></svg>;
}
/* A speaker: the volume column's button (2026-09-09). `muted` draws the cross instead of the waves. */
export function IconSpeaker({ size = 16, muted = false }) {
  return <svg style={box(size, size)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M2 6h2.5L8 3v10l-3.5-3H2z" fill="currentColor" stroke="none"></path>{muted ? <path d="M10.5 6l4 4M14.5 6l-4 4" strokeLinecap="round"></path> : <path d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6 6 0 0 1 0 9" strokeLinecap="round"></path>}</svg>;
}
/* A record: an album among a fan's purchases (2026-09-15). Announced as "Album"; the row's own label carries the title. */
export function IconAlbum({ size = 12 }) {
  return <svg style={box(size, size)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" role="img" aria-label="Album"><circle cx="8" cy="8" r="6.5" /><circle cx="8" cy="8" r="1.6" fill="currentColor" stroke="none" /></svg>;
}
/* You own this (2026-09-15 night): a check in a circle, the album glyph's frame, on a row of someone else's purchases. */
export function IconOwned({ size = 12 }) {
  return <svg style={box(size, size)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" role="img" aria-label="You own this"><circle cx="8" cy="8" r="6.5" /><path d="M5 8.2l2 2 4-4.2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
/* Headphones with a check between the cups: the person has heard this release (011, 2026-10-14; the person: a bare headphone reads as "playing now").
   Not the owned check in a circle, not a play triangle; decorative, the chip carries the name. */
/* `check={false}` (2026-11-17): the bare headphones, the not-yet-heard state of the heard chip. */
export function IconHeadphones({ size = 12, check = true }) {
  return <svg style={box(size, size)} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2.6 10.5V8.2a5.4 5.4 0 0 1 10.8 0v2.3" strokeLinecap="round" /><rect x="1.6" y="9.2" width="3.2" height="5" fill="currentColor" stroke="none" /><rect x="11.2" y="9.2" width="3.2" height="5" fill="currentColor" stroke="none" />{check ? <path data-part="check" d="M6 11.6l1.5 1.5L10.1 10.2" strokeLinecap="round" strokeLinejoin="round" /> : null}</svg>;
}
export function Glyphs() { return null; }
