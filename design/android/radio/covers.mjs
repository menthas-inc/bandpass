// Covers: a contour map whose hill is the mark. 100-unit square; marks are drawn in a 24 box.
export const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const r2 = (n) => Math.round(n * 100) / 100, r1 = (n) => Math.round(n * 10) / 10;
// primitives: each gives svg and sample points
const L = (...p) => { const pts = []; for (let i = 0; i + 3 < p.length; i += 2) for (let t = 0; t <= 1; t += .1) pts.push([p[i] + (p[i + 2] - p[i]) * t, p[i + 1] + (p[i + 3] - p[i + 1]) * t]); let d = `M${r2(p[0])} ${r2(p[1])}`; for (let i = 2; i < p.length; i += 2) d += `L${r2(p[i])} ${r2(p[i + 1])}`; return { d, pts }; };
const C = (x, y, r) => ({ d: `M${r2(x - r)} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`, pts: Array.from({ length: 24 }, (_, i) => [x + r * Math.cos(i * .2618), y + r * Math.sin(i * .2618)]) });
const D = (x, y, r = 1.5) => ({ dot: [x, y, r], pts: [[x, y]] });
const F = (f, a, b, n = 28) => { const p = []; for (let i = 0; i <= n; i++) p.push(...f(a + (b - a) * i / n)); return L(...p); };
const A = (x, y, r, a, b, ry = r) => F((t) => [x + r * Math.cos(t * Math.PI / 180), y + ry * Math.sin(t * Math.PI / 180)], a, b, 20);
const R = (x, y, w, h) => L(x, y, x + w, y, x + w, y + h, x, y + h, x, y);
const B = (...p) => { const q = []; let [x0, y0] = p; for (let i = 2; i < p.length; i += 6) { const [a, b, c, d, e, f] = p.slice(i, i + 6); for (let t = 0; t <= 1.001; t += 1 / 12) { const u = 1 - t; q.push(u ** 3 * x0 + 3 * u * u * t * a + 3 * u * t * t * c + t ** 3 * e, u ** 3 * y0 + 3 * u * u * t * b + 3 * u * t * t * d + t ** 3 * f); } x0 = e; y0 = f; } return L(...q); };
const sine = (x0, x1, y, amp, cyc, ph = 0) => F((x) => [x, y + (typeof amp === 'function' ? amp(x) : amp) * Math.sin(ph + (x - x0) / (x1 - x0) * cyc * 2 * Math.PI)], x0, x1, 40);
const roof = (y = 0) => L(4, 12 + y, 12, 5 + y, 20, 12 + y), body = L(6.5, 10.2, 6.5, 19.5, 17.5, 19.5, 17.5, 10.2);
const spiral = F((t) => [12 + (1 + t * .42) * Math.cos(t), 12 + (1 + t * .42) * Math.sin(t)], 0, 17, 70);
const rot = (parts, deg) => parts.map((p) => ({ ...p, rot: deg }));
export const MARK = {
  'House': [roof(), body],
  'House/Deep house': [L(5, 9.5, 12, 3.8, 19, 9.5), L(7.2, 8, 7.2, 13.2), L(16.8, 8, 16.8, 13.2), sine(3.5, 20.5, 16, 1.1, 2), sine(5.5, 18.5, 20, 1.1, 1.5)],
  'House/Classic & Chicago': [roof(), body, L(10.2, 13, 10.2, 19.5), L(13.8, 13, 13.8, 19.5)],
  'House/Lo-fi & leftfield': rot([roof(), body, D(12, 15, 1.7)], -14),
  'House/Soulful & afro': [roof(), body, C(12, 14.6, 2.6)],
  'House/Melodic & progressive': [L(4, 9.5, 12, 3, 20, 9.5), L(4, 14.5, 12, 8, 20, 14.5), L(4, 19.5, 12, 13, 20, 19.5)],
  'House/Funky & tech house': [roof(), body, L(12, 11.5, 12, 19.5), L(6.5, 15, 17.5, 15)],
  'Minimal': [C(12, 9.5, 3.6), L(5, 18, 19, 18)],
  'Minimal/Rominimal': [D(4.8, 12, 1.7), C(12, 12, 3.1), D(19.2, 12, 1.7)],
  'Minimal/Minimal deep tech': [C(12, 8, 3.4), L(5, 15.5, 19, 15.5), L(8.5, 19.5, 15.5, 19.5)],
  'Minimal/Microhouse': [5.5, 12, 18.5].flatMap((y) => [5.5, 12, 18.5].map((x) => D(x, y, x === 12 && y === 12 ? 2.6 : 1.2))),
  'Minimal/Minimal techno': [L(8, 5, 8, 19), L(16, 5, 16, 19), D(12, 12, 1.6)],
  'Techno & electro': [L(5, 9, 5, 15), L(9.7, 4.5, 9.7, 19.5), L(14.3, 7.5, 14.3, 16.5), L(19, 10.5, 19, 13.5)],
  'Techno & electro/Hypnotic & deep': [C(12, 12, 8.2), C(12, 12, 4.6), D(12, 12, 1.5)],
  'Techno & electro/Dub techno': [L(4, 18, 9, 6), L(9.5, 18, 13.7, 8), L(14.5, 18, 17.8, 10), L(19, 18, 20.4, 14.6)],
  'Techno & electro/Hardgroove & tribal': [L(3.5, 15, 7, 8, 10.5, 15, 14, 8, 17.5, 15, 20.5, 9), L(5, 19.5, 19, 19.5)],
  'Techno & electro/Industrial & hard': [L(12, 3.5, 19.4, 7.8, 19.4, 16.2, 12, 20.5, 4.6, 16.2, 4.6, 7.8, 12, 3.5), C(12, 12, 3.2)],
  'Techno & electro/Detroit': [L(4, 19.5, 4, 11, 9.3, 7.5, 9.3, 11, 14.6, 7.5, 14.6, 11, 20, 7.5, 20, 19.5, 4, 19.5), L(6.2, 7, 6.2, 4)],
  'Techno & electro/Acid': [sine(3.5, 20.5, 10.5, 4.6, 1.5), D(6.2, 19, 1.5), D(12, 19, 1.5), D(17.8, 19, 1.5)],
  'Techno & electro/Electro': [L(13.5, 3.5, 6, 13.5, 11.6, 13.5, 10.2, 20.5, 18, 10, 12.4, 10, 13.5, 3.5)],
  'Techno & electro/Ghettotech': [R(6, 3.8, 12, 16.4), C(12, 14.6, 3.1), D(12, 7.8, 1.5)],
  'Techno & electro/EBM & new beat': [L(5, 5, 19, 19), L(19, 5, 5, 19), L(12, 3.5, 12, 7), L(12, 17, 12, 20.5)],
  'Disco & funk': [C(12, 13.2, 7), A(12, 13.2, 3, 0, 360, 7), L(5, 13.2, 19, 13.2), L(12, 2.8, 12, 6)],
  'Disco & funk/Italo & cosmic': [C(12, 12, 5), A(12, 12, 10, 20, 160, 3.2), A(12, 12, 10, 200, 340, 3.2).pts ? A(12, 12, 10, -22, 22, 3.2) : 0, A(12, 12, 10, 158, 202, 3.2)],
  'Disco & funk/Edits': [C(6.8, 17.4, 2.6), C(17.2, 17.4, 2.6), L(8.4, 15.2, 16.5, 4), L(15.6, 15.2, 7.5, 4)],
  'Disco & funk/Funk & boogie': [L(...Array.from({ length: 11 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 3.8 : 8.8; return [12 + r * Math.cos(a), 12.6 + r * Math.sin(a)]; }).flat())],
  'Trance & rave': [L(12, 19.5, 3.6, 8), L(12, 19.5, 8, 5), L(12, 19.5, 16, 5), L(12, 19.5, 20.4, 8)],
  'Trance & rave/Psytrance & psybient': [spiral],
  'Trance & rave/Old-school rave': [C(12, 12, 8.2), D(9.2, 9.6, 1.2), D(14.8, 9.6, 1.2), A(12, 12.4, 4.4, 15, 165)],
  'Trance & rave/Hardcore & gabber': [L(5, 5, 12, 10.5, 19, 5), L(5, 11, 12, 16.5, 19, 11), D(12, 20, 1.4)],
  'Jungle & D&B': [A(16.5, 16.5, 12.6, 178, 272), A(6.6, 6.6, 12.6, -2, 92), L(4.5, 19.5, 14, 10)],
  'Jungle & D&B/Drum & bass': [A(12, 8, 7.5, 0, 360, 2.8), L(4.5, 8, 4.5, 16), L(19.5, 8, 19.5, 16), A(12, 16, 7.5, 0, 180, 2.8)],
  'Bass & garage': [R(4.5, 4.5, 15, 15), C(12, 12, 4.3), D(12, 12, 1.4)],
  'Bass & garage/UK bass': [R(4.5, 4.5, 15, 15), C(12, 12, 4.3), D(12, 12, 1.4)],
  'Bass & garage/UK garage': [L(4, 19.5, 4, 8.5, 12, 4.2, 20, 8.5, 20, 19.5), L(7.8, 11.5, 16.2, 11.5), L(7.8, 15.5, 16.2, 15.5), L(7.8, 19.5, 16.2, 19.5)],
  'Bass & garage/Dubstep': [sine(3.5, 20.5, 12, (x) => 1.2 + (x - 3.5) * .42, 2.5)],
  'Club': [C(12, 12, 3.4), ...Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return L(12 + 6.2 * Math.cos(a), 12 + 6.2 * Math.sin(a), 12 + 9 * Math.cos(a), 12 + 9 * Math.sin(a)); })],
  'Club/Footwork & juke': [L(3.8, 19.5, 8, 19.5, 8, 14.8, 12.2, 14.8, 12.2, 10.1, 16.4, 10.1, 16.4, 5.4, 20.4, 5.4)],
  'Club/Ballroom & Jersey': [A(12, 18, 12.4, 208, 332), L(12, 18.5, 1.8, 12.6).d ? L(12, 18.5, 2.6, 12.4) : 0, L(12, 18.5, 7.6, 7), L(12, 18.5, 16.4, 7), L(12, 18.5, 21.4, 12.4)],
  'Club/Latin & African club': [C(9, 8.8, 5), L(12.8, 12.4, 19.5, 19.5), D(7.4, 8, .9), D(10.4, 7.2, .9), D(9.4, 10.8, .9)],
  'Chill': [A(12, 12.5, 5.4, 180, 360), L(3.5, 12.5, 20.5, 12.5), L(6.5, 16.2, 17.5, 16.2), L(9.5, 19.8, 14.5, 19.8)],
  'Chill/Lo-fi': [L(5, 9.5, 16, 9.5, 16, 15.5, 13.5, 19, 7.5, 19, 5, 15.5, 5, 9.5), A(16, 13, 3, -90, 90), L(8.6, 3.8, 8.6, 6.4), L(12.4, 3.8, 12.4, 6.4)],
  'Chill/Trip-hop': [A(12, 12, 8, 40, 290), A(16, 9.4, 6.6, 73, 233)],
  'Ambient': [L(7, 5.5, 14, 5.5), L(4, 9.8, 20, 9.8), L(6.5, 14.1, 17, 14.1), L(10, 18.4, 18.5, 18.4)],
  'Ambient/Drone': [L(3.5, 12, 20.5, 12), A(12, 12, 5, 200, 340), A(12, 12, 5, 20, 160)],
  'Ambient/Berlin school': [sine(3.5, 20.5, 6.5, 1.9, 2), sine(3.5, 20.5, 12, 1.9, 2, 1.2), sine(3.5, 20.5, 17.5, 1.9, 2, 2.4)],
  'Jazz & soul': [B(4.5, 5.2, 8, 3.4, 9.6, 4.6, 9.8, 8, 10, 11, 9.4, 14, 10.4, 16.8, 11.4, 20.6, 17, 20.8, 17.6, 15.6, 17.8, 13.4, 17.6, 11.4, 18.8, 8.6), L(15.6, 8.6, 21, 8.6), D(13.4, 8.4, 1.2), D(13.6, 12.2, 1.2)],
  'Jazz & soul/Soul & R&B': [F((t) => [12 + 8 * Math.pow(Math.sin(t), 3), 11.4 - (6.5 * Math.cos(t) - 2.5 * Math.cos(2 * t) - Math.cos(3 * t) - .5 * Math.cos(4 * t))], 0, 2 * Math.PI, 50)],
  'Jazz & soul/UK & new jazz': [D(7.3, 17.6, 2.5), D(17.3, 15.6, 2.5), L(9.4, 17.6, 9.4, 6.4, 19.4, 4.2, 19.4, 15.6), L(9.4, 10, 19.4, 7.8)],
  'Hip-hop & beats': [R(4, 4, 6.6, 6.6), R(13.4, 4, 6.6, 6.6), R(4, 13.4, 6.6, 6.6), D(16.7, 16.7, 3)],
  'Hip-hop & beats/Beat tapes': [R(3.5, 6, 17, 12.5), C(8.6, 12, 1.9), C(15.4, 12, 1.9), L(8.5, 18.5, 9.6, 16, 14.4, 16, 15.5, 18.5)],
  'Rock, indie & folk': [B(12, 20.6, 8.2, 18.6, 3.8, 11, 3.8, 7.6, 3.8, 4.6, 8, 3.8, 12, 3.8, 16, 3.8, 20.2, 4.6, 20.2, 7.6, 20.2, 11, 15.8, 18.6, 12, 20.6), D(12, 9.4, 1.6)],
  'Rock, indie & folk/Folk & Americana': [L(12, 3.5, 6, 11, 9, 11, 4.5, 16.6, 19.5, 16.6, 15, 11, 18, 11, 12, 3.5), L(12, 16.6, 12, 20.5)],
  'Synth & vapor': [A(12, 12, 8.2, 150, 390), L(4.4, 12.2, 19.6, 12.2), L(5.3, 16.1, 18.7, 16.1), L(8.4, 19.8, 15.6, 19.8)],
  'Synth & vapor/Games & chiptune': [L(4, 9.4, 4, 14.6, 9.4, 14.6, 9.4, 9.4, 4, 9.4).d ? L(7.4, 7.6, 7.4, 16.4) : 0, L(3, 12, 11.8, 12), D(16, 14.6, 1.7), D(20, 10.2, 1.7)],
  'Global & reggae': [C(12, 12, 8.4), A(12, 12, 3.8, 0, 360, 8.4), L(3.6, 12, 20.4, 12)],
  'Global & reggae/Dub & reggae': [D(5.6, 12, 1.9), A(5.6, 12, 5.4, -52, 52), A(5.6, 12, 10, -48, 48), A(5.6, 12, 14.6, -40, 40)],
  'Experimental': [C(9.4, 9.4, 5.4), R(9.6, 9.6, 10, 10)],
  'Trance & rave/Breakcore': [L(3, 12, 6.6, 12, 8.8, 5, 12, 19.5, 14.6, 7.5, 16.8, 14.5, 18, 12, 21, 12)],
  'Trance & rave/Breaks': [A(10.6, 10.8, 7.6, 130, 310), L(5.7, 16.6, 10.2, 12.8, 9.4, 9.6, 15.5, 5), A(13.6, 13.4, 7.6, -50, 130), L(8.7, 19.2, 13.2, 15.4, 12.4, 12.2, 18.5, 7.6)],
  'Trance & rave/Hard house & bounce': [L(3.5, 20, 20.5, 20), F((x) => [x, 17.4 - (x < 11 ? 11 : 6.5) * Math.abs(Math.sin(x < 11 ? Math.PI * (x + 3) / 14 : Math.PI * (x - 11) / 8))], 4, 18, 40), D(19, 16.4, 1.9)],
  'Jungle & D&B/Halftime': [L(8.6, 4, 15.4, 4, 18.8, 20, 5.2, 20, 8.6, 4), L(12, 16, 18.6, 7), L(6.2, 16, 17.8, 16)],
  'Bass & garage/Future bass': [L(7, 4.8, 17, 4.8, 20.8, 10, 12, 20.6, 3.2, 10, 7, 4.8), L(3.2, 10, 20.8, 10), L(12, 20.6, 8.4, 10, 12, 4.8, 15.6, 10, 12, 20.6)],
  'Bass & garage/Grime & bassline': [A(12, 7.2, 3.6, 180, 360), L(8.4, 7.2, 8.4, 11.4), L(15.6, 7.2, 15.6, 11.4), A(12, 11.4, 3.6, 0, 180), A(12, 11.4, 7, 0, 180), L(12, 18.4, 12, 21)],
  'Club/Edits & bootlegs': [L(9.4, 7.5, 3.5, 7.5, 3.5, 16.5, 7.6, 16.5), L(14.6, 16.5, 20.5, 16.5, 20.5, 7.5, 16.4, 7.5), L(14.6, 3.5, 9.4, 20.5)],
  'Club/Deconstructed': [L(3.5, 9.5, 3.5, 3.5, 9.5, 3.5), L(15.5, 5, 21, 5, 21, 10.5), L(19.5, 15, 19.5, 20.5, 14, 20.5), L(8.5, 19, 3, 19, 3, 13.5), L(12, 7.8, 16.2, 12, 12, 16.2, 7.8, 12, 12, 7.8)],
  'Club/Hyperpop': [B(11, 4, 11.6, 9.6, 13.4, 11.4, 19, 12.6, 13.4, 13.8, 11.6, 15.6, 11, 21, 10.4, 15.6, 8.6, 13.8, 3, 12.6, 8.6, 11.4, 10.4, 9.6, 11, 4), L(19, 3.4, 19, 7.8), L(16.8, 5.6, 21.2, 5.6)],
  'Chill/New age & fourth world': [B(12, 4.6, 7.6, 9, 7.6, 14.4, 12, 18.6, 16.4, 14.4, 16.4, 9, 12, 4.6), B(6.6, 9.4, 3.4, 9.6, 3, 10, 3, 10, 3.4, 15.6, 7, 18.6, 12, 18.6), B(17.4, 9.4, 20.6, 9.6, 21, 10, 21, 10, 20.6, 15.6, 17, 18.6, 12, 18.6)],
  'Ambient/Modern classical': [R(3.8, 5, 16.4, 14.2), L(9.3, 13, 9.3, 19.2), L(14.7, 13, 14.7, 19.2), R(7.8, 5, 3, 8), R(13.2, 5, 3, 8)],
  'Jazz & soul/Fusion & jazz-funk': [D(7.4, 9.6, 2), B(7.4, 9.6, 5.4, 3.4, 16.6, 1.8, 16.6, 9.4, 16.6, 14.8, 11.4, 18.4, 6, 20.6), D(20.2, 7, 1.3), D(20.2, 12, 1.3)],
  'Jazz & soul/Spiritual jazz': [B(3, 13, 7, 7, 17, 7, 21, 13, 17, 19, 7, 19, 3, 13), C(12, 13, 2.8), L(12, 2.8, 12, 5.4), L(5.6, 4.6, 6.9, 6.9), L(18.4, 4.6, 17.1, 6.9)],
  'Rock, indie & folk/Indie & dream pop': [B(7, 18.4, 2, 18.4, 1.8, 11.8, 6.8, 11.4, 7, 5.4, 14.8, 4.6, 16, 10.2, 22, 9.8, 22.2, 18.4, 17, 18.4), L(17, 18.4, 7, 18.4)],
  'Rock, indie & folk/Metal & punk': [B(12.4, 3, 13, 7.6, 18.8, 9.8, 18.8, 14.8, 18.8, 18.6, 15.8, 20.8, 12, 20.8, 8.2, 20.8, 5.2, 18.6, 5.2, 14.8, 5.2, 12, 7, 10.6, 7.8, 8.2, 8.8, 9.8, 9.8, 10.2, 10.6, 10, 11.8, 7.8, 11.4, 5.4, 12.4, 3)],
  'Global & reggae/World & archives': [R(3.6, 4.6, 16.8, 4.8), L(5.4, 9.4, 5.4, 19.6, 18.6, 19.6, 18.6, 9.4), L(9.6, 13.6, 14.4, 13.6)],
  'Global & reggae/Middle East & Asia': [R(5.8, 5.8, 12.4, 12.4), L(12, 3.2, 20.8, 12, 12, 20.8, 3.2, 12, 12, 3.2)],
  'Global & reggae/Latin America': [L(3, 19.5, 3, 15.6, 6.4, 15.6, 6.4, 11.7, 9.6, 11.7, 9.6, 7.8, 14.4, 7.8, 14.4, 11.7, 17.6, 11.7, 17.6, 15.6, 21, 15.6, 21, 19.5, 3, 19.5), D(12, 3.8, 1.5)],
  'Global & reggae/Africa': [A(12, 5.8, 6.8, 0, 360, 2.2), L(5.2, 5.8, 9.8, 13.6, 8, 20.2, 16, 20.2, 14.2, 13.6, 18.8, 5.8)],
  'Synth & vapor/Dark & cold wave': [0, 60, 120].flatMap((g) => rot([L(12, 3.2, 12, 20.8), L(9.6, 4.6, 12, 7, 14.4, 4.6), L(9.6, 19.4, 12, 17, 14.4, 19.4)], g)),
  'Synth & vapor/Synth-pop & synthwave': [L(3, 12, 21, 12), L(5.6, 12, 12, 4.4, 18.4, 12), L(12, 12, 12, 20.4), L(8.4, 12, 4.4, 20.4), L(15.6, 12, 19.6, 20.4), L(4.6, 16, 19.4, 16)],
  'Experimental/Electroacoustic': [C(12, 12, 8.6), C(12, 7.4, 1.9), C(8, 14.3, 1.9), C(16, 14.3, 1.9)],
  'Experimental/Noise & dark ambient': [L(...Array.from({ length: 23 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 11, r = i % 2 ? 4.6 : [9, 7.4, 8.8, 7.8, 9.2, 7.2, 8.6, 7.6, 9, 7.4, 8.8, 9][i / 2]; return [12 + r * Math.cos(a), 12 + r * Math.sin(a)]; }).flat())],
  'Experimental/IDM & braindance': [L(12, 3.6, 19.4, 7.8, 19.4, 16.2, 12, 20.4, 4.6, 16.2, 4.6, 7.8, 12, 3.6), L(4.6, 7.8, 12, 12, 19.4, 7.8), L(12, 12, 12, 20.4)],
};
// 16 hues round the wheel at one lightness and chroma, in the order the tree is drawn.
export const CATS = { Dance: ['House', 'Minimal', 'Techno & electro', 'Disco & funk', 'Trance & rave', 'Jungle & D&B', 'Bass & garage', 'Club'], Listening: ['Chill', 'Ambient', 'Jazz & soul', 'Hip-hop & beats', 'Rock, indie & folk', 'Global & reggae', 'Synth & vapor', 'Experimental'] };
export const HUE = { 'Rock, indie & folk': 10, House: 35, 'Jazz & soul': 60, 'Disco & funk': 85, 'Hip-hop & beats': 108, 'Jungle & D&B': 135, 'Global & reggae': 158, Chill: 180, 'Bass & garage': 200, Ambient: 222, Minimal: 245, 'Techno & electro': 270, Experimental: 292, Club: 313, 'Synth & vapor': 335, 'Trance & rave': 355 };
export const oklch = (l, c, h) => { const a = c * Math.cos(h * Math.PI / 180), b = c * Math.sin(h * Math.PI / 180); const x = (l + .3963377774 * a + .2158037573 * b) ** 3, y = (l - .1055613458 * a - .0638541728 * b) ** 3, z = (l - .0894841775 * a - 1.291485548 * b) ** 3;
  return '#' + [4.0767416621 * x - 3.3077115913 * y + .2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - .3413193965 * z, -.0041960863 * x - .7034186147 * y + 1.707614701 * z].map((v) => { v = Math.min(1, Math.max(0, v)); v = v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055; return Math.round(v * 255).toString(16).padStart(2, '0'); }).join(''); };
