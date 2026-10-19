// The fan graph's layout (the person's ask, 2026-10-18): ForceAtlas2 on the ten-nearest-fans graph itself, so linked
// fans pull together, clusters separate and hubs sit at their centres; then noverlap, so dots do not sit on each other.
// Starts from build.py's t-SNE positions. Rewrites x and y in data/graph/graph.json (atomically).
// Run: node ml/graph/layout.mjs   (after build.py; npm install in ml/graph once)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Graph from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";
import noverlap from "graphology-layout-noverlap";

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "graph", "graph.json");
const ITER = Number(process.env.FA2_ITER ?? 600);
// Only the stronger half of the links shape the layout: with every fan's ten nearest, the graph is one tangle (2026-10-18).
const KEEP = Number(process.env.FA2_KEEP ?? 0.5);
const t0 = Date.now(); const log = (...a) => console.log(`[${Math.round((Date.now() - t0) / 1000)}s]`, ...a);

const D = JSON.parse(fs.readFileSync(FILE, "utf8"));
const N = D.nodes, E = D.edges, n = N.x.length;
const cap = [...N.h].sort((a, b) => a - b)[Math.floor(n * 0.99)] || 1;
const g = new Graph({ type: "undirected" });
for (let i = 0; i < n; i++) g.addNode(i, { x: N.x[i], y: N.y[i], size: 1 + 6 * Math.pow(Math.min(1, N.h[i] / cap), 1.6) });
const wCut = [...E.w].sort((a, b) => a - b)[Math.floor(E.w.length * (1 - KEEP))];
for (let k = 0; k < E.a.length; k++) if (E.w[k] >= wCut) g.addEdge(E.a[k], E.b[k], { weight: Math.max(0.01, E.w[k]) });
log("graph", n, "nodes", g.size, "of", E.a.length, "edges");

forceAtlas2.assign(g, {
  iterations: ITER, getEdgeWeight: "weight",
  settings: { ...forceAtlas2.inferSettings(g), barnesHutOptimize: true, barnesHutTheta: 0.8, linLogMode: true, scalingRatio: 10, gravity: 0.05, slowDown: 2, edgeWeightInfluence: 1.5 },
});
log("forceatlas2", ITER, "iterations");
if (process.env.FA2_DUMP) fs.writeFileSync(process.env.FA2_DUMP, JSON.stringify(g.export()));
// Overlap removal at the scale of the layout: dots sized to a fraction of the typical neighbour distance, so it only
// separates dots that sit on each other and leaves the clusters' shape alone. A fine grid: 41k dots overflow the
// collision set of the default 20 x 20 grid.
const NOV = Number(process.env.NOV_SIZE ?? 0.2);
{ const xs = []; g.forEachNode((k, a) => xs.push(a.x)); xs.sort((a, b) => a - b); const span = xs[Math.floor(xs.length * 0.95)] - xs[Math.floor(xs.length * 0.05)];
  g.forEachNode((k, a) => g.setNodeAttribute(k, "size", a.size * NOV * span / 2000)); log("span", Math.round(span)); }
if (NOV > 0) noverlap.assign(g, { maxIterations: 60, settings: { margin: 0, ratio: 1.0, expansion: 1.02, gridSize: 400 } });
log("noverlap", NOV);

g.forEachNode((k, a) => { N.x[+k] = Math.round(a.x * 100) / 100; N.y[+k] = Math.round(a.y * 100) / 100; });
D.layout = { method: "forceatlas2 linlog on the stronger links + noverlap, from t-SNE", iterations: ITER, keep: KEEP, at: Date.now() };
fs.writeFileSync(FILE + ".tmp", JSON.stringify(D));
fs.renameSync(FILE + ".tmp", FILE);
log("written");
