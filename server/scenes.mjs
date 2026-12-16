// Scenes on the server (spec 031): a fan's cut of the atlas, membership lookups for list filters, search, and a scene's radio.
// Read-only: an ask writes nothing, anywhere (BP-6). <data>/scenes2/atlas.db (written by ml/jobs/scenes2.py, taken by take.mjs)
// holds `node(id, parent, level, size)`, `album(id, node, buyers, frozen)`, `name(node, name, sentence, aliases, flags)` and
// `radio(node, rank, album, buyers)`. Title/artist/art/track for a radio list are not in the atlas: they are read live from
// <data>/like/index.db's own `ent` table, through a second small read-only handle opened here (not a change to like.mjs),
// reopened on its own inode swap the same way server/taste.mjs's `Night` reopens on the vectors file's.
import crypto from "node:crypto";
import fs from "node:fs";
import zlib from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { Refused } from "./wire.mjs";

// Spec 034: "kind/subgroup" -> { scene id: the name it was sorted under }, read by hand (design/android/radio/README.md).
const KINDS = JSON.parse(fs.readFileSync(new URL("./scene-kinds.json", import.meta.url)));
const SLICE = 250;           // keys read between two looks at the deadline and the socket

const turn = () => new Promise((resolve) => setImmediate(resolve));

/** A key as the atlas's `album.id` keys it: an album's id, or minus a track's sold on its own. */
function albumId(key) { const n = Number(key.slice(1)); return key[0] === "t" ? -n : n; }
/** The reverse, for a radio row. */
function keyOf(id) { return id < 0 ? `t${-id}` : `a${id}`; }

/** The node a leaf (or any node) belongs to in a cut: its nearest ancestor there, itself included, else `undefined`.
 *  The JS port of `cut.py`'s `assign()` — a parent-pointer walk, not a call into Python. */
function assign(parent, cutSet, node) {
  let n = node;
  while (n !== undefined && n >= 0) {
    if (cutSet.has(n)) return n;
    n = parent.get(n);
  }
  return undefined;
}

/** One atlas file, open read-only, with its statements and its in-memory indexes (the parent walk and the search index):
 *  loaded once per open, not per request (≈13,700 nodes, 1,338 of them named — costs nothing). */
class AtlasNight {
  constructor(file, ino) {
    this.ino = ino; this.users = 0; this.stale = false;
    this.db = new DatabaseSync(file, { readOnly: true });
    try {
      this.db.exec("pragma trusted_schema = off; pragma cache_size = -16384");
      const meta = Object.fromEntries(this.db.prepare("select k, v from meta").all().map((r) => [r.k, r.v]));
      this.builtAt = meta.built_at;
      if (!Number.isFinite(this.builtAt)) throw new Error("no built_at");
      this.parent = new Map();
      for (const r of this.db.prepare("select id, parent from node").all()) this.parent.set(r.id, r.parent >= 0 ? r.parent : undefined);
      this.album = this.db.prepare("select node from album where id = ?");
      this.radioOf = this.db.prepare("select album from radio where node = ? order by rank limit ?");
      const names = new Map();
      for (const r of this.db.prepare("select node, name, sentence, aliases, flags from name").all()) {
        let aliases = [], flags = [];
        try { aliases = JSON.parse(r.aliases); } catch { /* kept empty */ }
        try { flags = JSON.parse(r.flags); } catch { /* kept empty */ }
        names.set(r.node, { name: r.name, sentence: r.sentence ?? "", aliases: Array.isArray(aliases) ? aliases : [], flags: Array.isArray(flags) ? flags : [] });
      }
      this.names = names;
      // The search index: every *named* node not flagged "not-a-scene" (the task description: an unnamed node has nothing to match).
      const node = new Map(this.db.prepare("select id, level, size from node").all().map((r) => [r.id, r]));
      this.index = [];
      for (const [id, nm] of names) {
        if (nm.flags.includes("not-a-scene")) continue;
        this.index.push({ id, name: nm.name, sentence: nm.sentence, aliases: nm.aliases, tier: nm.flags.includes("blob") || nm.flags.includes("catchall") ? 1 : 0, size: node.get(id)?.size ?? 0, mixed: nm.flags.includes("catchall") });
      }
    } catch (e) { this.db.close(); throw e; }
  }
  /** `node`'s own name, or its nearest named ancestor's; the file's own honest fallback past the last named hop. */
  named(node) {
    let n = node;
    while (n !== undefined) {
      const nm = this.names.get(n);
      if (nm) return { id: n, name: nm.name, sentence: nm.sentence };
      n = this.parent.get(n);
    }
    return { id: node, name: `Scene ${node}`, sentence: "" };
  }
}

