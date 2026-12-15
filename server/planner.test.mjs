// The crawl's planner (spec 024 AC-18, AC-21, AC-23): ml/policies/ring1/run.py's selfcheck(), case for case, on the port.
// Run: node --test server/planner.test.mjs
// Not ported, because what they test is not ported: seed_rates (st6), seed_details (stb's seed; its unask is here),
// bootstrap from a snapshot (the scan-equals-ingest loop over every cut, the pickle round trip, the snapshot whose bodies
// are gone) and new_own (the export; its effect is written out by hand where a later assertion needs it).
// Python's expected values (hv, round) were printed by python3 3.14 on 2026-12-02 and pasted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { empty, ring1Of, ingestPage, rateOf, unask, ingest, plan, jobOf, userPicks, ownItem, noteList, hv, round, tkey, LEVERS, SERVING, DETAILS_MIN, DEPTH_SHARE, DAY_MS, PRIORITY, REQUESTER } from "./planner.mjs";

const T13 = 10 ** 13;
const pg = (pages, token, more, first_at, rate) => ({ pages, token, more, first_at, deep_tokens: new Set(), ...(rate == null ? {} : { rate }) });
const count = (xs) => { const m = {}; for (const x of xs) m[x] = (m[x] ?? 0) + 1; return m; };
const range = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
const desc = (xs) => [...xs].sort((a, b) => b - a), asc = (xs) => [...xs].sort((a, b) => a - b);
const k3 = (o) => tkey(o[0], o[1], o[2]);
const take = (st, out) => { for (const o of out) st.taken.add(k3(o)); };
const gmt = (days) => new Date((10 ** 9 - days * 86_400) * 1000).toUTCString().slice(5);   // "09 Sep 2001 01:46:40 GMT"

test("hv is Python's md5 hash of the parts, the policy's name first", () => {
  for (const [parts, want] of [[["ring1", 20], 0.8138849119435747], [["arm", 21], 0.9302711382061126], [["page", 13], 0.19042501198685713],
    [["depth", 4, 1], 0.9534757584298958], [["sample", 1234567890], 0.9211264793847178]]) assert.equal(hv(...parts), want);
});

test("round is Python's: half to even on the float's exact value", () => {
  for (const [x, n, want] of [[0.125, 2, 0.12], [0.375, 2, 0.38], [2.5, 0, 2], [3.5, 0, 4], [0.5, 0, 0], [1.5, 0, 2], [1.005, 2, 1.0], [2.675, 2, 2.67],
    [0.1234565, 6, 0.123456], [5e-07, 6, 0.0], [1.5e-07, 7, 1e-07], [123456.7890125, 6, 123456.789012], [0.045, 2, 0.04], [5e-09, 8, 1e-08],
    [1.5e-08, 8, 1e-08], [2.5e-08, 8, 2e-08], [0.999999995, 8, 1.0], [87.5, 0, 88], [-2.5, 0, -2], [-0.125, 2, -0.12], [4.35, 1, 4.3], [9.0, 2, 9.0],
    [0.30000000000000004, 8, 0.3], [62.5, 0, 62], [0.28500000000000003, 2, 0.29]]) assert.equal(round(x, n), want, `round(${x}, ${n})`);
});

