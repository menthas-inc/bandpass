// Critique-1 test 8: wall time of the CG iALS (models._cg_side's maths) in plain single-threaded JavaScript, the engine
// the offscreen worker runs, on a random graph of the extension's k10-core size. Edges are random, not real: the cost
// is O(nnz d + n d^2) a CG step whatever the pattern, so only the counts matter.
//   node research/r3/embed/rev/cg_bench.mjs <fans> <albums> <edges> [d] [epochs]
// shortcut: timing only, no parity with models.py; the port's parity check against split_rh stays a PoC step.
const [nu, ni, nnz, d = 256, epochs = 2] = process.argv.slice(2).map(Number);
const A0 = 0.01, LAM = 0.01, CG = 4;
let seed = 1; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
function csr(n, m, pairs) {   // pairs: [row, col] flattened
  const ptr = new Int32Array(n + 1); for (let e = 0; e < pairs.length; e += 2) ptr[pairs[e] + 1]++;
  for (let i = 0; i < n; i++) ptr[i + 1] += ptr[i];
  const idx = new Int32Array(pairs.length / 2), at = ptr.slice(0, n);
  for (let e = 0; e < pairs.length; e += 2) idx[at[pairs[e]]++] = pairs[e + 1];
  return { n, m, ptr, idx };
}
const pr = new Int32Array(2 * nnz), pt = new Int32Array(2 * nnz);
for (let e = 0; e < nnz; e++) { const u = Math.floor(rnd() * nu), i = Math.floor(rnd() * ni); pr[2 * e] = u; pr[2 * e + 1] = i; pt[2 * e] = i; pt[2 * e + 1] = u; }
const X = csr(nu, ni, pr), XT = csr(ni, nu, pt);
const randM = (n) => { const a = new Float32Array(n * d); for (let k = 0; k < a.length; k++) a[k] = (rnd() - 0.5) * 0.2 / Math.sqrt(d); return a; };

function cgSide(R, F, W, steps) {   // rows of R given the other side's factors F: (alpha0 F'F + reg I + sum f f') x = sum f
  const n = R.n, m = R.m, G = new Float32Array(d * d);
  for (let j = 0; j < m; j++) { const o = j * d; for (let a = 0; a < d; a++) { const fa = A0 * F[o + a]; if (fa === 0) continue; const ga = a * d; for (let b = 0; b < d; b++) G[ga + b] += fa * F[o + b]; } }
  const x = W.slice(), r = new Float32Array(n * d), p = new Float32Array(n * d), Ap = new Float32Array(n * d), rs = new Float64Array(n);
  const Av = (P, out) => {
    for (let u = 0; u < n; u++) {
      const o = u * d, reg = LAM * (R.ptr[u + 1] - R.ptr[u] + A0 * m);
      for (let a = 0; a < d; a++) { let s = reg * P[o + a]; const ga = a * d; for (let b = 0; b < d; b++) s += G[ga + b] * P[o + b]; out[o + a] = s; }
      for (let e = R.ptr[u]; e < R.ptr[u + 1]; e++) { const f = R.idx[e] * d; let dot = 0; for (let a = 0; a < d; a++) dot += P[o + a] * F[f + a]; for (let a = 0; a < d; a++) out[o + a] += dot * F[f + a]; }
    }
  };
  Av(x, Ap);
  for (let u = 0; u < n; u++) { const o = u * d; for (let a = 0; a < d; a++) r[o + a] = -Ap[o + a]; for (let e = R.ptr[u]; e < R.ptr[u + 1]; e++) { const f = R.idx[e] * d; for (let a = 0; a < d; a++) r[o + a] += F[f + a]; } }
  p.set(r); for (let u = 0; u < n; u++) { let s = 0; for (let a = 0; a < d; a++) s += r[u * d + a] ** 2; rs[u] = s; }
  for (let s = 0; s < steps; s++) {
    Av(p, Ap);
    for (let u = 0; u < n; u++) {
      const o = u * d; let pAp = 0; for (let a = 0; a < d; a++) pAp += p[o + a] * Ap[o + a];
      const al = rs[u] / Math.max(pAp, 1e-20); let rs2 = 0;
      for (let a = 0; a < d; a++) { x[o + a] += al * p[o + a]; r[o + a] -= al * Ap[o + a]; rs2 += r[o + a] ** 2; }
      const be = rs2 / Math.max(rs[u], 1e-20); for (let a = 0; a < d; a++) p[o + a] = r[o + a] + be * p[o + a]; rs[u] = rs2;
    }
  }
  return x;
}
let U = randM(nu), V = randM(ni);
const t0 = performance.now();
for (let ep = 0; ep < epochs; ep++) { U = cgSide(X, V, U, CG); V = cgSide(XT, U, V, CG); }
const te = (performance.now() - t0) / epochs;
const h = csr(1, ni, Int32Array.from({ length: 160 }, (_, k) => (k % 2 ? Math.floor(rnd() * ni) : 0)));
const t1 = performance.now(); cgSide(h, V, new Float32Array(d), 16); const tf = performance.now() - t1;
console.log(JSON.stringify({ fans: nu, albums: ni, edges: nnz, d, epoch_s: +(te / 1000).toFixed(1), sixteen_epochs_min: +(16 * te / 60000).toFixed(1), fold_in_ms: +tf.toFixed(0) }));