/** One index/index.db file, open read-only, for a radio list's title/artist/art/track alone: no walk, no buyer count. */
class EntNight {
  constructor(file, ino) {
    this.ino = ino; this.users = 0; this.stale = false;
    this.db = new DatabaseSync(file, { readOnly: true });
    try { this.db.exec("pragma trusted_schema = off; pragma cache_size = -4096"); this.q = this.db.prepare("select title, artist, band, art, track, released from ent where type = ? and item = ?"); }
    catch (e) { this.db.close(); throw e; }
  }
}
class Ents {
  constructor(file) { this.file = file; this.night = null; }
  open() {
    let ino; try { ino = fs.statSync(this.file).ino; } catch { return null; }
    if (this.night?.ino !== ino) {
      let next; try { next = new EntNight(this.file, ino); } catch { return null; }
      const old = this.night; this.night = next;
      if (old) { old.stale = true; if (!old.users) old.db.close(); }
    }
    return this.night;
  }
  /** The card for an album key, or `null` for one with no row, or no title to draw (same rule as like.mjs's own cards). */
  card(id) {
    const n = this.open(); if (!n) return null;
    n.users++;
    try { const row = n.q.get(id < 0 ? "t" : "a", Math.abs(id)); return row?.title ? row : null; } finally { if (!--n.users && n.stale) n.db.close(); }
  }
}

export class Atlas {
  constructor(file, likeFile, kinds = KINDS) {
    this.file = file; this.night = null; this.bad = null; this.ents = new Ents(likeFile);
    this.kindsTag = crypto.createHash("sha256").update(JSON.stringify(kinds)).digest("hex").slice(0, 8);
    this.kindOf = new Map(Object.entries(kinds).flatMap(([k, of]) => { const [kind, sub] = k.split("/"); return Object.entries(of).map(([id, name]) => [Number(id), { kind, sub, name }]); }));
  }
  /** The file as it is now: opened again when a night has replaced it. An ask under way keeps the one it began with. */
  open() {
    let ino; try { ino = fs.statSync(this.file).ino; } catch { throw new Refused(404, "none"); }
    if (this.bad === ino) throw new Refused(404, "none");
    if (this.night?.ino !== ino) {
      let next; try { next = new AtlasNight(this.file, ino); } catch { this.bad = ino; throw new Refused(404, "none"); }
      const old = this.night; this.night = next; this.bad = null;
      if (old) { old.stale = true; if (!old.users) old.db.close(); }
    }
    return this.night;
  }

  /**
   * `keys`: album/track keys (tasteBody's shape); `cutSet`: Set<number> of the asking fan's own cut node ids, empty if they
   * have none yet. One point read a key; `deadline`/`closed` are looked at before the first and every 250 after.
   */
  async membership(keys, cutSet, { deadline = Infinity, closed = () => false } = {}) {
    const n = this.open(); n.users++;
    try {
      const check = () => { if (closed()) throw new Refused(400, "cut off"); if (Date.now() > deadline) throw new Refused(503, "deadline"); };
      check();
      const out = [];
      for (let i = 0; i < keys.length; i++) {
        if (i && i % SLICE === 0) { await turn(); check(); }
        const key = keys[i], row = n.album.get(albumId(key));
        if (!row) { out.push({ key, status: "unknown" }); continue; }
        if (row.node === -1) { out.push({ key, status: "unplaced" }); continue; }
        const entry = { key, status: "placed", leaf: row.node };
        const cut = assign(n.parent, cutSet, row.node);
        if (cut !== undefined) entry.cut = cut;
        out.push(entry);
      }
      return { built_at: n.builtAt, keys: out };
    } finally { if (!--n.users && n.stale) n.db.close(); }
  }

  /** Spec 032: the search index whole, for a client that searches on its own (nothing typed leaves it), made once a file:
   *  its body, gzipped body, count, and a tag naming the file itself (its inode) and the sort, so a night written again is never a 304.
   *  Spec 034: `kind` and `sub` where the scene is sorted under the name it has now (a rebuilt atlas gives an old id to another scene), `mixed` on a catch-all. */
  names() {
    const n = this.open();
    if (!n.namesOut) {
      const sorted = (e) => { const k = this.kindOf.get(e.id); return k?.name === e.name ? { kind: k.kind, sub: k.sub } : {}; };
      const body = Buffer.from(JSON.stringify({ built_at: n.builtAt, scenes: n.index.map((e) => ({ id: e.id, name: e.name, sentence: e.sentence, aliases: e.aliases, tier: e.tier, size: e.size, ...sorted(e), ...(e.mixed ? { mixed: true } : {}) })) }));
      n.namesOut = { body, gz: zlib.gzipSync(body), count: n.index.length, etag: `"${n.builtAt}-${n.ino}-${this.kindsTag}"` };
    }
    return n.namesOut;
  }

  /** Whether `names()` has this radio. */
  lists(id) { return this.open().index.some((e) => e.id === id); }

  /** `nodeId`'s top 200 by buyers, each looked up live against `like/index.db`'s own `ent` table; a row with no card there is
   *  dropped, counted in `dropped`, not shown blank. `{ albums: [] }` for a node id the atlas does not have. */
  radio(nodeId) {
    const n = this.open();
    const named = n.names.has(nodeId) || n.parent.has(nodeId) ? n.named(nodeId) : { name: null };
    const albums = []; let dropped = 0;
    for (const r of n.radioOf.all(nodeId, 200)) {
      const card = this.ents.card(r.album);
      if (!card) { dropped++; continue; }
      albums.push({ key: keyOf(r.album), title: card.title, ...(card.artist !== null ? { artist: card.artist } : {}), ...(card.band !== null ? { band: card.band } : {}), ...(card.art !== null ? { art: card.art } : {}), ...(card.track !== null ? { track: card.track } : {}), ...(card.released !== null ? { released: card.released } : {}) });
    }
    return { built_at: n.builtAt, id: nodeId, name: named.name, dropped, albums };
  }
}