const S = 2.55, O = 50 - 12 * S;
const turn = ([x, y], deg) => { if (!deg) return [x, y]; const a = deg * Math.PI / 180, dx = x - 12, dy = y - 12; return [12 + dx * Math.cos(a) - dy * Math.sin(a), 12 + dx * Math.sin(a) + dy * Math.cos(a)]; };
function loops(f, n, level) { // closed iso-lines of f (padded low), chained
  const next = new Map(), key = (e) => e; const val = (i, j) => f[j * n + i];
  const pt = new Map(); const E = (i, j, v) => `${i},${j},${v}`;
  const edge = (i, j, v) => { const k = E(i, j, v); if (!pt.has(k)) { const a = val(i, j), b = v ? val(i, j + 1) : val(i + 1, j), t = (level - a) / (b - a); pt.set(k, v ? [i, j + t] : [i + t, j]); } return k; };
  const add = (a, b) => { (next.get(a) ?? next.set(a, []).get(a)).push(b); (next.get(b) ?? next.set(b, []).get(b)).push(a); };
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const c = (val(i, j) > level ? 8 : 0) | (val(i + 1, j) > level ? 4 : 0) | (val(i + 1, j + 1) > level ? 2 : 0) | (val(i, j + 1) > level ? 1 : 0); if (!c || c === 15) continue;
    const t = () => edge(i, j, 0), b = () => edge(i, j + 1, 0), l = () => edge(i, j, 1), r = () => edge(i + 1, j, 1);
    ({ 1: () => add(l(), b()), 14: () => add(l(), b()), 2: () => add(b(), r()), 13: () => add(b(), r()), 3: () => add(l(), r()), 12: () => add(l(), r()), 4: () => add(t(), r()), 11: () => add(t(), r()), 6: () => add(t(), b()), 9: () => add(t(), b()), 7: () => add(t(), l()), 8: () => add(t(), l()), 5: () => { add(t(), l()); add(b(), r()); }, 10: () => { add(t(), r()); add(l(), b()); } })[c](); }
  const out = [], seen = new Set();
  for (const s of next.keys()) { if (seen.has(s)) continue; const p = []; let c = s, from = null; while (c && !seen.has(c)) { seen.add(c); p.push(pt.get(c)); const [a, b] = next.get(c); const to = a !== from ? a : b; from = c; c = to; } if (p.length > 4) out.push(p); }
  return out;
}
const cache = new Map();
/** One cover. style: 'line' (one colour), 'hue' (sixteen colours), 'relief' (hue, with its heights filled). */
export function cover(id, mark, hue, style = 'relief', size = '100%', radius = 22) {
  const k = [id, mark, hue, style].join('|'); let inner = cache.get(k);
  const u = 'c' + String(id).replace(/\W/g, '') + style[0];
  if (!inner) {
    const r = rng(typeof id === 'number' ? id * 7919 : [...String(id)].reduce((a, c) => a * 31 + c.charCodeAt(0) | 0, 7)); const parts = (MARK[mark] ?? MARK[mark.split('/')[0]]).filter(Boolean);
    const pts = parts.flatMap((p) => p.pts.map((q) => { const [x, y] = turn(q, p.rot); return [O + x * S, O + y * S]; }));
    const hills = Array.from({ length: 4 }, () => { const a = r() * 6.283, d = 34 + r() * 34; return [50 + d * Math.cos(a), 50 + d * Math.sin(a), .7 + r() * .8, 15 + r() * 14]; });
    const p1 = r() * 6, p2 = r() * 6, step = 4, N = 27, n = N + 2, f = new Float32Array(n * n).fill(-9);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = i * step - 2, y = j * step - 2; let d = 1e9; for (const q of pts) d = Math.min(d, (q[0] - x) ** 2 + (q[1] - y) ** 2); d = Math.sqrt(d);
      let v = .16 * Math.sin(x * .05 + p1) * Math.cos(y * .045 + p2) + .1 * Math.sin((x + y) * .07 + p2); for (const h of hills) v += h[2] * h[3] ** 2 / ((x - h[0]) ** 2 + (y - h[1]) ** 2 + h[3] ** 2);
      const e = Math.max(0, d - 4.5); v = v * (1 - Math.exp(-((e / 17) ** 2))) + 1.75 * Math.exp(-e / 13); f[(j + 1) * n + i + 1] = v; }
    const h = style === 'line' ? 45 : hue + (r() - .5) * 18, one = style === 'line';
    const ground = one ? '#0a0b0d' : oklch(.185, .004, h), band = oklch(.68, .12, h), line = one ? '#F2B9A5' : oklch(.58, .008, h), ink = one ? '#F2B9A5' : oklch(.76, .014, h);
    let s = `<rect width="100" height="100" fill="${ground}"/>`;
    for (let l = 0; l < 13; l++) { const lv = .12 + l * .135; const ps = loops(f, n, lv); if (!ps.length) continue;
      const d = ps.map((p) => { const q = p.map(([a, b]) => [(a - 1) * step - 2, (b - 1) * step - 2]); const m = q.map((a, i) => { const b = q[(i + 1) % q.length]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }); return `M${r1(m.at(-1)[0])} ${r1(m.at(-1)[1])}` + q.map((a, i) => `Q${r1(a[0])} ${r1(a[1])} ${r1(m[i][0])} ${r1(m[i][1])}`).join('') + 'Z'; }).join('');
      const idx = l % 4 === 3; s += `<path d="${d}" fill="${style === 'relief' ? band : 'none'}" fill-opacity="${style === 'relief' ? .062 : 0}" fill-rule="evenodd" stroke="${line}" stroke-opacity="${idx ? .46 : .24}" stroke-width="${idx ? 1 : .8}"/>`; }
    s += `<g transform="translate(${O} ${O}) scale(${S})" fill="none" stroke="${ink}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">` + parts.map((p) => { const t = p.rot ? ` transform="rotate(${p.rot} 12 12)"` : ''; return p.dot ? `<circle cx="${p.dot[0]}" cy="${p.dot[1]}" r="${p.dot[2]}" fill="${ink}" stroke="none"${t}/>` : `<path d="${p.d}"${t}/>`; }).join('') + '</g>';
    cache.set(k, inner = s);
  }
  return `<svg aria-hidden="true" viewBox="0 0 100 100" style="display: block; width: ${size}; aspect-ratio: 1; border-radius: ${radius}px; flex: none; overflow: hidden">${inner}</svg>`;
}