test("the arms take turns, depth has its share, lists refill a thin frontier, nothing is asked twice", () => {
  const st = empty();
  st.paged = new Map([[4, pg(1, "t4", true, T13)], [1, pg(1, "t1", true, 0, 0.1)], [2, pg(3, "t2", true, T13)], [3, pg(1, "t3", false, T13)]]);
  st.appear = new Map([[10, 5], [11, 3], [12, 2], [13, 9], [22, 4]]);
  st.ring1 = new Map([[20, 1], [21, 2], [22, 3], [23, 1], [24, 5], [25, 1], [1, 1], [4, 7]]);
  st.holders = new Map([["a1", 9], ["a2", 2]]); st.supporters = new Map([["a1", 100]]);
  const r1o = plan(st, 14, T13, { ...LEVERS, arms: { R1O: 1 } }).filter((o) => o[0] === "page");
  assert.equal(r1o[0][1], 24);                                  // K8 default: whole ring-1 frame, most lists first
  assert.deepEqual(r1o.map((o) => o[4]), [...Array(6).fill("R1O"), ...Array(4).fill("R2")]);
  assert.deepEqual(r1o.slice(0, 6).map((o) => o[3]), desc(r1o.slice(0, 6).map((o) => o[3])));
  const out = plan(st, 16, T13);
  const kinds = out.map((o) => o[0]);
  const pages = out.filter((o) => o[0] === "page");
  const by = (a) => pages.filter((o) => o[4] === a);
  assert.deepEqual(asc([...by("R1U"), ...by("R1O")].map((o) => o[1])), [20, 21, 22, 23, 24, 25]);   // 1 is paged; ring-1 arms disjoint
  assert.ok(by("R1U").length && by("R1O").length);
  assert.deepEqual(by("R2").map((o) => o[1]), [13, 10, 11, 12]);                                   // reward order, down to MIN_LISTS; 22 is ring 1
  assert.deepEqual(by("R1O").map((o) => o[3]), desc(by("R1O").map((o) => o[3])));
  assert.deepEqual(by("R1U").map((o) => o[3]), asc(by("R1U").map((o) => o[3])));
  assert.deepEqual(pages.slice(0, 3).map((o) => o[4]).sort(), ["R1O", "R1U", "R2"]);               // one turn each
  assert.ok(out.some((o) => k3(o) === tkey("list", "a1", 0)) && !out.some((o) => o[1] === "a2"));  // thin frontier: lists refill
  assert.ok(out.some((o) => k3(o) === tkey("refresh", 1, 0)));                                     // stale first page
  const dp = out.filter((o) => o[0] === "depth");
  assert.deepEqual(dp.slice(0, 3).map((o) => o[1]), [4, 1, 2]);                                    // most named first; 3 has no more pages
  assert.equal(dp[0][3], 7); assert.equal(out[0][0], "depth");
  assert.equal(kinds.filter((k) => k === "depth").length, Math.min(3, round(DEPTH_SHARE * 16)));
  for (const o of out) assert.equal(o.length, 6);
  take(st, out);
  assert.deepEqual(plan(st, 10, T13).filter((o) => st.taken.has(k3(o))), []);                      // never asks twice
  assert.deepEqual(plan(st, 14, T13, { ...LEVERS, refresh_days: 0 }).filter((o) => o[0] === "refresh"), []);
});

test("an arm's weight is its share of page turns, 0 drops it", () => {
  const st = empty(); st.ring1 = new Map(range(100, 160).map((f) => [f, 1])); st.appear = new Map(range(200, 260).map((f) => [f, 5]));
  const out = plan(st, 40, 0, { ...LEVERS, arms: { R1U: 0, R1O: 3, R2: 1 }, depth_share: 0 });
  assert.deepEqual(count(out.map((o) => o[4])), { R1O: 30, R2: 10 });
});

test("a first page is refreshed by the purchases it is expected to miss, before any new fan", () => {
  const st = empty(); st.appear = new Map(range(200, 210).map((f) => [f, 5]));
  st.paged = new Map([[1, pg(1, "t", false, 0, 0.2)], [2, pg(1, "t", false, 0, 0.5)], [3, pg(1, "t", false, 0, 0.01)], [4, pg(1, "t", false, 0)], [5, pg(1, "t", false, 90 * DAY_MS, 5.0)]]);
  const out = plan(st, 8, 100 * DAY_MS, { ...LEVERS, depth_share: 0 });
  assert.deepEqual(out.slice(0, 2).map((o) => o.slice(0, 2)), [["refresh", 2], ["refresh", 1]]);
  assert.equal(out[0][3], 50);
  assert.deepEqual(out.slice(2).map((o) => o[0]), Array(6).fill("page"));
});

test("the rate is read off each first page", () => {
  const st = empty();
  const item = (i, d) => ({ tralbum_type: "a", tralbum_id: i, purchased: gmt(d) });
  ingest(st, { id: 1, endpoint: "collection_items", params: { fan_id: 8 }, fetched_at: 10 ** 12, outcome: "ok", body: { items: [item(1, 10), item(2, 100), item(3, 400)], more_available: false } });
  ingest(st, { id: 2, endpoint: "collection_items", params: { fan_id: 9 }, fetched_at: 10 ** 12, outcome: "ok", body: { items: range(1, 51).map((i) => item(i, i)), more_available: true } });
  assert.ok(Math.abs(st.paged.get(8).rate - 2 / 365) < 1e-9 && Math.abs(st.paged.get(9).rate - 1.0) < 1e-9, JSON.stringify([...st.paged]));
  assert.equal(rateOf([{}, { purchased: "garbage" }, { purchased: 5 }], 0, false), null);
  // Python's parsedate_to_datetime: 1793880000 s for each of these
  for (const s of ["05 Nov 2026 12:00:00 GMT", "Thu, 05 Nov 2026 12:00:00 +0000", "05 nov 2026 12:00:00 gmt", "5 Nov 2026 13:30 +0130"])
    assert.equal(rateOf([{ purchased: s }], 1793880000000 + 73 * DAY_MS, false), 1 / 365, s);
});

