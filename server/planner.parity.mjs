// The parity check (spec 024 AC-18): this and ml/policies/ring1/parity.py build the same state, take in the same answers
// in three batches and print plan(st, 1000, now, LEVERS) after each, one pick a line. The two outputs are the same bytes:
//   node server/planner.parity.mjs > js.txt; python3 -B ml/policies/ring1/parity.py > py.txt; diff py.txt js.txt
// Between batches both do what the loop does with a cycle's picks (taken, sampled), and after the second an unask with
// every other pick's key still waiting. A copy of the real state takes the fixture's place by its path as the argument.
//   node server/planner.parity.mjs --write-fixture   writes server/__fixtures__/planner-parity.json again (synthetic ids only)
//   PLANNER=/path/to/a/copy.mjs node server/planner.parity.mjs   runs a changed copy, to see the diff fail
import fs from "node:fs";

const P = await import(process.env.PLANNER ?? "./planner.mjs");
const FIXTURE = new URL("./__fixtures__/planner-parity.json", import.meta.url);

// Python's json.dumps of a float: "9.0" for a whole one, an exponent of two digits below 1e-4. A pick's hash is always a
// float there; its reward is one for the uniform arm (a hash) and for a list (a rounded product), an int otherwise.
const pyFloat = (x) => Number.isInteger(x) ? `${x}.0` : Math.abs(x) < 1e-4 ? x.toExponential().replace(/e-(\d)$/, "e-0$1") : String(x);
const line = ([kind, key, page, reward, parent, hash]) =>
  `[${JSON.stringify(kind)}, ${JSON.stringify(key)}, ${page}, ${parent === "R1U" || kind === "list" ? pyFloat(reward) : reward}, ${JSON.stringify(parent)}, ${pyFloat(hash)}]`;

