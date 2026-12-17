// Spec 038: the switchboard for remote control. One record a fan, in memory only (AC-29): the player, its last state and queue, the
// connections. It never sees http: a connection is { fan, device, name, token, send(event), close() }, and every timed rule runs from tick(now).
import { Refused } from "./wire.mjs";

const SEC = 1_000, MIN = 60_000;
const MAX_TRACKS = 5_000, MAX_TEXT = 300;
const PER_FAN = 6, IN_ALL = 200;
const HELD_MS = 14 * MIN, CHECK_MS = 30 * SEC;      // a held answer ends itself before the host's fifteen; the token is looked up again every 30 s (AC-30)
const BEAT_PAIR = 25 * SEC, BEAT_ALONE = 4 * MIN;
const QUIET_SOUNDING = 15 * SEC, QUIET_GONE = 15 * SEC, UNANSWERED = 5 * SEC, QUIET_OVER = MIN, PAUSED_OVER = 10 * MIN, YIELD_MS = 6 * SEC, FRESH_MS = MIN;

const bad = (m) => { throw new Refused(400, m); };
const KIND = {
  n: (v) => Number.isSafeInteger(v) && v >= 0, i: (v) => Number.isSafeInteger(v) && v >= -1, b: (v) => typeof v === "boolean",
  s: (v) => typeof v === "string", w: (v) => typeof v === "string" && v.length >= 1 && v.length <= MAX_TEXT,
};
/** One field of `o`: a missing one takes `dflt`, or refuses the whole message when it has none; a wrong one always refuses it. */
const field = (o, key, kind, dflt) => {
  const v = o[key];
  if (v === undefined || v === null) { if (dflt === undefined) bad(key); return dflt; }
  // Words are cut, not refused: the phones count characters their own ways, and one odd title must not lose a whole queue.
  return KIND[kind](v) ? (kind === "s" ? v.slice(0, MAX_TEXT).toWellFormed() : v) : bad(key);
};
const obj = (v, what) => (v && typeof v === "object" && !Array.isArray(v) ? v : bad(what));

// TrackRef's fields and types (ios/BandpassKit/Sources/BPModel/Play.swift), and nothing else: an unknown one is dropped (AC-28).
const REF = [["title", "s", ""], ["artist", "s", ""], ["artId", "n", 0], ["album", "s", ""], ["lead", "b", false], ["albumId", "n", 0], ["queued", "b", false],
  ["origin", "s", ""], ["scene", "i", -1], ["sceneName", "s", ""], ["pick", "i", 0], ["how", "s", ""], ["guest", "b", false]];
function ref(r) {
  obj(r, "ref");
  const out = { bandId: field(r, "bandId", "n"), type: r.type === "a" || r.type === "t" ? r.type : bad("type"), tralbumId: field(r, "tralbumId", "n"), trackId: field(r, "trackId", "n") };
  for (const [k, kind, d] of REF) out[k] = field(r, k, kind, d);
  return out;
}
const refs = (a) => Array.isArray(a) && a.length >= 1 && a.length <= MAX_TRACKS ? a.map(ref) : bad("refs");
const saved = (q) => { obj(q, "queue"); const items = refs(q.items); const index = field(q, "index", "n"); if (index >= items.length) bad("index"); return { source: field(q, "source", "s", ""), items, index, positionMs: field(q, "positionMs", "n") }; };

/** The closed list of presses (AC-28) and the fields each one carries. `v` only where the player judges a queue's age (AC-9). */
const PRESSES = {
  play: () => ({}), pause: () => ({}), next: () => ({}), previous: () => ({}), retry: () => ({}), yield: () => ({}),
  albumStep: (b) => ({ by: [-1, 1].includes(b.by) ? b.by : bad("by") }),
  seek: (b) => ({ ms: field(b, "ms", "n") }),
  jump: (b) => ({ v: field(b, "v", "n"), at: field(b, "at", "n") }), remove: (b) => ({ v: field(b, "v", "n"), at: field(b, "at", "n") }),
  move: (b) => ({ v: field(b, "v", "n"), from: field(b, "from", "n"), to: field(b, "to", "n") }), clear: (b) => ({ v: field(b, "v", "n") }),
  start: (b) => ({ queue: saved(b.queue) }),
  album: (b) => ({ refs: refs(b.refs), source: field(b, "source", "s", "") }),
  add: (b) => ({ refs: refs(b.refs), next: field(b, "next", "b", false) }),
};

export class Remote {
  constructor({ now = Date.now, valid = () => true } = {}) { Object.assign(this, { now, valid, fans: new Map(), total: 0, t0: now() }); }