test("a job that failed is asked again the next day; one still waiting, or answered, is not", () => {
  const st = empty(); st.paged = new Map([[1, pg(1, "t", false, 50, 0.2)], [2, pg(1, "t", false, 60, 0.2)], [3, pg(1, "t", false, 70, 0.2)]]);
  st.taken = new Set([tkey("page", 10, 0), tkey("page", 11, 0), tkey("page", 1, 0), tkey("refresh", 1, 50), tkey("refresh", 2, 50), tkey("refresh", 3, 70), tkey("list", "a1", 0)]);
  unask(st, new Set([11, 3]));
  assert.deepEqual([...st.taken].sort(), [tkey("page", 11, 0), tkey("page", 1, 0), tkey("refresh", 2, 50), tkey("refresh", 3, 70), tkey("list", "a1", 0)].sort());
  const sb = empty(); sb.bands = new Map([["a1", 7]]); sb.detailed = new Set(["a3"]);
  sb.taken = new Set([tkey("details", "a1", 0), tkey("details", "a3", 0), tkey("details", "a4", 0)]);
  unask(sb, new Set(["a4"]));
  assert.deepEqual([...sb.taken].sort(), [tkey("details", "a3", 0), tkey("details", "a4", 0)].sort());
});

test("depth at 0 is off: an empty frontier leaves room unused", () => {
  const st = empty(); st.paged = new Map([[1, pg(1, "t", true, T13)]]);
  assert.deepEqual(plan(st, 5, T13, { ...LEVERS, depth_share: 0 }), []);
  assert.equal(plan(st, 5, T13).length, 1);
});

test("the depth sample: 3% of read fans by hash, eight a cycle, 1,000 a day, in place of the last picks", () => {
  const sf = range(1, 4000).filter((f) => hv("sample", f) < 0.03).slice(0, 12), outOf = range(1, 4000).find((f) => hv("sample", f) >= 0.03);
  assert.equal(sf.length, 12);
  const deep = (pages, more = true) => pg(pages, "t", more, T13);
  const st = empty(); st.appear = new Map(range(5000, 5100).map((f) => [f, 5]));
  st.paged = new Map([[sf[0], deep(1)], [sf[1], deep(29)], [sf[2], deep(30)], [sf[3], deep(1, false)], [outOf, deep(1)], ...sf.slice(4).map((f) => [f, deep(2)])]);
  const lv = { ...LEVERS, depth_share: 0, frontier_min: 0 };
  const want = [sf[0], sf[1], ...sf.slice(4)].map((f) => [hv("sample", f), f]).sort((a, b) => a[0] - b[0]).slice(0, 8);
  const out = plan(st, 60, T13, lv), smp = out.filter((o) => o[4] === "S");
  assert.deepEqual(smp.map((o) => o.slice(0, 3)), want.map(([, f]) => ["depth", f, st.paged.get(f).pages]));   // not the fan at 30 pages, the one with no more, or one outside
  assert.equal(out.length, 60); assert.deepEqual(out.slice(0, 8), smp);
  assert.deepEqual(out.slice(8).map((o) => o[0]), Array(52).fill("page"));                                    // a full cycle stays its size
  assert.deepEqual(plan({ ...st, appear: new Map() }, 60, T13, lv).map((o) => o[4]), Array(8).fill("S"));      // an empty frontier: the sample alone
  assert.equal(plan({ ...st, sampled: 997 }, 60, T13, lv).filter((o) => o[4] === "S").length, 3);              // 1,000 a day
  assert.deepEqual(plan(st, 60, T13, { ...lv, sample_day: 0 }).filter((o) => o[4] === "S"), []);               // the lever at 0 turns it off
  take(st, smp);
  const again = plan(st, 60, T13, lv).filter((o) => o[4] === "S").map((o) => o[1]);
  assert.ok(again.length && !again.some((f) => smp.some((o) => o[1] === f)), String(again));                   // a page asked is not asked twice
  // A sample page whose job failed is asked again the next day; one answered (the fan has moved a page on) or waiting is not.
  const [a, b, c] = want.map(([, f]) => f);
  st.paged.get(b).pages += 1;
  unask(st, new Set([c]));
  assert.ok(!st.taken.has(tkey("depth", a, st.paged.get(a).pages)));
  for (const o of smp) if (o[1] === b || o[1] === c) assert.ok(st.taken.has(k3(o)));
});