function fixture() {
  let seed = 20261202;
  const rnd = (n) => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 16) % n;   // an LCG: the same file every time
  const now = Date.UTC(2026, 11, 1, 12), date = (ms) => new Date(ms).toUTCString().slice(5);
  const LISTED = 900001, sample = [];
  for (let f = 5000; sample.length < 2; f++) if (P.hv("sample", f) < P.SAMPLE_FRAC) sample.push(f);
  const answers = [], more = new Map(), used = [];                            // fan -> the token its last page ended on, while it has more; deeper pages asked
  const items = (at, n) => Array.from({ length: n }, (_, j) => {
    const type = rnd(8) ? "a" : "t", id = type === "a" ? 1 + Math.min(rnd(60), rnd(60)) : 1 + rnd(10), when = at - rnd(400 * 86_400) * 1000;
    return { tralbum_type: type, tralbum_id: id, ...(rnd(10) ? { band_id: 7000 + id } : {}), token: `${Math.floor(when / 1000)}:${id}:${type}::`,
      ...(rnd(40) ? { purchased: rnd(50) ? date(when) : "not a date" } : {}), also_collected_count: rnd(12) ? rnd(3) ? rnd(300) : 400 + rnd(3000) : null,
      ...(j === 3 && !rnd(30) ? { tralbum_type: undefined } : {}) };
  });
  const page = (fan, at, deep, n, moreAvailable) => {
    const its = items(at, n), tok = more.get(fan);
    if (moreAvailable && n) more.set(fan, its.at(-1).token); else more.delete(fan);
    return { endpoint: "collection_items", params: { fan_id: fan, ...(deep ? { older_than_token: tok } : {}) }, fetched_at: at, outcome: "ok", body: { items: its, more_available: moreAvailable } };
  };
  let next = 1000;
  for (let i = 1; i <= 600; i++) {
    const at = now - (601 - i) * 60_000;
    let a;
    if (i === 20 || i === 21) a = page(sample[i - 20], at, false, 20, true);                     // the sampled fans' first pages
    else if (i > 21 && i <= 31 || i === 250) a = page(sample[0], at, true, 20, true);            // one read past depth_max: the sample alone asks for more
    else if (i === 450) a = { endpoint: "wishlist_items", params: { fan_id: LISTED }, fetched_at: at, outcome: "ok", body: { items: [{ tralbum_type: "a", tralbum_id: 4 }, { tralbum_type: "t", tralbum_id: 2 }, { tralbum_type: "a" }] } };
    else if (i === 460) a = page(LISTED, at, false, 12, false);
    else if ([41, 43, 47, 49, 53].includes(i)) {          // five holders of two items no page else names: a list reward on an exact half
      a = page(next++, at, false, 3, false);              // (5 x 500 / 4000 = 0.625, which Python rounds to 0.62), and an item with no type ("None98")
      a.body.items.push({ tralbum_type: "a", tralbum_id: 99, also_collected_count: 4000 }, { tralbum_id: 98, also_collected_count: 10 });
    }
    else if (i % 6 === 0) {
      const own = rnd(3) === 0, type = own && !rnd(4) ? "t" : "a", id = type === "t" ? 1 + rnd(2) : own ? 1 + rnd(4) : 5 + rnd(30), later = rnd(3) === 0;
      const fans = Array.from({ length: 6 + rnd(10) }, () => ({ fan_id: rnd(15) ? 1000 + rnd(700) : 0 }));
      a = { endpoint: "collectors", params: { tralbum_type: type, tralbum_id: id, ...(later ? { token: "l0" } : {}) }, fetched_at: at, outcome: rnd(25) ? "ok" : "server", body: rnd(40) ? { [later ? "results" : "thumbs"]: fans } : null };
    } else if (i % 6 === 4 && i > 60) {
      const fans = [...more.keys()].filter((f) => f !== sample[0]), fan = fans[rnd(fans.length)];
      if (rnd(8)) { a = page(fan, at, true, rnd(10) ? 5 + rnd(16) : 0, rnd(4) > 0); used.push(a.params); }       // now and then an empty page
      else a = { ...page(fan, at, true, 4, true), params: used[rnd(used.length)] };                               // a deeper page asked a second time
    } else if (i % 6 === 5 && i % 4 === 1) {
      a = { endpoint: "tralbum_details", params: { band_id: 7000, tralbum_type: "a", tralbum_id: 1 + rnd(25) }, fetched_at: at, outcome: ["ok", "client", "server"][rnd(3)], body: null };
    } else if (rnd(12) === 0 && next > 1010) a = page(1000 + rnd(next - 1000), at, false, 5 + rnd(16), rnd(2) > 0);   // a first page read again
    else {
      const old = rnd(3) ? at - (31 + rnd(200)) * P.DAY_MS : at;                                  // most were read long ago: refresh has work
      a = page(next++, old, false, rnd(25) ? 1 + rnd(20) : 0, rnd(5) > 1);
      if (!rnd(30)) a.outcome = "server";
      if (!rnd(30)) a.body = null;
    }
    answers.push({ id: i, ...a });
  }
  return { now, state: { own: ["a1", "a2", "a3", "t1"], person: [LISTED] }, answers };   // one listed fan: Python knows one person
}

if (process.argv[2] === "--write-fixture") {
  fs.mkdirSync(new URL("./", FIXTURE), { recursive: true });
  fs.writeFileSync(FIXTURE, JSON.stringify(fixture()) + "\n");
} else {
  const fx = JSON.parse(fs.readFileSync(process.argv[2] ?? FIXTURE, "utf8"));
  const st = P.empty(); st.own = new Set(fx.state.own); st.person = new Set(fx.state.person); st.ring1 = P.ring1Of(st);
  const out = [], size = Math.ceil(fx.answers.length / 3);
  for (let b = 0; b < 3; b++) {
    const lost = fx.answers.slice(b * size, (b + 1) * size).filter((a) => !P.ingest(st, a)).length;
    const picks = P.plan(st, 1000, fx.now, P.LEVERS);
    out.push(`# batch ${b + 1}: last_id ${st.last_id}, lost ${lost}, picks ${picks.length}`, ...picks.map(line));
    for (const p of picks) st.taken.add(P.tkey(p[0], p[1], p[2]));
    st.sampled = (st.sampled ?? 0) + picks.filter((p) => p[4] === "S").length;
    if (b === 1) P.unask(st, new Set(picks.filter((_, i) => i % 2 === 0).map((p) => p[1])));
  }
  process.stdout.write(out.join("\n") + "\n");
}
