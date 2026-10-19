// harness.ts
import { readFileSync, writeFileSync } from "node:fs";

// _learned.ts
var DAY = 864e5;
var TEST_PER_MILLE = 200;
var MAX_TRAIN = 1500;
var MAX_TEST = 600;
var MIN_PAGE = { albums: 8, labels: 4 };
var TARGET_SHARE = 0.2;
var MAX_TARGETS = 10;
var TRAIN_CANDIDATES = 400;
var SCORE_CANDIDATES = 1e3;
var SERVE_CANDIDATES = 3e3;
var PER_BAND = 30;
var NEIGHBOUR_BANDS = 100;
var PERSON_SHARE = 0.2;
var PERSON_WINDOW = 90 * DAY;
var WISH = 0.5;
var STEPS = 120;
var RATE = 0.05;
var L2 = 0.01;
var CLOSE = 3;
var TASTE_SHIFT = [0.5, 0, -0.5];
var SALT = 2654435769;
var FEATURES = {
  albums: ["walk", "pop", "social", "ownBand", "nbBand", "ownLabel", "nbLabel", "ownGenre", "nbGenre"],
  labels: ["walk", "pop", "social", "own", "ownGenre", "nbGenre"]
};
var PRIOR = { walk: 1, pop: -0.2, social: 0.3, own: 0.5, ownBand: 0.5, nbBand: 0.5, ownLabel: 0.3, nbLabel: 0.3, ownGenre: 0.2, nbGenre: 0.2 };
var scatter = (n) => Math.imul((n ^ SALT) >>> 0, 2654435761) >>> 0;
function entityOf(s2, kind) {
  const artAlbum = /* @__PURE__ */ new Map();
  for (const it of Object.values(s2.items)) if (it.type === "a" && it.artId) artAlbum.set(`${it.bandId}:${it.artId}`, it.key);
  const album = (k) => {
    if (k[0] === "a") return k;
    const it = s2.items[k];
    if (it?.albumId) return `a${it.albumId}`;
    if (it?.artId) {
      const a = artAlbum.get(`${it.bandId}:${it.artId}`);
      if (a) return a;
    }
    return k;
  };
  if (kind === "albums") return album;
  const fromBands = /* @__PURE__ */ new Map();
  for (const b of Object.values(s2.bands ?? {})) if (b.kind === "label") {
    for (const r of b.releases) if (!fromBands.has(r.key)) fromBands.set(r.key, b.id);
  }
  const labelOf = (k) => s2.items[k]?.labelId || s2.labels?.[k] || fromBands.get(k) || 0;
  return (k) => {
    const l = labelOf(k) || labelOf(album(k));
    return l ? `l${l}` : null;
  };
}
function buildGraph(s2, kind) {
  const ent = entityOf(s2, kind);
  const ents = [];
  const entIndex = /* @__PURE__ */ new Map();
  const band = [], label = [], genre = [], member = [], released = [];
  const genreVotes = [];
  const pop = [];
  const seenKey = /* @__PURE__ */ new Set();
  const labelOfKey = entityOf(s2, "labels");
  const at = (key) => {
    const e = ent(key);
    if (e === null) return null;
    let i = entIndex.get(e);
    if (i === void 0) {
      i = ents.length;
      entIndex.set(e, i);
      ents.push(e);
      band.push(0);
      label.push(0);
      genre.push(0);
      member.push(key);
      released.push(null);
      genreVotes.push(/* @__PURE__ */ new Map());
      pop.push(0);
    }
    if (!seenKey.has(key)) {
      seenKey.add(key);
      const it = s2.items[key];
      if (it) {
        if (!band[i]) band[i] = it.bandId;
        if (it.genreId) genreVotes[i].set(it.genreId, (genreVotes[i].get(it.genreId) ?? 0) + 1);
        if (it.releasedAt !== void 0 && (released[i] === null || it.releasedAt > released[i])) released[i] = it.releasedAt;
        if (it.type === "a" && ents[i] === key) member[i] = key;
      }
      const l = labelOfKey(key);
      if (l && !label[i]) label[i] = Number(l.slice(1));
      pop[i] += Math.max(it?.supporters ?? 0, s2.buyerCounts?.[key] ?? s2.buyers[key]?.length ?? 0);
    }
    return i;
  };
  for (const k of Object.keys(s2.items)) at(k);
  for (const b of Object.values(s2.bands ?? {})) for (const r of b.releases) {
    const i = at(r.key);
    if (i !== null && !band[i] && b.kind !== "label") band[i] = b.id;
    if (i !== null && r.releasedAt !== null && (released[i] === null || r.releasedAt > released[i])) released[i] = r.releasedAt;
  }
  const fanIds = [];
  const fanIndex = /* @__PURE__ */ new Map();
  const fanEnts = [];
  const pageLen = [];
  const pageMonth = [];
  const addFan = (id) => {
    let f = fanIndex.get(id);
    if (f === void 0) {
      f = fanIds.length;
      fanIndex.set(id, f);
      fanIds.push(id);
      fanEnts.push([]);
      pageLen.push(0);
      pageMonth.push([]);
    }
    return f;
  };
  const self = addFan(s2.fanId);
  const selfTime = /* @__PURE__ */ new Map();
  for (const k of s2.owned) {
    const i = at(k);
    if (i === null) continue;
    const t = s2.purchasedAt[k] ?? 0;
    const was = selfTime.get(i);
    selfTime.set(i, was === void 0 || was === null ? t : Math.min(was, t));
  }
  for (const k of s2.wished) {
    const i = at(k);
    if (i !== null && !selfTime.has(i)) selfTime.set(i, null);
  }
  fanEnts[self] = [...selfTime.keys()];
  for (const f of s2.fans) {
    if (f.fanId === s2.fanId) continue;
    const x = addFan(f.fanId);
    const seen = new Set(fanEnts[x]);
    for (const it of f.items) {
      const i = at(it.key);
      if (i === null || seen.has(i)) continue;
      seen.add(i);
      fanEnts[x].push(i);
      pageMonth[x].push(it.month);
    }
    pageLen[x] = fanEnts[x].length;
  }
  const listed = /* @__PURE__ */ new Map();
  for (const ids of Object.values(s2.buyers)) for (const id of ids) listed.set(id, (listed.get(id) ?? 0) + 1);
  const sets = /* @__PURE__ */ new Map();
  for (const [key, ids] of Object.entries(s2.buyers)) {
    const i = at(key);
    if (i === null) continue;
    for (const id of ids) {
      if (id === s2.fanId) continue;
      if (!fanIndex.has(id) && (listed.get(id) ?? 0) < 2) continue;
      const x = addFan(id);
      let set = sets.get(x);
      if (!set) {
        set = new Set(fanEnts[x]);
        sets.set(x, set);
      }
      if (!set.has(i)) {
        set.add(i);
        fanEnts[x].push(i);
      }
    }
  }
  for (const k of Object.keys(s2.buyers)) at(k);
  for (let i = 0; i < ents.length; i++) {
    let best = 0, n = 0;
    for (const [gid, c] of genreVotes[i]) if (c > n || c === n && gid < best) {
      best = gid;
      n = c;
    }
    genre[i] = best;
  }
  const entFans = ents.map(() => []);
  for (let f = 0; f < fanEnts.length; f++) for (const e of fanEnts[f]) entFans[e].push(f);
  const byBand = /* @__PURE__ */ new Map();
  if (kind === "albums") for (let e = 0; e < ents.length; e++) {
    const b = band[e];
    if (!b) continue;
    const list = byBand.get(b) ?? [];
    list.push(e);
    byBand.set(b, list);
  }
  return { kind, ents, entIndex, band, label, genre, pop: Float64Array.from(pop, (p) => Math.max(1, p)), member, released, fanIds, fanIndex, self, fanEnts, pageLen, pageMonth, entFans, selfTime, byBand };
}
var scratchFor = (g) => ({ p3: new Float64Array(g.ents.length), acc: new Float64Array(g.fanIds.length), last: null });
function walkFrom(g, hist, weights, self, exclude, scratch = scratchFor(g)) {
  const { p3, acc } = scratch;
  if (scratch.last) {
    for (const e of scratch.last.touched) p3[e] = 0;
    for (const f of scratch.last.fans) acc[f] = 0;
  }
  const fans = [], touched = [];
  const walk = { p3, acc, fans, touched };
  scratch.last = walk;
  let total = 0;
  for (let i = 0; i < hist.length; i++) total += weights?.[i] ?? 1;
  if (total <= 0) return walk;
  for (let i = 0; i < hist.length; i++) {
    const fs = g.entFans[hist[i]];
    let others = 0;
    for (const f of fs) if (f !== self) others++;
    if (!others) continue;
    const m = (weights?.[i] ?? 1) / (total * others);
    for (const f of fs) {
      if (f === self) continue;
      if (acc[f] === 0) fans.push(f);
      acc[f] += m;
    }
  }
  for (const f of fans) {
    const es = g.fanEnts[f];
    const step = acc[f] / es.length;
    for (const e of es) {
      if (p3[e] === 0) touched.push(e);
      p3[e] += step;
    }
  }
  if (exclude) for (const e of hist) p3[e] = 0;
  return walk;
}
function splitCases(g, kind, now2) {
  const train2 = [], test = [];
  for (let f = 0; f < g.fanIds.length; f++) {
    if (f === g.self || g.pageLen[f] < MIN_PAGE[kind]) continue;
    const page = g.fanEnts[f].slice(0, g.pageLen[f]);
    const k = Math.min(MAX_TARGETS, Math.ceil(TARGET_SHARE * page.length));
    const h = scatter(g.fanIds[f]);
    const c = { fan: f, history: page.slice(k), weights: null, targets: page.slice(0, k), weight: 1, h };
    (h % 1e3 < TEST_PER_MILLE ? test : train2).push(c);
  }
  const byHash = (a, b) => a.h - b.h || a.fan - b.fan;
  const strip = (c) => ({ fan: c.fan, history: c.history, weights: c.weights, targets: c.targets, weight: c.weight });
  const tr = train2.sort(byHash).slice(0, MAX_TRAIN).map(strip);
  const te = test.sort(byHash).slice(0, MAX_TEST).map(strip);
  const targets = [], history = [], weights = [];
  for (const [e, t] of g.selfTime) {
    if (t !== null && t >= now2 - PERSON_WINDOW) targets.push(e);
    else {
      history.push(e);
      weights.push(t === null ? WISH : 1);
    }
  }
  if (targets.length >= 3 && history.length >= 3) tr.push({ fan: g.self, history, weights, targets, weight: tr.length ? PERSON_SHARE / (1 - PERSON_SHARE) * tr.length : 1 });
  return { train: tr, test: te };
}
function followsOf(g, s2) {
  const m = /* @__PURE__ */ new Map();
  if (s2.followed.length) m.set(g.self, new Set(s2.followed));
  for (const [id, ids] of Object.entries(s2.follows ?? {})) {
    const f = g.fanIndex.get(Number(id));
    if (f !== void 0 && ids.length) m.set(f, new Set(ids));
  }
  return m;
}
var TRACE = { rows: [], trained: null };
function rowsFor(c, ...a) {
  const r = rowsFor0(c, ...a);
  TRACE.rows.push({ fan: a[0], size: a[3], ents: r.ents.slice(), x: Array.from(r.x) });
  return r;
}
function rowsFor0(c, fan, hist, weights, size, extra, exclude) {
  const { g } = c;
  const walk = walkFrom(g, hist, weights, fan, g.kind === "albums", c.scratch);
  const { p3 } = walk;
  const histSet = new Set(hist);
  const cnt = (attr) => {
    const m = /* @__PURE__ */ new Map();
    for (const e of hist) {
      const v = attr[e];
      if (v) m.set(v, (m.get(v) ?? 0) + 1);
    }
    return m;
  };
  const mass = (attr) => {
    const m = /* @__PURE__ */ new Map();
    for (const e of walk.touched) {
      const v = attr[e];
      if (v && p3[e] > 0) m.set(v, (m.get(v) ?? 0) + p3[e]);
    }
    return m;
  };
  const ownBand = cnt(g.band), ownLabel = cnt(g.label), ownGenre = cnt(g.genre);
  const nbBand = mass(g.band), nbLabel = mass(g.label), nbGenre = mass(g.genre);
  const pool = /* @__PURE__ */ new Set();
  for (const e of walk.touched) if (p3[e] > 0) pool.add(e);
  if (g.kind === "albums") {
    const bands = new Set(ownBand.keys());
    for (const [b] of [...nbBand].sort((a, b2) => b2[1] - a[1] || a[0] - b2[0]).slice(0, NEIGHBOUR_BANDS)) bands.add(b);
    for (const b of bands) for (const e of (g.byBand.get(b) ?? []).slice(0, PER_BAND)) pool.add(e);
    for (const e of hist) pool.delete(e);
  } else for (const e of hist) pool.add(e);
  if (exclude) for (const e of exclude) pool.delete(e);
  const raw = (e) => {
    const lg = (m, v, scale) => v ? Math.log1p(scale * (m.get(v) ?? 0)) : 0;
    const share = (m, v) => v && hist.length ? (m.get(v) ?? 0) / hist.length : 0;
    const walkF = Math.log1p(1e4 * p3[e]), popF = Math.log(g.pop[e]);
    return g.kind === "albums" ? [walkF, popF, 0, lg(ownBand, g.band[e], 1), lg(nbBand, g.band[e], 1e3), lg(ownLabel, g.label[e], 1), lg(nbLabel, g.label[e], 1e3), share(ownGenre, g.genre[e]), lg(nbGenre, g.genre[e], 1e3)] : [walkF, popF, 0, histSet.has(e) ? 1 : 0, share(ownGenre, g.genre[e]), lg(nbGenre, g.genre[e], 1e3)];
  };
  const scored = [...pool].map((e) => {
    const r = raw(e);
    let prior = 0;
    for (let k = 0; k < r.length; k++) if (k !== 1) prior += r[k];
    return { e, r, prior };
  });
  scored.sort((a, b) => b.prior - a.prior || a.e - b.e);
  const kept = scored.slice(0, size);
  const have = new Set(kept.map((x2) => x2.e));
  for (const e of extra) if (!have.has(e)) {
    kept.push({ e, r: raw(e), prior: 0 });
    have.add(e);
  }
  const mine = c.follows.get(fan);
  if (mine?.size) {
    const sf = /* @__PURE__ */ new Map();
    for (const id of mine) {
      const f = g.fanIndex.get(id);
      if (f !== void 0 && f !== fan) sf.set(f, (sf.get(f) ?? 0) + 1);
    }
    for (const [f, theirs] of c.follows) {
      if (f === fan) continue;
      let n = 0;
      for (const id of theirs) if (mine.has(id)) n++;
      if (n) sf.set(f, (sf.get(f) ?? 0) + n / Math.sqrt(mine.size * theirs.size));
    }
    for (const x2 of kept) {
      let t = 0;
      for (const f of g.entFans[x2.e]) if (f !== fan) t += sf.get(f) ?? 0;
      x2.r[2] = Math.log1p(t);
    }
  }
  const x = new Float64Array(kept.length * c.d);
  kept.forEach((k, i) => {
    for (let j = 0; j < c.d; j++) x[i * c.d + j] = k.r[j];
  });
  return { ents: kept.map((k) => k.e), x, walk };
}
function metrics(cases) {
  const r20 = [], r100 = [], nd = [], reach = [];
  for (const c of cases) {
    if (!c.targets.length) continue;
    const pos = new Map(c.ranked.map((k, i) => [k, i]));
    let h20 = 0, h100 = 0, hit = 0, dcg = 0, idcg = 0;
    for (const t of c.targets) {
      const p = pos.get(t);
      if (p === void 0) continue;
      hit++;
      if (p < 20) {
        h20++;
        dcg += 1 / Math.log2(p + 2);
      }
      if (p < 100) h100++;
    }
    for (let i = 0; i < Math.min(20, c.targets.length); i++) idcg += 1 / Math.log2(i + 2);
    r20.push(h20 / c.targets.length);
    r100.push(h100 / c.targets.length);
    nd.push(idcg ? dcg / idcg : 0);
    reach.push(hit / c.targets.length);
  }
  const n = r20.length;
  const mean = (a) => n ? a.reduce((x, y) => x + y, 0) / n : 0;
  const m20 = mean(r20);
  const sd = n > 1 ? Math.sqrt(r20.reduce((x, y) => x + (y - m20) ** 2, 0) / (n - 1)) : 0;
  return { cases: n, recall20: m20, recall100: mean(r100), ndcg20: mean(nd), se20: n ? sd / Math.sqrt(n) : 0, reached: mean(reach) };
}
var dot = (w, x, i, d) => {
  let t = 0;
  for (let j = 0; j < d; j++) t += w[j] * x[i * d + j];
  return t;
};
function train(cases, d, w0) {
  const mu = new Float64Array(d), sd = new Float64Array(d);
  let n = 0;
  for (const c of cases) {
    const m = c.rows.ents.length;
    n += m;
    for (let i = 0; i < m; i++) for (let j = 0; j < d; j++) mu[j] += c.rows.x[i * d + j];
  }
  for (let j = 0; j < d; j++) mu[j] = n ? mu[j] / n : 0;
  for (const c of cases) {
    const m = c.rows.ents.length;
    for (let i = 0; i < m; i++) for (let j = 0; j < d; j++) sd[j] += (c.rows.x[i * d + j] - mu[j]) ** 2;
  }
  for (let j = 0; j < d; j++) sd[j] = n > 1 && sd[j] > 0 ? Math.sqrt(sd[j] / (n - 1)) : 1;
  const zs = cases.map((c) => {
    const m = c.rows.ents.length;
    const z = new Float64Array(m * d);
    for (let i = 0; i < m; i++) for (let j = 0; j < d; j++) z[i * d + j] = (c.rows.x[i * d + j] - mu[j]) / sd[j];
    return z;
  });
  const w = Float64Array.from(w0);
  const m1 = new Float64Array(d), m2 = new Float64Array(d);
  const omega = cases.reduce((t, c) => t + c.weight, 0) || 1;
  const losses = [];
  for (let step = 1; step <= STEPS; step++) {
    const grad = new Float64Array(d);
    let loss = 0;
    for (let j = 0; j < d; j++) {
      grad[j] = 2 * L2 * (w[j] - w0[j]);
      loss += L2 * (w[j] - w0[j]) ** 2;
    }
    cases.forEach((c, ci) => {
      const z = zs[ci];
      const m = c.rows.ents.length;
      if (!m || !c.pos.length) return;
      const s2 = new Float64Array(m);
      let max = -Infinity;
      for (let i = 0; i < m; i++) {
        s2[i] = dot(w, z, i, d);
        if (s2[i] > max) max = s2[i];
      }
      let sum = 0;
      for (let i = 0; i < m; i++) sum += Math.exp(s2[i] - max);
      const lse = max + Math.log(sum);
      const k = c.weight / omega;
      let posMean = 0;
      for (const p of c.pos) posMean += s2[p];
      posMean /= c.pos.length;
      loss += k * (lse - posMean);
      for (let i = 0; i < m; i++) {
        const p = Math.exp(s2[i] - lse);
        for (let j = 0; j < d; j++) grad[j] += k * p * z[i * d + j];
      }
      for (const p of c.pos) for (let j = 0; j < d; j++) grad[j] -= k / c.pos.length * z[p * d + j];
    });
    losses.push(loss);
    for (let j = 0; j < d; j++) {
      m1[j] = 0.9 * m1[j] + 0.1 * grad[j];
      m2[j] = 0.999 * m2[j] + 1e-3 * grad[j] ** 2;
      w[j] -= RATE * (m1[j] / (1 - 0.9 ** step)) / (Math.sqrt(m2[j] / (1 - 0.999 ** step)) + 1e-8);
    }
  }
  return { w, mu, sd, losses };
}
function learn(s2, kind, o) {
  const g = o.graph ?? buildGraph(s2, kind);
  const names = FEATURES[kind];
  const d = names.length;
  const ctx = { g, s: s2, d, names, follows: followsOf(g, s2), scratch: scratchFor(g) };
  const w0 = Float64Array.from(names, (n) => PRIOR[n] ?? 0);
  const { train: trainCases, test } = splitCases(g, kind, o.now);
  const built = trainCases.map((c) => {
    const rows2 = rowsFor(ctx, c.fan, c.history, c.weights, TRAIN_CANDIDATES, c.targets, null);
    const at = new Map(rows2.ents.map((e, i) => [e, i]));
    return { rows: rows2, pos: c.targets.map((t2) => at.get(t2)).filter((i) => i !== void 0), weight: c.weight };
  });
  const t = TRACE.trained = built.length ? train(built, d, w0) : { w: w0, mu: new Float64Array(d), sd: new Float64Array(d).fill(1), losses: [] };
  const scoreRows = (rows2) => rows2.ents.map((_, i) => {
    let v = 0;
    for (let j = 0; j < d; j++) v += t.w[j] * ((rows2.x[i * d + j] - t.mu[j]) / t.sd[j]);
    return v;
  });
  const rank = (rows2) => {
    const sc = scoreRows(rows2);
    return rows2.ents.map((e, i) => ({ e, v: sc[i] })).sort((a, b) => b.v - a.v || a.e - b.e).map((x) => x.e);
  };
  let score = null;
  if (test.length && built.length) {
    const mine = new Set(g.fanEnts[g.self]);
    const results = test.map((c) => ({ ranked: rank(rowsFor(ctx, c.fan, c.history, null, SCORE_CANDIDATES, [], null)), targets: c.targets, close: g.fanEnts[c.fan].filter((e) => mine.has(e)).length >= CLOSE }));
    const close = results.filter((r) => r.close);
    const me = trainCases.find((c) => c.fan === g.self);
    score = {
      model: kind,
      test: metrics(results),
      close: close.length ? metrics(close) : null,
      person: me ? metrics([{ ranked: rank(rowsFor(ctx, me.fan, me.history, me.weights, SCORE_CANDIDATES, [], null)), targets: me.targets }]) : null,
      train: built.length,
      weights: names.map((name, j) => ({ name, w: Math.round(t.w[j] * 1e3) / 1e3 }))
    };
  }
  const window = o.seed === "all" ? null : (o.seed === "30d" ? 30 : 90) * DAY;
  const all = [...g.selfTime];
  const recentOwned = window === null ? [] : all.filter(([, at]) => at !== null && at >= o.now - window);
  const owned = recentOwned.length ? recentOwned : all.filter(([, at]) => at !== null);
  const hist = [...owned.map(([e]) => e), ...all.filter(([, at]) => at === null).map(([e]) => e)];
  const weights = [...owned.map(() => 1), ...all.filter(([, at]) => at === null).map(() => WISH)];
  const exclude = /* @__PURE__ */ new Set();
  if (kind === "albums") {
    for (const [e] of all) exclude.add(e);
    const fold = entityOf(s2, "albums");
    for (const k of s2.negatives.items) {
      const e = g.entIndex.get(fold(k) ?? k);
      if (e !== void 0) exclude.add(e);
    }
  }
  const rows = rowsFor(ctx, g.self, hist, weights, SERVE_CANDIDATES, [], exclude);
  const base = scoreRows(rows);
  const popAt = names.indexOf("pop");
  let order = rows.ents.map((e, i) => ({ e, v: base[i] + TASTE_SHIFT[o.taste] * rows.x[i * d + popAt], i }));
  if (window !== null) {
    const month = (() => {
      const dt = new Date(o.now - window);
      return dt.getUTCFullYear() * 100 + dt.getUTCMonth() + 1;
    })();
    const ok = /* @__PURE__ */ new Set();
    for (const f of rows.walk.fans) {
      const es = g.fanEnts[f];
      for (let k = 0; k < g.pageLen[f]; k++) {
        const m = g.pageMonth[f][k];
        if (m !== null && m !== void 0 && m >= month) ok.add(es[k]);
      }
    }
    order = order.filter((x) => ok.has(x.e) || g.released[x.e] !== null && g.released[x.e] >= o.now - window);
  }
  order.sort((a, b) => b.v - a.v || a.e - b.e);
  const reached = rows.walk.fans;
  const top = order.slice(0, 400);
  const want = new Set(top.map((x) => x.e));
  const wantBand = new Set(top.map((x) => g.band[x.e]));
  const wantLabel = new Set(top.map((x) => g.label[x.e]));
  const fansOn = /* @__PURE__ */ new Map(), fansBand = /* @__PURE__ */ new Map(), fansLabel = /* @__PURE__ */ new Map();
  for (const f of reached) {
    const bs = /* @__PURE__ */ new Set(), ls = /* @__PURE__ */ new Set();
    for (const e of g.fanEnts[f]) {
      if (want.has(e)) fansOn.set(e, (fansOn.get(e) ?? 0) + 1);
      const b = g.band[e], l = g.label[e];
      if (b && wantBand.has(b)) bs.add(b);
      if (l && wantLabel.has(l)) ls.add(l);
    }
    for (const b of bs) fansBand.set(b, (fansBand.get(b) ?? 0) + 1);
    for (const l of ls) fansLabel.set(l, (fansLabel.get(l) ?? 0) + 1);
  }
  const genreItems = /* @__PURE__ */ new Map();
  for (const e of hist) {
    const gg = g.genre[e];
    if (gg) genreItems.set(gg, (genreItems.get(gg) ?? 0) + 1);
  }
  const groups = { walk: "walk", social: "walk", own: "label", ownBand: "band", nbBand: "band", ownLabel: "label", nbLabel: "label", ownGenre: "tags", nbGenre: "tags" };
  const ranked = order.map((x) => {
    const sum = {};
    for (let j = 0; j < d; j++) {
      const form2 = groups[names[j]];
      if (!form2) continue;
      sum[form2] = (sum[form2] ?? 0) + t.w[j] * ((rows.x[x.i * d + j] - t.mu[j]) / t.sd[j]);
    }
    const form = Object.entries(sum).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "walk";
    const e = x.e;
    const why = form === "band" ? { form, fans: fansBand.get(g.band[e]) ?? 0 } : form === "label" ? { form, fans: kind === "labels" ? fansOn.get(e) ?? 0 : fansLabel.get(g.label[e]) ?? 0 } : form === "tags" ? { form, items: genreItems.get(g.genre[e]) ?? 0 } : { form: "walk", fans: fansOn.get(e) ?? 0 };
    return { key: g.ents[e], ent: e, score: x.v, member: g.member[e], band: g.band[e], label: g.label[e], why, fans: fansOn.get(e) ?? 0 };
  });
  return { ranked, score, losses: t.losses, graph: g, walk: rows.walk };
}