test("details take turns with the pages, most held first; their job", () => {
  const st = empty(); st.appear = new Map([[10, 1], [11, 3], [12, 2]]); st.holders = new Map([["a1", 12], ["a2", 30]]); st.bands = new Map([["a1", 7], ["a2", 8]]);
  const lv = { ...LEVERS, depth_share: 0, frontier_min: 0, arms: { R1U: 0, R1O: 1, R2: 1, D: 1 } };
  const out = plan(st, 10, 0, lv);
  assert.deepEqual(out.map((o) => o.slice(0, 3)), [["details", "a2", 0], ["page", 11, 0], ["details", "a1", 0], ["page", 12, 0], ["page", 10, 0]]);
  assert.deepEqual(jobOf(st, ...out[0].slice(0, 3)), { priority: PRIORITY, requester: REQUESTER, endpoint: "tralbum_details", params: { band_id: 8, tralbum_type: "a", tralbum_id: 2 }, max_age_s: 10 * 365 * 86_400 });
  assert.deepEqual(plan(st, 10, 0, { ...lv, arms: { R2: 1 } }).map((o) => o[0]), ["page", "page", "page"]);
  assert.ok(plan(st, 10, 0, { ...lv, frontier_min: 4 }).some((o) => o[0] === "list"));
  assert.ok(!plan(st, 10, 0, { ...lv, frontier_min: 3 }).some((o) => o[0] === "list"));   // three fans left: albums are not fans
  st.taken = new Set(out.map(k3));
  assert.deepEqual(plan(st, 10, 0, lv), []);
  // the other jobs (not in selfcheck; read off job_of)
  st.paged.set(5, pg(2, "tok", true, 0));
  const j = { priority: PRIORITY, requester: REQUESTER };
  assert.deepEqual(jobOf(st, "list", "t12", 0), { ...j, endpoint: "collectors", params: { tralbum_type: "t", tralbum_id: 12 }, pages: 1 });
  assert.deepEqual(jobOf(st, "depth", 5, 2), { ...j, endpoint: "collection_items", params: { fan_id: 5, older_than_token: "tok" } });
  assert.deepEqual(jobOf(st, "refresh", 5, 0, { ...LEVERS, refresh_days: 7 }), { ...j, endpoint: "collection_items", params: { fan_id: 5 }, max_age_s: 302_400 });
  assert.deepEqual(jobOf(st, "page", 5, 0), { ...j, endpoint: "collection_items", params: { fan_id: 5 } });
});

test("an album's band comes off the pages that list it; its answer, a 404 included, settles it", () => {
  const held = (i, f) => ({ id: i, endpoint: "collection_items", params: { fan_id: f }, fetched_at: 0, outcome: "ok", body: { items: [{ tralbum_type: "a", tralbum_id: 5, band_id: 70 }, { tralbum_type: "t", tralbum_id: 6, band_id: 70 }] } });
  const det = (i, oc) => ({ id: i, endpoint: "tralbum_details", params: { band_id: 70, tralbum_type: "a", tralbum_id: 5 }, fetched_at: 0, outcome: oc, body: null });
  const st = empty();
  for (const f of range(0, DETAILS_MIN - 1)) ingest(st, held(f, f));
  assert.deepEqual([...st.bands], []);
  ingest(st, held(90, 90)); assert.deepEqual([...st.bands], [["a5", 70]]);
  assert.equal(ingest(st, det(91, "server")), true); assert.deepEqual([...st.bands], [["a5", 70]]); assert.equal(st.detailed.size, 0);
  assert.equal(ingest(st, det(92, "client")), true); assert.deepEqual([...st.bands], []); assert.deepEqual([...st.detailed], ["a5"]);
  ingest(st, held(93, 93)); assert.deepEqual([...st.bands], []);
});