  canOpen(fan, device) { return this.total < IN_ALL || Boolean(this.fans.get(fan)?.conns.has(device)); }

  /** A new held connection: it replaces its device's earlier one, the fan's oldest goes past six, and its first event is the state (AC-5). */
  live(conn) {
    const now = this.now(); const rec = this.rec(conn.fan);
    Object.assign(conn, { since: now, checked: now, sentQ: -1 });
    const old = rec.conns.get(conn.device);
    if (old) this.shut(rec, old);
    if (rec.conns.size >= PER_FAN) this.shut(rec, [...rec.conns.values()].find((c) => c.device !== rec.player?.device));
    this.fans.set(conn.fan, rec);                 // closing its only connection may have let the record go
    rec.conns.set(conn.device, conn); this.total++;
    if (rec.player?.device === conn.device) rec.player.goneAt = null;
    const you = rec.player?.device === conn.device;
    this.out(conn, this.view(rec, conn, you ? { you } : {}));
    this.watch(rec, you);
  }

  /** A connection that is gone (its socket closed, or it was shut here). */
  drop(conn) { const rec = this.fans.get(conn.fan); if (rec) this.unlist(rec, conn); }

  /** The player's post. Returns { ok } or { conflict: { player } } for a device that is not it (AC-2); a wrong body is refused whole. */
  state(fan, device, name, body) {
    obj(body, "body");
    const now = this.now(); let rec = this.fans.get(fan);
    if (body.end === true) { if (rec?.player?.device === device) this.over(rec); return { ok: true, now }; }
    const s = {
      claim: field(body, "claim", "b", false), v: field(body, "v", "n"), index: field(body, "index", "n"), positionMs: field(body, "positionMs", "n"), sounding: field(body, "sounding", "b"),
      starting: field(body, "starting", "b", false), durationMs: field(body, "durationMs", "n", 0), note: field(body, "note", "s", ""),
    };
    const queue = body.queue === undefined ? null : refs(body.queue); const source = field(body, "source", "s", "");
    const did = field(body, "did", "w", null); const no = field(body, "no", "b", false);
    const extra = did === null ? null : { plays: field(body, "plays", "n", 0), playedS: field(body, "playedS", "n", 0), heard: field(body, "heard", "b", false) };
    const p = rec?.player;
    if (!s.claim && p && p.device !== device) {
      const c = rec.conns.get(device); if (c) { c.sentQ = -1; this.out(c, this.view(rec, c)); }      // it thought it was the player: it has the queue to learn
      return { conflict: { player: p.name, now } };
    }
    if (!s.claim && !p && !s.sounding) return { ok: true, now };       // paused and unasked: a deploy's late post, nothing to take
    const taking = s.claim || !p;
    const q = queue ?? (taking ? [] : rec.queue);
    if (q.length ? s.index >= q.length : s.index !== 0) bad("index");
    rec ??= this.rec(fan);
    if (taking) {
      const old = p; rec.pending.clear(); rec.yield = null;
      rec.player = { device, name, goneAt: rec.conns.has(device) ? null : now };
      if (old && old.device !== device) for (const c of rec.conns.values()) if (c.device === old.device) this.out(c, { event: "lost", to: name });
    }
    if (queue || taking) { rec.queue = q; rec.source = source; rec.qn++; }
    if (s.sounding || rec.player.sounding || taking) rec.player.soundedAt = now;      // the ten minutes start at the pause, not at the last post before it
    Object.assign(rec.player, { v: s.v, index: s.index, positionMs: s.positionMs, sounding: s.sounding, starting: s.starting, durationMs: s.durationMs, note: s.note, at: now, quiet: false, quietAt: 0 });
    this.watch(rec, taking);
    let mine = null;
    if (did !== null) {
      const pend = rec.pending.get(did); rec.pending.delete(did);
      if (pend?.yield) { mine = { device: pend.device, extra }; if (no) rec.yield = null; }
    }
    this.cast(rec, { ...(did !== null ? { did } : {}), ...(no ? { no } : {}) }, mine);
    return { ok: true, now };
  }

  /** A remote's press, written to the player's connection and kept nowhere (AC-8). */
  press(fan, device, name, body) {
    obj(body, "body");
    const id = field(body, "id", "w"); const kind = body.press;
    if (typeof kind !== "string" || !Object.hasOwn(PRESSES, kind)) bad("press");
    const fields = PRESSES[kind](body);
    const now = this.now(); const rec = this.fans.get(fan); const to = rec?.player && rec.conns.get(rec.player.device);
    if (!to) throw new Refused(409, "no player");
    if (kind === "yield") { if (rec.yield && now - rec.yield.at < YIELD_MS) throw new Refused(409, "a move is under way"); rec.yield = { at: now }; }
    rec.pending.set(id, { device, at: now, yield: kind === "yield" });
    this.out(to, { event: "press", id, who: name, press: kind, ...fields });
    return { ok: true };
  }

