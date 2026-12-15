// The crawl's planner, "ring1" (spec 024 AC-18, AC-21, AC-23): ml/policies/ring1/run.py ported function for function, pure
// (no I/O; server/planner-run.mjs is its loop). What it picks and why is written in run.py's header and is not repeated
// here; `ml/policies/ring1/parity.py` and `server/planner.parity.mjs` prove the two make the same picks.
//
// The state is run.py's, field for field (`empty()` plus `mine`, `person`, `sampled`, `rates_seeded`): a Python set is a
// Set, a dict or Counter a Map (a Counter's missing key reads 0), `members`' values plain arrays of fan ids, fan ids
// numbers, item keys strings ("a123", "t45"). `taken`'s tuples (kind, key, page) are strings joined by "|" (`tkey`): a kind
// is a fixed word, a key a number or a letter and digits, a page a number, so "|" occurs in none of them.
// The one deliberate difference: `person` is a Set of the listed fans' ids, not one id (AC-23).
// Not matched: Python's truthiness of [] and {} (false there, true here) where a body holds one in place of a number or a
// list, and str() of a float id ("5.0" there): neither is in an answer Bandcamp gives.
import { createHash } from "node:crypto";

export const NAME = "ring1";
export const REQUESTER = `bg-${NAME}`;
export const PRIORITY = -1;
export const QUEUE = 1_000;
export const MIN_LISTS = 1;
export const DETAILS_MIN = 10;
export const DEPTH_SHARE = 0.25;
export const ARMS = ["R1U", "R1O", "R2", "D"];
export const DEPTH_MAX = 10;
export const FRONTIER_MIN = 2_000;
export const LIST_MIN_FANS = 5;
export const REFRESH_DAYS = 30;
export const REFRESH_MIN = 4;
export const SAMPLE_FRAC = 0.03;
export const SAMPLE_PAGES = 30;
export const SAMPLE_CYCLE = 8;
export const SAMPLE_DAY = 1_000;
export const LEVERS = { arms: Object.fromEntries(ARMS.map((a) => [a, 1])), depth_share: DEPTH_SHARE, depth_max: DEPTH_MAX, frontier_min: FRONTIER_MIN,
  refresh_days: REFRESH_DAYS, refresh_min: REFRESH_MIN, queue: QUEUE, sample_day: SAMPLE_DAY };
// What the server runs unless the operator's page says otherwise (spec 029; LEVERS above is run.py's, kept for the parity
// check and for what the page shows as a lever's own default). The handover carried no levers, so run.py's defaults came
// back for a day (old depth at a quarter of the calls): what the person decided on the Mac's page is now the code's word.
// Ring 1 is the users' (userPicks), so its two arms are off; a first page is read again after three days once it is expected
// to miss two purchases (2026-12-15: at a week and four, 70% of the last week's purchases were not held).
export const USER_SHARE = 0.5;
export const OWN_PAGES = 100;
export const SERVING = { ...LEVERS, arms: { R1U: 0, R1O: 0, R2: 1, D: 1 }, depth_share: 0, frontier_min: 0, refresh_days: 3, refresh_min: 2, user_share: USER_SHARE };
export const LIST_AGAIN = [30, 90];     // days after an album's first sale: a user's buyer list read before one of them is read again after it
export const DAY_MS = 86_400_000;

/** Python's hv: every part it is given is a string or an integer, so String() is str(). */
export const hv = (...parts) => parseInt(createHash("md5").update([NAME, ...parts].join(":")).digest("hex").slice(0, 12), 16) / 16 ** 12;

/** One entry of `taken`: Python's tuple (kind, key, page). */
export const tkey = (kind, key, page) => `${kind}|${key}|${page}`;

/** Python's round(x, n): to the nearest, an exact half to the even digit. toFixed is exact on the float's binary value
 *  and differs only on an exact half (it goes up), which shows as the digits after the cut being 5 and then zeros. */