test("a repeat deep page and a refresh do not count", () => {
  const p = pg(0, null, false, 0);
  assert.equal(ingestPage(p, false, true, "x", 100, 5), true); assert.equal(ingestPage(p, true, true, "y", 100, 6), true);
  assert.equal(ingestPage(p, true, true, "y", 100, 7), false); assert.equal(ingestPage(p, false, true, "z", 100, 8), false);
  assert.deepEqual([p.pages, p.token, p.first_at, p.more], [2, "y", 8, true]);
});

test("every answer taken in one at a time: lists, pages, the person's own pages", () => {
  const page = (fan, toks, more, tok) => ["collection_items", { fan_id: fan, ...(tok ? { older_than_token: tok } : {}) },
    { items: toks.map((t) => ({ tralbum_type: "a", tralbum_id: t, also_collected_count: t * 2, token: `tok${t}` })), more_available: more }];
  const lst = (tid, fans, tok) => ["collectors", { tralbum_type: "a", tralbum_id: tid, ...(tok ? { token: tok } : {}) }, { [tok ? "results" : "thumbs"]: fans.map((f) => ({ fan_id: f, token: `l${f}` })) }];
  const answers = [lst(1, [5, 6, 7]), page(5, [1, 2], true), lst(2, [6, 7, 8]), page(5, [3], false, "tok2"),
    lst(1, [5, 6, 9]),                                    // the same list asked again: 5 and 6 are not counted twice, 9 is new
    page(6, [1, 3], true), page(5, [4, 1, 2], true),      // a refreshed first page does not reset fan 5's depth
    lst(3, [7, 8], "l0"), page(6, [2], false, "tok3"), page(6, [2], false, "tok3"), lst(4, [])];
  const st = empty(); st.own = new Set(["a1", "a3"]);
  answers.forEach(([endpoint, params, body], i) => assert.equal(ingest(st, { id: i + 1, endpoint, params, fetched_at: 100 + i, outcome: "ok", body }), true));
  assert.deepEqual(new Map([...st.appear].sort()), new Map([[7, 3], [8, 2], [9, 1]]));
  assert.deepEqual(new Map([...st.ring1].sort()), new Map([[5, 1], [6, 1], [7, 2], [8, 1], [9, 1]]));
  assert.deepEqual(st.ring1, ring1Of(st));
  assert.equal(st.last_id, 11);
  assert.deepEqual([st.paged.get(5).pages, st.paged.get(6).pages, st.holders.get("a1")], [2, 2, 2]);
  assert.deepEqual([st.paged.get(5).first_at, st.paged.get(5).token, st.paged.get(5).more], [106, "tok3", false]);
  assert.deepEqual([...st.members], [["a1", [5, 6, 7, 9]], ["a2", [6, 7, 8]], ["a3", [7, 8]]]);
  assert.deepEqual([...st.listed].sort(), ["a1", "a2", "a3", "a4"]);
  assert.equal(st.supporters.get("a3"), 6);
  assert.equal(ingest(st, { id: 12, endpoint: "collectors", params: { tralbum_type: "a", tralbum_id: 9 }, outcome: "ok", body: null }), false);   // a body gone: nothing learned, and said
  assert.equal(st.last_id, 12);
  st.own = new Set(["a2"]); st.ring1 = ring1Of(st);     // new_own's effect: the person's items changed, ring 1 from the held lists
  assert.deepEqual(st.ring1, new Map([[6, 1], [7, 1], [8, 1]]));
  // AC-23: a listed fan's collection and wishlist pages add to the items as they land (Python: the one person's)
  st.person = new Set([77]);
  ingest(st, { id: 13, endpoint: "wishlist_items", params: { fan_id: 77 }, outcome: "ok", body: { items: [{ tralbum_type: "a", tralbum_id: 3 }] } });
  assert.ok(st.own.has("a3")); assert.deepEqual(st.ring1, new Map([[6, 1], [7, 2], [8, 2]]));       // list a3 names 7 and 8
  assert.deepEqual([...st.mine], ["a3"]);
  ingest(st, { id: 14, endpoint: "wishlist_items", params: { fan_id: 78 }, outcome: "ok", body: { items: [{ tralbum_type: "a", tralbum_id: 1 }] } });
  assert.ok(!st.own.has("a1"));                                                                      // another fan's wishlist is not a listed fan's
  assert.deepEqual([...st.own].sort(), ["a2", "a3"]); assert.deepEqual(new Map([...st.ring1].sort()), new Map([...ring1Of(st)].sort()));
});