  /** Every timed rule, from the clock it is given (AC-3, AC-17, AC-30). */
  tick(now = this.now()) {
    for (const rec of [...this.fans.values()]) {
      for (const c of [...rec.conns.values()]) {
        if (now - c.since >= HELD_MS) this.shut(rec, c);
        else if (now - c.checked >= CHECK_MS) {
          let ok = true; c.checked = now;
          try { ok = this.valid(c); } catch { c.checked += SEC - CHECK_MS; }      // a busy database: asked again in a second
          if (!ok) this.shut(rec, c);
        }
      }
      const p = rec.player;
      if (p) {
        let late = false;
        for (const [id, x] of rec.pending) if (now - x.at >= UNANSWERED) { rec.pending.delete(id); late = true; }
        if (!p.sounding && now - p.soundedAt >= PAUSED_OVER) this.over(rec);
        else if (p.quiet && now - p.quietAt >= QUIET_OVER) this.over(rec);
        else if (!p.quiet && (late || (p.sounding && rec.watched && now - Math.max(p.at, rec.watchedAt) >= QUIET_SOUNDING) || (p.goneAt !== null && now - Math.max(p.goneAt, p.at) >= QUIET_GONE))) {
          p.quiet = true; p.quietAt = now; this.cast(rec);
        }
      }
      const every = rec.conns.size >= 2 ? BEAT_PAIR : BEAT_ALONE;
      if (rec.conns.size && now - rec.beatAt >= every) { rec.beatAt = now; for (const c of rec.conns.values()) this.out(c, { event: "beat" }); }
      this.tidy(rec);
    }
  }

  // ---- inside ----
  rec(fan) {
    let r = this.fans.get(fan);
    if (!r) this.fans.set(fan, r = { conns: new Map(), player: null, queue: [], source: "", qn: 0, pending: new Map(), yield: null, watched: false, watchedAt: 0, beatAt: this.now() });
    return r;
  }
  /** The record goes when there is no player and no connection. */
  tidy(rec) { if (!rec.player && !rec.conns.size) for (const [k, v] of this.fans) if (v === rec) this.fans.delete(k); }
  out(conn, e) { try { conn.send({ ...e, now: this.now() }); } catch { /* a dead socket is dropped on its close */ } }
  shut(rec, conn) { this.unlist(rec, conn); try { conn.close(); } catch { /* already closed */ } }
  unlist(rec, conn) {
    if (rec.conns.get(conn.device) !== conn) return;
    rec.conns.delete(conn.device); this.total--;
    if (rec.player?.device === conn.device) rec.player.goneAt = this.now();
    this.watch(rec); this.tidy(rec);
  }
  /** `watched` goes to the player when a remote comes or goes, or `force`d to a new player. */
  watch(rec, force = false) {
    const p = rec.player; const on = Boolean(p) && [...rec.conns.keys()].some((d) => d !== p.device);
    if (on && !rec.watched) rec.watchedAt = this.now();
    const changed = on !== rec.watched; rec.watched = on;
    const c = p && rec.conns.get(p.device);
    if (c && (changed || force)) this.out(c, { event: "watched", on });
  }
  /** The state of a connection: what a device that is not the player needs. The queue goes once a version (AC-5). */
  view(rec, conn, over = {}) {
    const p = rec.player; const now = this.now();
    if (!p) return { event: "state", player: null, ...over, ...(now - this.t0 < FRESH_MS ? { fresh: true } : {}) };
    const sendQ = conn.sentQ !== rec.qn; conn.sentQ = rec.qn;
    return { event: "state", player: { name: p.name }, v: p.v, ...(sendQ ? { queue: rec.queue, source: rec.source } : {}), index: p.index, positionMs: p.positionMs, ageMs: now - p.at, sounding: p.sounding,
      starting: p.starting, durationMs: p.durationMs, note: p.note, ...(p.quiet ? { quiet: true } : {}), ...over };
  }
  /** `state` to every device but the player; `mine` adds the yield's figures to the one that pressed it. */
  cast(rec, over = {}, mine = null) {
    for (const c of rec.conns.values()) if (c.device !== rec.player?.device) this.out(c, this.view(rec, c, mine && mine.device === c.device ? { ...over, ...mine.extra } : over));
  }
  over(rec) {
    const was = rec.player.name;
    rec.player = null; rec.queue = []; rec.pending.clear(); rec.yield = null; rec.watched = false;
    this.cast(rec, { was }); this.tidy(rec);
  }
}
