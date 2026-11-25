// Two nights on one input, by their digests (ml/jobs/parity.py; spec 022 AC-12, AC-13): the server's own and the run's. One line
// for each thing compared, equal or not, with counts and ids; nothing here holds a title or a name, so nothing it says can.

/** With no tolerance measured, equal means equal. Recall's is the spec's, 0.15 points. */
const tol = (t) => ({ scores: t?.scores ?? 0, scenes: t?.scenes ?? 0, recall: t?.recall ?? 0.15 });
/** What differs, cut to a line's length: a digest is the bucket's word, and holds what it likes. */
const some = (list) => [...list.slice(0, 10).map((s) => s.slice(0, 160)), ...(list.length > 10 ? [`and ${list.length - 10} more`] : [])].join("; ");
const short = (x) => Number(x.toPrecision(2));
const both = (a, b, name, one) => [...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => (!(k in b) ? `${name}${k}: only the server's` : !(k in a) ? `${name}${k}: only the run's` : one(a[k], b[k], k))).filter(Boolean);

const table = (a, b, k) => (a.rows !== b.rows ? `${k}: ${a.rows} rows, ${b.rows} in the run's` : a.columns !== b.columns ? `${k}: columns differ` : a.hash !== b.hash ? `${k}: values differ (${a.rows} rows)` : "");

function list(a, b, fan, t) {
  const at = new Map(b.albums.map((x, i) => [x, i])); const same = a.albums.filter((x) => at.has(x)).length;
  const odd = Math.max(a.albums.length, b.albums.length) - same;
  if (odd) return `fan ${fan}: ${odd} albums are not the same`;
  const apart = a.albums.map((x, i) => Math.abs(a.scores[i] - b.scores[at.get(x)])).filter((d) => d > t.scores);
  let order = 0;
  for (let i = 0; i < a.albums.length; i++) for (let j = i + 1; j < a.albums.length; j++) if (at.get(a.albums[i]) > at.get(a.albums[j]) && !(Math.abs(a.scores[i] - a.scores[j]) < t.scores)) order++;
  const said = [apart.length && `${apart.length} scores past the tolerance, the largest ${short(Math.max(...apart))}`, order && `${order} pairs out of order`,
    [a.words !== b.words && "words differ", a.rest !== b.rest && "other fields differ", a.served !== b.served && `served ${b.served}`, a.as_of !== b.as_of && "as of another time"].filter(Boolean).join(", ")].filter(Boolean);
  return said.length ? `fan ${fan}: ${said.join("; ")}` : "";
}

function scenes(a, b, fan, t) {
  if (a.ids !== b.ids || a.n !== b.n || a.sample.length !== b.sample.length) return `fan ${fan}: not the same albums (${a.n} and ${b.n})`;
  if (a.values === b.values) return "";
  const apart = a.sample.map((v, i) => Math.abs(v - b.sample[i])).filter((d) => !(d <= t.scenes));
  return apart.length ? `fan ${fan}: past the tolerance by up to ${short(Math.max(...apart))} in ${apart.length} of ${a.sample.length} looked at` : "";
}

function training(a, b, t) {
  if (!b) return "not trained by the run yet";
  if (!a) return "not trained by the server";
  return some([...["release", "cutoff", "val_fans", "fans_sha"].filter((k) => a[k] !== b[k]).map((k) => `${k} ${a[k]} and ${b[k]}`),
    ...(typeof a.recall === "number" && typeof b.recall === "number" && Math.abs(a.recall - b.recall) <= t.recall + 1e-9 ? [] : [`recall ${a.recall} and ${b.recall}`])]);
}

const KINDS = { release: (a, b) => both(a, b, "", table), lists: (a, b, t) => both(a, b, "fan ", (x, y, f) => list(x, y, f, t)), scenes: (a, b, t) => both(a, b, "fan ", (x, y, f) => scenes(x, y, f, t)), index: (a, b) => both(a, b, "", table) };

/** `[{ line, equal, note }]`. A training's line only where one side trained. */
export function compare(own, run, tolerance) {
  const t = tol(tolerance); const missing = !own ? "no digest of the server's" : !run ? "no digest of the run's" : null;
  const line = (name, say) => {
    let note = missing;
    if (!note) try { note = say(); } catch (e) { note = `could not be compared (${e?.name ?? "error"})`; }
    return { line: name, equal: note === "", note };
  };
  const lines = Object.entries(KINDS).map(([name, f]) => line(name, () => {
    if (!own[name] || !run[name]) return own[name] ? "only the server's" : "only the run's";
    // A night that trained has lists of a newer model; the ones to compare are those it made before.
    if (name === "lists" && own.training && own.lists_from !== "before") return "the server's are of after its training";
    return some(f(own[name], run[name], t));
  }));
  return own?.training || run?.training ? [...lines, line("training", () => training(own.training, run.training, t))] : lines;
}