// Spec 024: a buyer list is an answer from outside. A fan id that is not one must not become a pick the queue refuses,
// since the queue takes a cycle's picks whole or not at all.
test("a buyer whose id is not a positive whole number is not taken in", () => {
  const st = empty(); st.own = new Set(["a1"]);
  ingest(st, { id: 1, endpoint: "collectors", params: { tralbum_type: "a", tralbum_id: 1 }, fetched_at: 1, outcome: "ok", body: { thumbs: [{ fan_id: 5 }, { fan_id: "6" }, { fan_id: 7.5 }, { fan_id: -1 }, { fan_id: { $gt: 0 } }, { fan_id: 8 }] } });
  assert.deepEqual(st.members.get("a1"), [5, 8]);
  assert.deepEqual([...st.ring1.keys()], [5, 8]);
});

// ---- the users (spec 029) ----
/** 7 has four co-buyers read; 8 has none. They share a2's two buyers, whom two of 8's lists name. a3 is 8's, its list unread. */
function twoUsers() {
  const st = empty();
  st.users = new Map([[7, { name: null, items: new Set(["a1", "a2", "a4"]) }], [8, { name: "minim", items: new Set(["a2", "a3", "a5", "a6"]) }]]);
  for (const [k, fans] of [["a1", range(100, 104)], ["a2", [500, 501]], ["a4", range(300, 310)], ["a5", range(400, 410)], ["a6", [500, 501]]]) { st.members.set(k, fans); st.listed.add(k); }
  for (const f of range(100, 104)) st.paged.set(f, pg(1, "t", false, T13));
  for (const u of [7, 8]) for (const p of [0, 1]) st.taken.add(tkey("own", u, p));
  return st;
}

test("a user's unread buyer lists come first; then each page goes to the user with the fewest co-buyers read, and a page two users share counts for both (029 AC-3, AC-4)", () => {
  const st = twoUsers();
  const { picks, users } = userPicks(st, 12);
  assert.deepEqual(users, [{ fan: 7, name: null, items: 3, lists: 0, have: 4, frontier: 12 }, { fan: 8, name: "minim", items: 4, lists: 1, have: 0, frontier: 12 }]);
  assert.deepEqual(picks[0].slice(0, 5), ["list", "a3", 0, 0, "U8"]);
  // 8 starts at 0 against 7's 4. The two shared fans (on two of 8's lists, so first) raise both; four of 8's own bring it level; then they alternate.
  assert.deepEqual(picks.slice(1).map((o) => o[4]), ["U8", "U8", "U8", "U8", "U8", "U8", "U7", "U8", "U7", "U8", "U7"]);
  assert.deepEqual(picks.slice(1, 3).map((o) => [o[0], o[3]]), [["page", 2], ["page", 2]]);
  assert.deepEqual(asc(picks.slice(1, 3).map((o) => o[1])), [500, 501]);
  assert.equal(new Set(picks.map(k3)).size, picks.length);                                  // the shared fans are asked once
  assert.ok(picks.filter((o) => o[4] === "U7").every((o) => o[1] >= 300 && o[1] < 310));
  // What is asked counts as read: nothing twice, and the count carries to the next cycle.
  take(st, picks);
  const next = userPicks(st, 50);
  assert.deepEqual(next.users.map((u) => u.have), [9, 8]);
  assert.deepEqual(next.picks.filter((o) => st.taken.has(k3(o))), []);
  assert.equal(next.picks.length, 11);                                                      // 7 left of 7's ten, 4 of 8's ten
  // A new user's own lists are asked for whole, once.
  st.users.set(9, { name: null, items: new Set() });
  assert.deepEqual(userPicks(st, 50).picks.slice(0, 2).map((o) => o.slice(0, 3)), [["own", 9, 0], ["own", 9, 1]]);
  assert.deepEqual(jobOf(st, "own", 9, 1), { priority: PRIORITY, requester: REQUESTER, endpoint: "wishlist_items", params: { fan_id: 9 }, pages: 100, max_age_s: 86_400 });
  assert.equal(jobOf(st, "own", 9, 0).endpoint, "collection_items");
});

