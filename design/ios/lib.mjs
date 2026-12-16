import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cover, HUE, oklch, rng } from '../android/radio/covers.mjs';
export { HUE };
const REPO = new URL('../../', import.meta.url).pathname, OUT = new URL('./project/', import.meta.url).pathname;
mkdirSync(OUT + 'art', { recursive: true });
export const out = (p, s) => writeFileSync(OUT + p, s);
const tok = JSON.parse(readFileSync(REPO + 'design/android/tide/tokens.json')).color;
export const T = { text: tok.text, muted: tok.textMuted, off: tok.textDisabled, accent: tok.accent, on: tok.onAccent, tint: tok.accentTint, s1: tok.surface1, s2: tok.surface2, sel: tok.surfaceSelected, line: tok.outline, sheet: tok.sheet.flat, base: tok.map.base, mark: '#EF9F27' };
export const MONO = "font-family:'IBM Plex Mono',monospace;";
// ---- icons: Tide's own, less their metadata; the few it lacks in the same stroke
const own = {
  gear: '<path d="M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0z M12 3v2.5M12 18.5v2.5M3 12h2.5M18.5 12h2.5M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
  share: '<path d="M12 14.5V3.5M8.4 7L12 3.4L15.6 7M8 10.5H5.5v10h13v-10H16"/>',
  home: '<path d="M4 11l8-6.5l8 6.5v8.5h-5.5v-5.5h-5v5.5H4z"/>', feed: '<path d="M4 5h5v5H4zM4 14h5v5H4zM12.5 6h7.5M12.5 9h5M12.5 15h7.5M12.5 18h5"/>',
  collection: '<path d="M5 4v16M9 4v16M13.2 4.6l5.4 15"/>', person: '<circle cx="12" cy="8" r="3.6"/><path d="M4.8 20c.6-4 3.4-6 7.2-6s6.600 2 7.200 6"/>',
};
export const icon = (n, s = 24, c = 'currentColor', st = '') => {
  if (own[n]) return `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" style="display:block;flex:none;${st}color:${c}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${own[n]}</svg>`;
  const raw = readFileSync(`${REPO}design/android/tide/icons/${n}.svg`, 'utf8').replace(/<metadata>[\s\S]*?<\/metadata>/, '').replace(/ xmlns:c2pa="[^"]*"/, '').replace(/ xmlns="[^"]*"/, '');
  return raw.replace(/ width="[^"]*" height="[^"]*"/, '').replace('<svg', `<svg aria-hidden="true" width="${s}" height="${s}" style="display:block;flex:none;${st}color:${c}"`).replace(/(<(?:path|circle|rect|line)\b[^>]*?)\/>/g, '$1/>').trim();
};
// ---- the contour map: TideMap.kt's field, contours and lens, one still frame
function bodies(seed) { const r = rng(seed * 101), b = []; for (let i = 0; i < 3; i++) { const a = i * 2.094 + r() * .9, d = .7 + r() * .6, v = .35 + r() * .35; b.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, vx: -Math.sin(a) * v, vy: Math.cos(a) * v, m: .7 + r() * .6 }); }
  const acc = () => b.map((p) => { let ax = -.15 * p.x, ay = -.15 * p.y; for (const q of b) if (q !== p) { const dx = q.x - p.x, dy = q.y - p.y, r2 = dx * dx + dy * dy + .08, f = q.m / (r2 * Math.sqrt(r2)); ax += dx * f; ay += dy * f; } return [ax, ay]; });
  for (let k = 0; k < 1400; k++) { const a = acc(); b.forEach((p, i) => { p.vx += a[i][0] * .002; p.vy += a[i][1] * .002; p.x += p.vx * .004; p.y += p.vy * .004; }); } return b; }
