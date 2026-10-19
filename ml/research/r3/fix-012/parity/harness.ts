// node run_ts.mjs fixture.json out.json: learn() at albums and labels on the fixture, with its trace.
import { readFileSync, writeFileSync } from "node:fs";
import { learn, splitCases, TRACE } from "./_learned";
const [inp, out] = process.argv.slice(2);
const { snapshot: s, now } = JSON.parse(readFileSync(inp!, "utf8"));
const res: any = {};
for (const kind of ["albums", "labels"] as const) {
  TRACE.rows = []; TRACE.trained = null;
  const L = learn(s, kind, { now, taste: 1, seed: "all" });
  const g = L.graph;
  const name = (e: number) => g.ents[e];
  const sp = splitCases(g, kind, now);
  res[kind] = {
    ents: g.ents, pop: Array.from(g.pop), fanIds: g.fanIds,
    train: sp.train.map((c) => ({ fan: g.fanIds[c.fan], history: c.history.map(name), weights: c.weights, targets: c.targets.map(name), weight: c.weight })),
    rows: TRACE.rows.map((r: any) => ({ fan: g.fanIds[r.fan], size: r.size, ents: r.ents.map(name), x: r.x })),
    w: TRACE.trained ? Array.from(TRACE.trained.w) : null, mu: TRACE.trained ? Array.from(TRACE.trained.mu) : null, sd: TRACE.trained ? Array.from(TRACE.trained.sd) : null,
    losses: L.losses, ranked: L.ranked.map((r) => [r.key, r.score]),
  };
}
writeFileSync(out!, JSON.stringify(res));