test("the users have half of a cycle before the refreshes, and what room is left after everything else; without users nothing changes (029 AC-5)", () => {
  const st = twoUsers(); const now = 100 * DAY_MS;
  for (const f of range(1, 5)) st.paged.set(f, pg(1, "t", false, 0, 1.0));                   // four refreshes due
  st.holders = new Map(range(1, 30).map((i) => [`a${900 + i}`, 20])); st.bands = new Map(range(1, 30).map((i) => [`a${900 + i}`, 7]));
  const out = plan(st, 10, now, SERVING);
  assert.deepEqual(out.map((o) => (o[4][0] === "U" ? "U" : o[0])), ["U", "U", "U", "U", "U", "refresh", "refresh", "refresh", "refresh", "details"]);
  st.bands = new Map();
  assert.deepEqual(count(plan(st, 40, now, SERVING).map((o) => (o[4][0] === "U" ? "U" : o[0]))), { U: 23, refresh: 4 });   // the list and all 22 fans
  assert.deepEqual(plan(st, 40, now, { ...SERVING, user_share: 0 }).map((o) => o[0]), Array(4).fill("refresh"));
  // What the server runs by default: no old depth, no list to refill a frontier, a first page read again after three days
  // once it is expected to miss two purchases (2026-12-15); run.py's own rule, four after a month, stays for the parity check.
  assert.deepEqual([SERVING.depth_share, SERVING.frontier_min, SERVING.refresh_days, SERVING.refresh_min, SERVING.arms.R1U, SERVING.arms.R1O], [0, 0, 3, 2, 0, 0]);
  assert.deepEqual([LEVERS.refresh_days, LEVERS.refresh_min], [30, 4]);
  const wk = empty(); wk.paged = new Map([[1, pg(1, "t", false, 0, 1.0)], [2, pg(1, "t", true, 0)], [3, pg(1, "t", false, 0, 0.5)], [4, pg(1, "t", false, 0, 0.4)]]);
  assert.deepEqual(plan(wk, 5, 4 * DAY_MS, SERVING).map((o) => o.slice(0, 2)), [["refresh", 1], ["refresh", 3]]);   // 4 expected, then 2; 1.6 waits
  assert.deepEqual(plan(wk, 5, 3 * DAY_MS, SERVING), []);                                                            // not inside three days, whatever is expected
  assert.deepEqual(plan(wk, 5, 4 * DAY_MS, { ...SERVING, refresh_min: 4 }).map((o) => o[1]), [1]);                   // the lever is the way back
});

test("a user's page adds its items to that user alone; a buyer list that failed is asked again, one that is gone is not (029 AC-2)", () => {
  const st = empty(); st.users = new Map([[7, { name: null, items: new Set() }], [8, { name: null, items: new Set() }]]); st.person = new Set([7, 8]);
  st.members.set("a1", [50, 51]);
  ingest(st, { id: 1, endpoint: "wishlist_items", params: { fan_id: 8 }, fetched_at: 1, outcome: "ok", body: { items: [{ tralbum_type: "a", tralbum_id: 1 }, { tralbum_type: "t", tralbum_id: 2 }] } });
  assert.deepEqual([[...st.users.get(7).items], [...st.users.get(8).items], [...st.own], [...st.ring1]], [[], ["a1", "t2"], ["a1", "t2"], [[50, 1], [51, 1]]]);
  ownItem(st, 7, "a1");
  assert.deepEqual([[...st.users.get(7).items], [...st.ring1]], [["a1"], [[50, 1], [51, 1]]]);   // ring 1 counts an item once, whoever holds it
  st.taken = new Set([tkey("list", "a1", 0), tkey("list", "t2", 0), tkey("list", "a9", 0)]);
  ingest(st, { id: 2, endpoint: "collectors", params: { tralbum_type: "t", tralbum_id: 2 }, fetched_at: 1, outcome: "client", body: null });
  unask(st, new Set(["a9"]), true);
  assert.deepEqual([...st.taken].sort(), [tkey("list", "a9", 0), tkey("list", "t2", 0)].sort());
  assert.ok(st.listed.has("t2"));
});