// harness.ts
var [inp, out] = process.argv.slice(2);
var { snapshot: s, now } = JSON.parse(readFileSync(inp, "utf8"));
var res = {};
for (const kind of ["albums", "labels"]) {
  TRACE.rows = [];
  TRACE.trained = null;
  const L = learn(s, kind, { now, taste: 1, seed: "all" });
  const g = L.graph;
  const name = (e) => g.ents[e];
  const sp = splitCases(g, kind, now);
  res[kind] = {
    ents: g.ents,
    pop: Array.from(g.pop),
    fanIds: g.fanIds,
    train: sp.train.map((c) => ({ fan: g.fanIds[c.fan], history: c.history.map(name), weights: c.weights, targets: c.targets.map(name), weight: c.weight })),
    rows: TRACE.rows.map((r) => ({ fan: g.fanIds[r.fan], size: r.size, ents: r.ents.map(name), x: r.x })),
    w: TRACE.trained ? Array.from(TRACE.trained.w) : null,
    mu: TRACE.trained ? Array.from(TRACE.trained.mu) : null,
    sd: TRACE.trained ? Array.from(TRACE.trained.sd) : null,
    losses: L.losses,
    ranked: L.ranked.map((r) => [r.key, r.score])
  };
}
writeFileSync(out, JSON.stringify(res));