export function map(w, h, layout, tints, { vignette = true, strong = .45 } = {}) {
  const u = w / 150, gs = 2.5 * u, mg = 30 * u, nx = Math.ceil((w + 2 * mg) / gs) + 1, ny = Math.ceil((h + 2 * mg) / gs) + 1, t = 13, peaks = [];
  layout.forEach(([fx, fy, sz], s) => bodies([11, 29, 47][s]).forEach((p) => peaks.push([fx * w + p.x * sz * u, fy * h + p.y * sz * u, p.m, (sz * u * .8) ** 2])));
  const f = []; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const x = i * gs - mg, y = j * gs - mg, xu = x / u, yu = y / u; let v = .22 * Math.sin(xu * .031 + t * .07) * Math.cos(yu * .023 - t * .05) + .12 * Math.sin(xu * .05 + yu * .05 - t * .09); for (const [px, py, m, s2] of peaks) v += m * s2 / ((x - px) ** 2 + (y - py) ** 2 + s2); f.push(v); }
  const lens = (x, y) => { const dx = x - w / 2, dy = y - h / 2, s = Math.hypot(dx, dy) / w; if (!s) return [x, y]; let r = s; for (let k = 0; k < 3; k++) r -= (r + .27 * r ** 3 - s) / (1 + .81 * r * r); return [w / 2 + dx * r / s, h / 2 + dy * r / s]; };
  const d = ['', '']; for (let l = 0; l < 16; l++) { const L = -.25 + l * .16, segs = new Map();
    const P = (x, y) => { const [a, b] = lens(x, y); return a.toFixed(1) + ' ' + b.toFixed(1); };
    const add = (a, b) => { (segs.get(a) ?? segs.set(a, []).get(a)).push(b); (segs.get(b) ?? segs.set(b, []).get(b)).push(a); };
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = f[j * nx + i], b = f[j * nx + i + 1], c = f[(j + 1) * nx + i + 1], e = f[(j + 1) * nx + i], k = (a > L ? 8 : 0) | (b > L ? 4 : 0) | (c > L ? 2 : 0) | (e > L ? 1 : 0); if (!k || k === 15) continue; const x = i * gs - mg, y = j * gs - mg;
      const E = [() => P(x + gs * (L - a) / (b - a), y), () => P(x + gs, y + gs * (L - b) / (c - b)), () => P(x + gs * (L - e) / (c - e), y + gs), () => P(x, y + gs * (L - a) / (e - a))];
      const S = { 1: [3, 2], 14: [3, 2], 2: [2, 1], 13: [2, 1], 3: [3, 1], 12: [3, 1], 4: [0, 1], 11: [0, 1], 6: [0, 2], 9: [0, 2], 7: [0, 3], 8: [0, 3], 5: [0, 3, 2, 1], 10: [0, 1, 2, 3] }[k]; for (let q = 0; q < S.length; q += 2) add(E[S[q]](), E[S[q + 1]]()); }
    const seen = new Set(); for (const s of [...segs.keys()].sort((a, b) => segs.get(a).length - segs.get(b).length)) { if (seen.has(s)) continue; let c = s, o = 'M'; while (c && !seen.has(c)) { seen.add(c); o += (o === 'M' ? '' : 'L') + c; c = segs.get(c).find((n) => !seen.has(n)); } d[l % 5 ? 0 : 1] += o; } }
  const lines = (op) => tints.map((c, i) => `<g stroke="${c}" transform="translate(${w / 2 + (i - 1) * 3} ${h / 2 + (i - 1) * 2}) rotate(${(i - 1) * 1.3}) scale(${[.97, 1, 1.03][i]}) translate(${-w / 2} ${-h / 2})"><path d="${d[0]}" stroke-opacity="${.2 * op}"/><path d="${d[1]}" stroke-opacity="${.42 * op}"/></g>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><filter id="b" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="3.200"/></filter><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset=".16" stop-color="#000"/><stop offset=".32" stop-color="#fff"/><stop offset=".52" stop-color="#fff"/><stop offset=".7" stop-color="#000"/></linearGradient><mask id="m"><rect width="${w}" height="${h}" fill="url(#g)"/></mask><radialGradient id="v" cx=".5" cy=".5" r=".72"><stop offset=".3" stop-color="#05060c" stop-opacity="0"/><stop offset="1" stop-color="#05060c" stop-opacity=".8"/></radialGradient></defs><rect width="${w}" height="${h}" fill="${T.base}"/><g fill="none" stroke-width="1">${vignette ? `<g filter="url(#b)">${lines(1.5 * strong)}</g><g mask="url(#m)">${lines(strong)}</g>` : lines(strong * 1.5)}</g>${vignette ? `<rect width="${w}" height="${h}" fill="url(#v)"/>` : ''}</svg>`;
}
const MAIN = [[.3, .25, 34], [.68, .58, 46], [.38, .85, 26]], PLAYER = [[.5, .32, 48], [.75, .73, 30], [.25, .87, 22]];
out('map-main.svg', map(402, 874, MAIN, [190, 205, 220].map((h) => oklch(.66, .1, h))));
out('map-player.svg', map(402, 874, PLAYER, [190, 205, 220].map((h) => oklch(.68, .12, h)), { strong: .55 }));
out('map-still.svg', map(402, 874, MAIN, tok.map.lines));
out('map-radio.svg', map(170, 128, [[.4, .4, 40], [.8, .7, 50], [.2, .9, 30]], [T.accent, T.accent, T.accent], { vignette: false, strong: .7 }));
out('map-car.svg', map(800, 480, [[.2, .4, 30], [.7, .6, 40], [.5, .1, 20]], [190, 205, 220].map((h) => oklch(.6, .08, h)), { strong: .3 }));
// ---- stand-in album covers (Bandcamp's art goes here in the app)
export const ARTS = 18;
for (let n = 0; n < ARTS; n++) { const r = rng(n * 977 + 5), h = n === 0 ? 205 : r() * 360, a = oklch(.32, .07, h), b = oklch(.7, .11, h + 30), c = oklch(.86, .06, h + 60), k = n % 6; let s = '';
  if (k === 0) for (let i = 7; i > 0; i--) s += `<circle cx="${38 + i * 2}" cy="${66 - i * 2}" r="${i * 9}" fill="${i % 2 ? b : a}" fill-opacity=".8"/>`;
  if (k === 1) for (let i = 0; i < 9; i++) s += `<rect x="${i * 11.5}" y="${18 + r() * 40}" width="7" height="100" fill="${i % 3 ? b : c}"/>`;
  if (k === 2) s = `<rect y="52" width="100" height="48" fill="${b}"/><circle cx="50" cy="52" r="24" fill="${c}"/><rect y="52" width="100" height="48" fill="${a}" fill-opacity=".55"/>`;
  if (k === 3) for (let i = 0; i < 6; i++) s += `<path d="M0 ${20 + i * 14}Q25 ${6 + i * 14 + r() * 16} 50 ${20 + i * 14}T100 ${20 + i * 14}" fill="none" stroke="${i % 2 ? c : b}" stroke-width="4"/>`;
  if (k === 4) s = `<path d="M0 100L58 12L100 70V100Z" fill="${b}"/><path d="M30 100L74 40L100 78V100Z" fill="${c}" fill-opacity=".8"/>`;
  if (k === 5) for (let i = 0; i < 16; i++) s += `<circle cx="${14 + (i % 4) * 24}" cy="${14 + (i >> 2) * 24}" r="${3 + r() * 7}" fill="${i % 3 ? b : c}"/>`;
  out(`art/a${n}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${a}"/>${s}</svg>`); }
export const art = (n, s, r = 14, st = '') => `<img src="art/a${n % ARTS}.svg" alt="" style="display:block;flex:none;width:${s}px;height:${s}px;border-radius:${r}px;${st}">`;
const made = new Set();
export const radio = (id, mark, s, r = 18, st = '') => { const f = `art/r${id}.svg`; if (!made.has(f)) { made.add(f); out(f, cover(id, mark, HUE[mark.split('/')[0]], 'hue', '100%', 0).replace('<svg aria-hidden="true"', '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"')); } return `<img src="${f}" alt="" style="display:block;flex:none;width:${typeof s === 'number' ? s + 'px' : s};aspect-ratio:1;border-radius:${r}px;${st}">`; };