test("a user's album whose buyer list was read while it was young is read again at 30 and at 90 days, once each (029 AC-8)", () => {
  const day = (d) => d * DAY_MS, gmtAt = (ms) => new Date(ms).toUTCString().slice(5);
  const list = (id, n, at, sold, o = {}) => ({ id, endpoint: "collectors", params: { tralbum_type: "a", tralbum_id: n, ...(o.token ? { token: o.token } : {}) }, fetched_at: at, outcome: o.outcome ?? "ok",
    body: o.outcome ? null : { [o.token ? "results" : "thumbs"]: sold.map((ms, i) => ({ fan_id: 1_000 * n + i, mod_date: gmtAt(ms) })) } });
  const st = empty(); st.users = new Map([[7, { name: null, items: new Set(["a1", "a2", "a3", "a4"]) }]]);
  for (const p of [0, 1]) st.taken.add(tkey("own", 7, p));
  ingest(st, list(1, 1, day(105), [day(104), day(100)]));                  // first sold on day 100, read at 5 days old
  ingest(st, list(2, 2, day(105), [day(104), day(5)]));                    // 100 days old when read: never again
  ingest(st, list(3, 3, day(105), []));                                    // nobody on it: its age runs from this read
  ingest(st, list(4, 5, day(105), [day(100)]));                            // nobody's item
  ingest(st, list(5, 4, day(105), [day(104)])); ingest(st, list(6, 4, day(106), [], { outcome: "client" }));   // gone
  for (const f of [1_000, 1_001, 2_000, 2_001, 5_000, 4_000]) st.paged.set(f, pg(1, "t", false, T13));
  const due = (d) => userPicks(st, 50, day(d)).picks.map((o) => o.slice(0, 3));
  assert.deepEqual(due(129), []);
  assert.deepEqual(due(130), [["list", "a1", day(105)]]);
  assert.deepEqual(due(135), [["list", "a1", day(105)], ["list", "a3", day(105)]].sort((a, b) => hv("list", a[1]) - hv("list", b[1])));
  assert.equal(userPicks(st, 0, day(135)).users[0].lists, 2);
  // A call is made for it: the queue would otherwise answer with a list it read up to a week ago.
  const j = { priority: PRIORITY, requester: REQUESTER, endpoint: "collectors", params: { tralbum_type: "a", tralbum_id: 1 }, pages: 1 };
  assert.deepEqual(jobOf(st, "list", "a1", day(105)), { ...j, max_age_s: 86_400 }); assert.deepEqual(jobOf(st, "list", "a1", 0), j);
  // Asked once. One that failed is asked again the next day; one still waiting is not.
  st.taken.add(tkey("list", "a1", day(105))); assert.deepEqual(due(130), []);
  unask(st, new Set(["a1"]), true); assert.deepEqual(due(130), []);
  unask(st, new Set(), true); assert.deepEqual(due(130), [["list", "a1", day(105)]]);
  // Answered: its new buyers are the user's co-buyers, and it waits for day 90; then no more.
  st.taken.add(tkey("list", "a1", day(105)));
  ingest(st, list(7, 1, day(131), [day(130), day(129), day(128)]));        // the newest three: the first sale stays day 100
  unask(st, new Set(), true);
  assert.deepEqual(due(131), [["page", 1_002, 0]]); st.paged.set(1_002, pg(1, "t", false, T13)); st.taken.add(tkey("list", "a3", day(105)));
  ingest(st, list(8, 1, day(140), [day(90)], { token: "l0" }));            // a later page of a list is not a read of it
  assert.deepEqual(due(189), []);
  assert.deepEqual(due(190), [["list", "a1", day(131)]]);
  ingest(st, list(9, 1, day(191), [day(190)]));
  assert.ok(!st.young.has("a1")); assert.deepEqual(due(900).filter((o) => o[1] === "a1"), []);
});

test("a list nobody is on keeps its first read as its age, so it is read twice more and not for ever (029 AC-8)", () => {
  const st = empty(); const body = { thumbs: [] };
  noteList(st, "a1", 0, body); noteList(st, "a1", 30 * DAY_MS, body);
  assert.deepEqual(st.young.get("a1"), { first: 0, at: 30 * DAY_MS });
  noteList(st, "a1", 90 * DAY_MS, body); assert.equal(st.young.has("a1"), false);
});