export function round(x, n = 0) {
  if (!Number.isFinite(x)) return x;
  const a = Math.abs(x), s = a.toFixed(100), dot = s.indexOf("."), cut = s.slice(0, n ? dot + 1 + n : dot);
  const down = /^50*$/.test(s.slice(dot + 1 + n)) && Number(cut.at(-1)) % 2 === 0;
  return Math.sign(x) * Number(down ? cut : a.toFixed(n));
}

/** Python's tuple order: element by element. */
const cmp = (a, b) => { for (let i = 0; i < a.length; i++) { if (a[i] < b[i]) return -1; if (a[i] > b[i]) return 1; } return 0; };
const get0 = (m, k) => m.get(k) ?? 0;
const itemKey = (type, id) => `${type ?? "None"}${id ?? "None"}`;     // an f-string prints a missing part as None
const isDict = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
const newPage = () => ({ pages: 0, token: null, more: false, first_at: 0, deep_tokens: new Set() });

export function empty() {
  return { snapshot: "", since: 0, paged: new Map(), appear: new Map(), ring1: new Map(), own: new Set(), listed: new Set(), holders: new Map(), supporters: new Map(),
    taken: new Set(), ingested: new Set(), day: "", today: 0, members: new Map(), last_id: 0,
    bands: new Map(), detailed: new Set(),       // albums waiting for their details call -> the band it needs; items whose details were answered
    young: new Map() };                          // items whose buyer list is still to be read again -> { first, at }: the album's first sale, the last read
}

/** A buyer list's first page, read at `at`. The album's first sale is the oldest purchase on it (or the first read, when it
 *  names nobody), and an earlier read's where that is older: a list is its newest 500 buyers. Past the last of LIST_AGAIN it is
 *  forgotten. shortcut: a first read of an older album with 500 buyers inside 90 days looks young, and costs two calls more. */
export function noteList(st, k, at, body) {
  const first = Math.min(st.young.get(k)?.first ?? at, ...(body.thumbs || []).map((t) => dateMs(t?.mod_date) ?? at));
  if (at < first + LIST_AGAIN.at(-1) * DAY_MS) st.young.set(k, { first, at }); else st.young.delete(k);
}
const listDue = (y, now) => y !== undefined && LIST_AGAIN.some((d) => y.at < y.first + d * DAY_MS && now >= y.first + d * DAY_MS);

/** fan -> how many buyer lists of the planner's items name them. */
export function ring1Of(st) {
  const c = new Map();
  for (const k of st.own) for (const f of st.members.get(k) ?? []) c.set(f, get0(c, f) + 1);
  return c;
}

/** An item of a user's: theirs, and one of the planner's own, whose buyer list names ring 1. */
export function ownItem(st, u, k) {
  st.users?.get(u)?.items.add(k);
  (st.mine ??= new Set()).add(k);
  if (st.own.has(k)) return;
  st.own.add(k);
  for (const f of st.members.get(k) ?? []) st.ring1.set(f, get0(st.ring1, f) + 1);
}

/**
 * The users' picks in the order to ask, and what each user has (spec 029). `st.users`: fan id -> { name, items }.
 * - A new user's own collection and wishlist, whole, once.
 * - Every user's unread buyer lists, the least-held item first: one call an item, once, and it is what says who the
 *   user's co-buyers are. One read while its album was young is asked again as the album ages (LIST_AGAIN); its pick's
 *   page is the time of the read it replaces, as a refresh's is.
 * - Then first pages of those co-buyers, each turn to the user with the fewest of theirs read (asked counts as read),
 *   the fan most of that user's lists name first. More fans help less each doubling (W4), so the next page is worth most to
 *   whoever has least. What a user has is counted from what is held, whoever asked for it: a page counts for every user whose
 *   lists name the fan, so what two users share is asked once and is held against neither.
 */
