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
export function Glyphs() { return null; }