export function userPicks(st, room, now = 0) {
  const tk = st.taken, picks = [], asked = new Set();
  const U = [...(st.users ?? [])].sort((a, b) => a[0] - b[0]).map(([u, { name, items }]) => {
    const named = new Map(), fans = []; let have = 0;
    for (const k of items) for (const f of st.members.get(k) ?? []) named.set(f, get0(named, f) + 1);
    named.delete(u);
    for (const [f, n] of named) { if (st.paged.has(f) || tk.has(tkey("page", f, 0))) have++; else fans.push([-n, hv("page", f), f]); }
    const lists = [...items].map((k) => [get0(st.holders, k), hv("list", k), k, st.listed.has(k) ? st.young.get(k)?.at : 0])
      .filter(([, , k, at]) => (!st.listed.has(k) || listDue(st.young.get(k), now)) && !tk.has(tkey("list", k, at))).sort(cmp);
    for (const p of [0, 1]) if (!tk.has(tkey("own", u, p))) picks.push(["own", u, p, 0, `U${u}`, 0.0]);
    return { u, name: name ?? null, items: items.size, named, have, fans: fans.sort(cmp), lists, i: 0 };
  });
  const users = U.map((x) => ({ fan: x.u, name: x.name, items: x.items, lists: x.lists.length, have: x.have, frontier: x.fans.length }));
  for (const x of U) for (const [n, h, k, at] of x.lists) if (!asked.has(k)) { asked.add(k); picks.push(["list", k, at, n, `U${x.u}`, round(h, 8)]); }
  while (picks.length < room) {
    for (const x of U) while (x.i < x.fans.length && asked.has(x.fans[x.i][2])) x.i++;
    const x = U.filter((y) => y.i < y.fans.length).sort((a, b) => a.have - b.have || a.u - b.u)[0];
    if (!x) break;
    const [n, h, f] = x.fans[x.i]; asked.add(f);
    picks.push(["page", f, 0, -n, `U${x.u}`, round(h, 8)]);
    for (const y of U) if (y.named.has(f)) y.have++;
  }
  return { picks: picks.slice(0, room), users };
}

/** Whether the page was new to the fan's depth. */
export function ingestPage(p, deep, more, tok, n, at) {
  if (deep) {
    if (p.deep_tokens.has(tok)) return false;
    p.deep_tokens.add(tok);
  } else {
    p.first_at = Math.max(p.first_at, at);
    if (p.pages) return false;              // a refreshed first page does not reset the depth already read
  }
  p.pages += 1;
  p.token = tok; p.more = more && n > 0;
  return true;
}

// Bandcamp's `purchased` is "05 Nov 2026 12:00:00 GMT". shortcut: of what Python's parsedate_to_datetime takes, only a day
// name, GMT, UT, UTC, Z and a numeric zone are read; a date with no zone or "-0000" (Python reads those in the machine's own
// time zone) and the obsolete zone names are skipped as unreadable. Widen it if Bandcamp's format changes.
const RFC = /^\s*(?:[a-z]{3},\s*)?(\d{1,2})\s+([a-z]{3})\s+(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?\s+(GMT|UTC?|Z|[+-]\d{4})\s*$/i;
function dateMs(s) {
  const m = typeof s === "string" ? RFC.exec(s) : null;
  const mon = m ? "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(m[2].toLowerCase()) / 3 : -1;
  if (!Number.isInteger(mon) || mon < 0 || m[7] === "-0000") return null;
  const zone = /^[+-]/.test(m[7]) ? (m[7][0] === "-" ? -1 : 1) * (Number(m[7].slice(1, 3)) * 60 + Number(m[7].slice(3))) : 0;
  return Date.UTC(Number(m[3]), mon, Number(m[1]), Number(m[4]), Number(m[5]), Number(m[6] ?? 0)) - zone * 60_000;
}

/** Purchases a day on a first page: over the year before it was read, or over the span a full page covers. */
export function rateOf(items, at, more) {
  const ages = [];
  for (const it of items) {
    const ms = dateMs(it?.purchased);
    if (ms !== null) ages.push((at - ms) / DAY_MS);
  }
  if (!ages.length) return null;
  const w = more ? Math.max(1.0, Math.min(365.0, Math.max(...ages))) : 365.0;
  return ages.filter((a) => a <= w).length / w;
}

/** Page, refresh, details and deeper-page picks whose job failed (neither waiting nor answered) may be asked again: once a
 *  day, at the rollover. `waiting`: a Set of fan ids (numbers) and item keys (strings). `lists`: buyer lists too, which
 *  run.py never asks again (the server does, spec 029: a user's co-buyers come from them; the parity check does not). */
export function unask(st, waiting, lists = false) {
  const P = st.paged;
  for (const t of st.taken) {
    const [k, key, page] = t.split("|"), f = k === "list" || k === "details" ? key : Number(key), x = Number(page), p = P.get(f);
    if (!waiting.has(f) && ((k === "page" && !p) || (k === "refresh" && p && p.first_at === x) || (k === "details" && !st.detailed.has(f)) || (k === "depth" && p && p.pages === x) || (lists && k === "list" && (x ? st.young.get(f)?.at === x : !st.listed.has(f)))))
      st.taken.delete(t);
  }
}

/** One stored answer ({id, endpoint, params, fetched_at, outcome, body}), whoever asked for it, into the state; in id
 *  order. False when it was a page or a list whose body is gone or unreadable: nothing was learned from it. */
export function ingest(st, a) {
  st.last_id = a.id;
  const body = a.body ?? null, prm = a.params, ok = a.outcome === "ok";
  // A listed fan's collection and wishlist pages add to the planner's items as they land (AC-23).
  if (ok && (a.endpoint === "collection_items" || a.endpoint === "wishlist_items") && isDict(body) && st.person?.has(Number(prm.fan_id))) {
    st.mine ??= new Set();
    for (const it of body.items || []) if (it.tralbum_id) ownItem(st, Number(prm.fan_id), itemKey(it.tralbum_type, it.tralbum_id));
  }
  if (a.endpoint === "collectors" && a.outcome === "client") { const k = itemKey(prm.tralbum_type, prm.tralbum_id); st.listed.add(k); st.young.delete(k); }   // a list that is gone is not asked for again
  if (a.endpoint === "tralbum_details" && (ok || a.outcome === "client")) {   // a 404 is an answer too
    const k = itemKey(prm.tralbum_type, prm.tralbum_id);
    st.detailed.add(k); st.bands.delete(k);
  }
  if (!ok || (a.endpoint !== "collection_items" && a.endpoint !== "collectors")) return true;
  if (!isDict(body)) return false;
  if (a.endpoint === "collection_items") {
    const f = Number(prm.fan_id), items = body.items || [], first = !Object.hasOwn(prm, "older_than_token"), at = a.fetched_at ?? 0, more = Boolean(body.more_available);
    if (!st.paged.has(f)) st.paged.set(f, newPage());
    const p = st.paged.get(f);
    const counted = ingestPage(p, !first, more, items.length ? items.at(-1).token ?? null : null, items.length, at);
    const r = first ? rateOf(items, at, more) : null;
    if (r !== null) p.rate = r;
    st.appear.delete(f);
    for (const it of items) {
      const k = itemKey(it.tralbum_type, it.tralbum_id);
      // shortcut (run.py's): a holder is counted once a page that was new, so items a refreshed first page adds are missed;
      // holders only rank the lists that refill a thin frontier.
      if (counted) st.holders.set(k, get0(st.holders, k) + 1);
      if (it.tralbum_type === "a" && it.band_id && get0(st.holders, k) >= DETAILS_MIN && !st.detailed.has(k)) st.bands.set(k, Number(it.band_id));
      st.supporters.set(k, Math.max(st.supporters.get(k) || 0, it.also_collected_count || 0));
    }
  } else {
    const k = itemKey(prm.tralbum_type, prm.tralbum_id);
    st.listed.add(k);
    if (!Object.hasOwn(prm, "token")) noteList(st, k, a.fetched_at ?? 0, body);
    for (const t of [...(body.thumbs || []), ...(body.results || [])]) {
      const f = t.fan_id;
      // A fan id that is not one is left out (run.py takes whatever is there): the queue would refuse the pick it became.
      if (!Number.isSafeInteger(f) || f <= 0 || st.members.get(k)?.includes(f)) continue;
      if (!st.members.has(k)) st.members.set(k, []);
      st.members.get(k).push(f);
      if (!st.paged.has(f)) st.appear.set(f, get0(st.appear, f) + 1);
      if (st.own.has(k)) st.ring1.set(f, get0(st.ring1, f) + 1);
    }
  }
  return true;
}

/** [kind, key, page, reward, parent, hash] in the order to ask. Every sort key ends in the fan or the item, so no order
 *  depends on how a Set or a Map iterates (as in Python, where the turn's minimum is broken by the arm's name). */
export function plan(st, room, now, lv = LEVERS) {
  const tk = st.taken, P = st.paged;
  const arms = Object.fromEntries(Object.entries(lv.arms).filter(([, w]) => w > 0));
  const r1 = [...st.ring1].filter(([f]) => !P.has(f) && !tk.has(tkey("page", f, 0)));
  const byLists = (h) => ([f, n]) => { const x = hv(h, f); return [-n, x, n, x, f]; };
  // each arm: [sort key..., reward, hash, fan]; a ring-1 fan belongs to one ring-1 arm by its hash, so the arms are disjoint
  const arm = {
    R1U: r1.filter(([f]) => hv("arm", f) < 0.5).map(([f]) => { const x = hv("ring1", f); return [x, x, x, f]; }).sort(cmp),
    R1O: r1.filter(([f]) => !Object.hasOwn(arms, "R1U") || hv("arm", f) >= 0.5).map(byLists("ring1")).sort(cmp),
    R2: [...st.appear].filter(([f, n]) => n >= MIN_LISTS && !st.ring1.has(f) && !tk.has(tkey("page", f, 0))).map(byLists("page")).sort(cmp),
  };
  const fans = arm.R1U.length + arm.R1O.length + arm.R2.length;
  arm.D = [...st.bands.keys()].filter((k) => !tk.has(tkey("details", k, 0))).map((k) => [-get0(st.holders, k), k, get0(st.holders, k), 0.0, k]).sort(cmp);
  // [sort key (lists naming the fan, most first, then a hash), reward, fan, next page]
  const depth = [...P].filter(([f, p]) => p.more && p.token && p.pages < lv.depth_max && !tk.has(tkey("depth", f, p.pages)))
    .map(([f, p]) => [-get0(st.ring1, f), hv("depth", f, p.pages), get0(st.ring1, f), f, p.pages]).sort(cmp);
  const deeper = (x) => ["depth", x[3], x[4], x[2], x[3], round(x[1], 6)];
  const nDepth = Math.min(depth.length, round(lv.depth_share * room));
  const ups = lv.user_share ? userPicks(st, room, now).picks : [];
  const nUser = Math.min(ups.length, round(lv.user_share * room));
  let out = depth.slice(0, nDepth).map(deeper).concat(ups.slice(0, nUser));   // the users' share comes before the refreshes: a backlog of those does not hold a new user up
  if (lv.refresh_days) {                    // refresh by expected new purchases (rate x days since read, a page holds 100), most first
    const due = [...P].filter(([f, p]) => now - p.first_at > lv.refresh_days * DAY_MS && !tk.has(tkey("refresh", f, p.first_at)))
      .map(([f, p]) => [-Math.min(100, (p.rate || 0) * (now - p.first_at) / DAY_MS), f, p.first_at]).sort(cmp);
    out = out.concat(due.slice(0, room - out.length).filter(([e]) => -e >= lv.refresh_min).map(([e, f, at]) => ["refresh", f, at, round(-e), "due", 0.0]));
  }
  const live = new Set(Object.keys(arms)), sent = {};
  const page = (x, a) => [a === "D" ? "details" : "page", x.at(-1), 0, round(x.at(-3), 8), a, round(x.at(-2), 8)];
  while (out.length < room && live.size) {  // weighted turns: the arm furthest below its share goes next, while it has a frontier
    const a = [...live].map((b) => [((sent[b] ?? 0) + 1) / arms[b], b]).sort(cmp)[0][1];
    const x = arm[a][sent[a] ?? 0];
    if (!x) live.delete(a);
    else { sent[a] = (sent[a] ?? 0) + 1; out.push(page(x, a)); }
  }
  if (!Object.hasOwn(arms, "R2")) out = out.concat(arm.R2.slice(0, room - out.length).map((x) => page(x, "R2")));   // ring 1 used up: ring-2 pages before any list
  if (fans < lv.frontier_min && out.length < room) {
    const lists = [...st.holders].filter(([k, n]) => n >= LIST_MIN_FANS && !st.listed.has(k) && !tk.has(tkey("list", k, 0)))
      .map(([k, n]) => [round(n * Math.min(1.0, 500 / Math.max(1, st.supporters.get(k) || 1)), 2), k]).sort((a, b) => cmp(b, a));
    out = out.concat(lists.slice(0, room - out.length).map(([r, k]) => ["list", k, 0, r, "holders", 0.0]));
  }
  if (out.length < room) out = out.concat(ups.slice(nUser, nUser + room - out.length));   // and the users take what room is left
  const once = new Set(); out = out.filter((o) => !once.has(tkey(o[0], o[1], o[2])) && once.add(tkey(o[0], o[1], o[2])));   // a user's pick that an arm also made
  if (out.length < room && lv.depth_share) out = out.concat(depth.slice(nDepth, nDepth + room - out.length).map(deeper));   // the frontier is thin: depth takes the rest, unless it is off
  out = out.slice(0, room);
  const asked = new Set(out.map((o) => tkey(o[0], o[1], o[2])));   // a page the old depth already asks for this cycle is not asked twice
  const smp = [...P].filter(([, p]) => p.more && p.token && p.pages < SAMPLE_PAGES).map(([f, p]) => [hv("sample", f), f, p.pages])
    .filter(([h, f, k]) => h < SAMPLE_FRAC && !tk.has(tkey("depth", f, k)) && !asked.has(tkey("depth", f, k))).sort(cmp);
  const n = Math.max(0, Math.min(smp.length, SAMPLE_CYCLE, room, lv.sample_day - (st.sampled ?? 0)));
  return smp.slice(0, n).map(([h, f, k]) => ["depth", f, k, 0, "S", round(h, 6)]).concat(out.slice(0, room - n));
}

export function jobOf(st, kind, key, page, lv = LEVERS) {
  const j = { priority: PRIORITY, requester: REQUESTER };
  const item = () => ({ tralbum_type: key[0], tralbum_id: Number(key.slice(1)) });
  if (kind === "list") return { ...j, endpoint: "collectors", params: item(), pages: 1, ...(page ? { max_age_s: 86_400 } : {}) };   // read again: not the answer the queue holds
  if (kind === "details")                   // one already held, whatever its age, is reused without a call
    return { ...j, endpoint: "tralbum_details", params: { band_id: st.bands.get(key), ...item() }, max_age_s: 10 * 365 * 86_400 };
  if (kind === "own") return { ...j, endpoint: page ? "wishlist_items" : "collection_items", params: { fan_id: key }, pages: OWN_PAGES, max_age_s: 86_400 };   // a user's own lists, whole
  if (kind === "depth") return { ...j, endpoint: "collection_items", params: { fan_id: key, older_than_token: st.paged.get(key).token } };
  if (kind === "refresh") return { ...j, endpoint: "collection_items", params: { fan_id: key }, max_age_s: Math.floor(lv.refresh_days * 86_400 / 2) };
  return { ...j, endpoint: "collection_items", params: { fan_id: key } };
}
