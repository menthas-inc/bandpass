"""The scenes atlas in production (spec 031, docs/specs/031-scenes-atlas/impl-spec.md): the frozen tree plus weekly
placement, and everyone's nightly cut.

    python ml/jobs/scenes2.py place               weekly (nightly-server.sh, Sundays): bootstrap once, then place new albums
    python ml/jobs/scenes2.py cuts --fans 1,2      nightly: every listed fan's cut, from this release

Reads ml/research/scenes2/cut.py unmodified for the algorithm (Tree, cut_share); nothing here reclusters, retrains,
or changes the frozen tree.npz/albums.npz once bootstrapped. DATA_DIR and BANDPASS_KEEP name the server's data
folder and the jobs' own kept volume, the same as every other jobs script (ml/jobs/cg.py's own convention).
"""
from __future__ import annotations
import json, os, shutil, sqlite3, struct, sys, time
import numpy as np, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "research", "scenes2"))
sys.path.insert(0, os.path.join(HERE, "..", "dataset"))
import cut  # noqa: E402
from like_index import release_dir  # noqa: E402

ARM = "ee592b54f0f0"
# The weekly placement vote's thresholds (feature-spec "What"): 2 of an album's nearest 5 frozen-placed neighbours
# agreeing on one sub-leaf. Swapped in from the draft's "≥3 neighbours, >50% majority" after task 6's hit-rate
# check measured 44% against real data, too low to be useful; this rule measures 83% (impl-spec.md, "Placement's
# hit rate — measured").
TOP_N, MIN_AGREE = 5, 2
SCHEMA = """
create table meta(k text primary key, v);
create table node(id integer primary key, parent integer, level integer, size integer);
create table album(id integer primary key, node integer, buyers integer, frozen integer);
create table name(node integer primary key, name text, sentence text, aliases text, flags text);
create table radio(node integer, rank integer, album integer, buyers integer, primary key (node, rank));
"""


def data_dir(): return os.environ.get("DATA_DIR", "/data")
def keep_dir(): return os.environ.get("BANDPASS_KEEP", "/keep")
def atlas_path(): return os.path.join(keep_dir(), "scenes2", "atlas.db")
def source_dir(): return os.path.join(data_dir(), "scenes2", "source")


def neighbours(blob: bytes, limit: int = 20) -> list:
    """Up to `limit` ids from a `near` row: 8-byte little-endian int64, nearest first, stopping at the first zero
    (server/taste.mjs's own `neighbours()`, ported, read as untrusted: a short or ragged blob just yields fewer)."""
    blob = blob or b""
    out = []
    for i in range(0, min(len(blob), 800) - len(blob) % 8, 8):
        v = struct.unpack_from("<q", blob, i)[0]
        if v == 0: break
        out.append(v)
        if len(out) >= limit: break
    return out


def _meta(db) -> dict: return dict(db.execute("select k, v from meta").fetchall())
def _set_meta(db, **kv): db.executemany("insert into meta values (?, ?) on conflict(k) do update set v = excluded.v", list(kv.items()))


def _levels(parent) -> list:
    """Each node's height above the nodes with no children of their own: by construction (a linkage tree built
    bottom-up, same as scipy's) a node's children always have a lower id than it does, so one pass in increasing
    id order already has every child's level ready. The childless nodes are exactly the sub-leaves (every leaf
    has at least one — the "whole leaf becomes one sub-leaf" case when it is too small to split), so those come
    out at level 0 and a leaf at level 1, matching the node table's own "level 0 at a leaf/sub-leaf" convention."""
    n = len(parent)
    children: dict = {}
    for i in range(n):
        p = int(parent[i])
        if p >= 0: children.setdefault(p, []).append(i)
    level = [0] * n
    for i in range(n):
        ch = children.get(i)
        level[i] = 1 + max(level[c] for c in ch) if ch else 0
    return level


def bootstrap(db, source: str) -> None:
    """First run ever: the frozen tree and its own placements, straight from the research build's own tree.npz and
    albums.npz (arm.py's output) — never read again once there is a row (album.id is the table's primary key)."""
    tree = np.load(os.path.join(source, "tree.npz")); albums = np.load(os.path.join(source, "albums.npz"))
    parent, leaf = tree["parent"], tree["leaf"]
    level = _levels(parent)
    db.executemany("insert into node values (?, ?, ?, 0)", [(n, int(parent[n]), level[n]) for n in range(len(parent))])
    ids, buyers = albums["id"], albums["buyers"]
    # Invariant (impl-spec "Invariants cut.py requires"): leaf[i] is already a sub-leaf id (0..F-1) by construction,
    # never a coarse-leaf or upper node id — this is what makes it safe to use directly as album.node.
    db.executemany("insert into album values (?, ?, ?, ?)", [(int(ids[i]), int(leaf[i]), int(buyers[i]), 1 if leaf[i] >= 0 else 0) for i in range(len(ids))])


def _vote(db, vectors_path: str) -> None:
    """Place every unplaced-or-unknown album by agreement among its frozen-placed neighbours (feature-spec "What"):
    scanning its near-list nearest first, collect its nearest TOP_N neighbours that are themselves frozen-placed
    (not the nearest TOP_N of any kind, then filtered to frozen), and place it if at least MIN_AGREE of those agree
    on one sub-leaf. A neighbour placed by an earlier week's vote never counts (only `frozen = 1` does), so one bad
    guess can never cascade into another. A tied vote goes to the leaf whose own nearest frozen voter is closest,
    never to dict order."""
    if not os.path.exists(vectors_path): return
    vdb = sqlite3.connect(f"file:{vectors_path}?mode=ro", uri=True)
    try:
        if not vdb.execute("select name from sqlite_master where name = 'near'").fetchone(): return
        known = dict(db.execute("select id, node from album"))
        for (album_id,) in vdb.execute("select id from album").fetchall():
            node = known.get(album_id)
            if node is not None and node >= 0: continue    # already placed, by the frozen build or an earlier week
            row = vdb.execute("select v from near where id = ?", (album_id,)).fetchone()
            votes: dict = {}   # sub-leaf -> [count, nearest voting rank]
            if row:
                frozen_seen = 0
                for rank, nb in enumerate(neighbours(row[0])):
                    if frozen_seen >= TOP_N: break
                    nr = db.execute("select node, frozen from album where id = ?", (nb,)).fetchone()
                    if nr and nr[1] == 1 and nr[0] is not None and nr[0] >= 0:
                        frozen_seen += 1
                        entry = votes.setdefault(nr[0], [0, rank])
                        entry[0] += 1
            winner = None
            if votes:
                top_count = max(v[0] for v in votes.values())
                tied = [leaf for leaf, v in votes.items() if v[0] == top_count]
                top = tied[0] if len(tied) == 1 else min(tied, key=lambda leaf: votes[leaf][1])
                if top_count >= MIN_AGREE: winner = top
            # Known to the atlas either way (AC-4 "unplaced" vs "unknown"): a candidate that fails to place still
            # gets a row, at node -1, so a later week tries it again instead of it staying forever "unknown".
            if node is None: db.execute("insert into album values (?, ?, 0, 0)", (album_id, winner if winner is not None else -1))
            elif winner is not None: db.execute("update album set node = ? where id = ?", (winner, album_id))
    finally:
        vdb.close()


def _buyers(db, data: str) -> None:
    """Every placed album's buyer count, from the night's own newest release (night_report.py's own `release()`
    convention: a purchase is a fan and an album, deduplicated).
    shortcut: a stand-alone track sold on its own (a negative album id) is not in collection.parquet by album, so
    its buyers stay whatever they were (0, until placed); upgrade trigger: if radio or search ever need a fresh
    track-level count, read it from like_index.py's own `ent` table instead of recomputing this join."""
    try: rel = release_dir(data)
    except FileNotFoundError: return
    c = pd.read_parquet(os.path.join(rel, "tables", "collection.parquet"), columns=["fan_id", "album", "purchased"])
    c = c[c.purchased.notna()].drop_duplicates(["fan_id", "album"])
    buyers = c.groupby("album").size()
    db.executemany("update album set buyers = ? where id = ?", [(int(n), int(a)) for a, n in buyers.items()])


def _radio(db) -> None:
    """Bottom-up: every node's top 200 by buyers, over every album under it — its own directly-placed albums plus
    its children's own top 200 each (merging already-truncated lists is enough: nothing outside a child's top 200
    could ever beat something inside another child's top 200 into the parent's)."""
    db.execute("delete from radio")
    rows = db.execute("select id, parent, level from node order by level asc").fetchall()
    children: dict = {}
    for nid, parent, _ in rows: children.setdefault(parent, []).append(nid)
    lists: dict = {}
    sizes: dict = {}
    for nid, parent, _ in rows:
        own = db.execute("select id, buyers from album where node = ? order by buyers desc", (nid,)).fetchall()
        merged = list(own)
        own_total = sum(b for _, b in own)
        for c in children.get(nid, []): merged += lists.get(c, []); own_total += sizes.get(c, 0)
        merged.sort(key=lambda t: -t[1])
        lists[nid] = merged[:200]; sizes[nid] = own_total
    for nid, top in lists.items():
        db.executemany("insert into radio values (?, ?, ?, ?)", [(nid, rank, album, buyers) for rank, (album, buyers) in enumerate(top)])
        db.execute("update node set size = ? where id = ?", (sizes[nid], nid))


def _apply_names(db, names_path: str) -> None:
    """Every entry with a `name` becomes a row; a `same_as` entry and a malformed entry get none (impl-spec
    "Names" / "Failure modes": skipped, not fatal — the node falls back to its nearest named ancestor at query
    time, in `cuts()` here and in the server's own walk)."""
    try:
        with open(names_path) as f: entries = json.load(f)
    except (OSError, ValueError): return
    if not isinstance(entries, dict): return
    rows = []
    for node_id, e in entries.items():
        if not (isinstance(node_id, str) and node_id.isdigit() and isinstance(e, dict)): continue
        name = e.get("name")
        if not isinstance(name, str) or not name or len(name) > 200: continue
        sentence, aliases, flags = e.get("sentence"), e.get("aliases"), e.get("flags")
        sentence = sentence if isinstance(sentence, str) else ""
        aliases = aliases if isinstance(aliases, list) and all(isinstance(a, str) for a in aliases) else []
        flags = flags if isinstance(flags, list) and all(isinstance(f, str) for f in flags) else []
        rows.append((int(node_id), name, sentence, json.dumps(aliases), json.dumps(flags)))
    db.execute("delete from name")
    db.executemany("insert into name values (?, ?, ?, ?, ?)", rows)


def place() -> dict:
    """Weekly: bootstrap once from the uploaded frozen files, then vote on every unplaced or unknown album from
    this night's own vectors.db. Returns {"placed": n, "waiting": n} for the operator's account (AC-10)."""
    # The work is done on $DATA's copy, which the night also publishes; /keep is only ever replaced whole, at the end, so a
    # container taken back halfway (Modal, 2026-12-06) leaves last week's atlas as it was, not a page-torn one beside a journal.
    kept = atlas_path(); path = os.path.join(data_dir(), "scenes2", "atlas.db")
    os.makedirs(os.path.dirname(path), exist_ok=True); os.makedirs(os.path.dirname(kept), exist_ok=True)
    for x in (path, path + "-journal"):
        if os.path.exists(x): os.remove(x)
    if os.path.exists(kept):
        shutil.copy2(kept, path)
        # A journal left by a placement killed before this fix goes with it, so opening the copy rolls that placement back.
        if os.path.exists(kept + "-journal"): shutil.copy2(kept + "-journal", path + "-journal")
    first = not os.path.exists(path)
    db = sqlite3.connect(path); done = False
    try:
        if first:
            db.executescript(SCHEMA)
            src = source_dir()
            if not (os.path.exists(os.path.join(src, "tree.npz")) and os.path.exists(os.path.join(src, "albums.npz"))):
                db.commit(); done = True
                return {"placed": 0, "waiting": 0}     # the upload hasn't run yet: nothing to bootstrap from
            bootstrap(db, src)
        _vote(db, os.path.join(data_dir(), "vectors", "vectors.db"))
        _buyers(db, data_dir())
        _radio(db)
        names_path = os.path.join(source_dir(), "names.json")
        if os.path.exists(names_path):
            names_at = int(os.path.getmtime(names_path) * 1000)
            if _meta(db).get("names_at") != names_at:
                _apply_names(db, names_path); _set_meta(db, names_at=names_at)
        try: rel = os.path.basename(release_dir(data_dir()))
        except FileNotFoundError: rel = _meta(db).get("release") or ""
        _set_meta(db, built_at=int(time.time() * 1000), release=rel, arm=ARM)
        placed = db.execute("select count(*) from album where node >= 0").fetchone()[0]
        waiting = db.execute("select count(*) from album where node is null or node < 0").fetchone()[0]
        db.commit(); done = True
    finally:
        db.close()
        if done:
            tmp = kept + ".tmp"; shutil.copy2(path, tmp)
            if os.path.exists(kept + "-journal"): os.remove(kept + "-journal")     # never left beside a new file: it would be rolled into it
            os.replace(tmp, kept)
    out = {"placed": placed, "waiting": waiting}
    out_dir = os.path.join(data_dir(), "scenes2"); os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, "place.json.tmp"), "w") as f: json.dump(out, f)
    os.replace(os.path.join(out_dir, "place.json.tmp"), os.path.join(out_dir, "place.json"))
    return out


def cuts(fans: list) -> dict:
    """Nightly: every fan's cut, written fresh from their collection as of this release (AC-1), v2 shape. Also
    refreshes $DATA/scenes2/atlas.db from /keep so this step has a local file to build a Tree from — not what
    decides whether the server gets a new atlas (that is `after atlas` in the shell script, on a week place()
    actually ran; see impl-spec "Step order")."""
    src = atlas_path(); out_db = os.path.join(data_dir(), "scenes2", "atlas.db")
    os.makedirs(os.path.dirname(out_db), exist_ok=True)
    if os.path.exists(src):
        tmp = out_db + ".tmp"; shutil.copy2(src, tmp); os.replace(tmp, out_db)
    if not os.path.exists(out_db): return {"fans": 0}
    db = sqlite3.connect(f"file:{out_db}?mode=ro", uri=True)
    try:
        rows = db.execute("select id, parent, level from node order by id").fetchall()
        n = len(rows)
        parent = np.full(n, -1, dtype="int64"); level = [0] * n
        for nid, p, lv in rows: parent[nid] = p if p is not None else -1; level[nid] = lv
        pop = np.zeros(n, dtype="float64")
        for album_id, node, buyers in db.execute("select id, node, buyers from album where node >= 0"): pop[node] += buyers or 0
        tree = cut.Tree(parent, pop)
        named = dict(db.execute("select node, name from name"))
        try: rel = release_dir(data_dir())
        except FileNotFoundError: rel = None
        collection = pd.read_parquet(os.path.join(rel, "tables", "collection.parquet"), columns=["fan_id", "album", "purchased"]) if rel else None
        written = 0
        for fan in fans:
            hist = np.zeros(n, dtype="float64")       # unweighted (impl-spec invariant 2): one purchase, one count
            if collection is not None:
                mine = collection[(collection.fan_id == fan) & collection.purchased.notna()].album.dropna().unique()     # a track sold on its own has no album
                for album_id in mine:
                    r = db.execute("select node from album where id = ?", (int(album_id),)).fetchone()
                    if r and r[0] is not None and r[0] >= 0: hist[r[0]] += 1
            front = cut.cut_share(tree, hist, k=20)
            counts = tree.totals(hist)
            seen, out_nodes = set(), []
            for node in front:
                a = int(node)
                while a >= 0 and a not in named: a = int(parent[a])
                name = named.get(a, f"Scene {node}")
                label = name if name not in seen else f"{name} ({node})"
                seen.add(name)
                out_nodes.append({"id": int(node), "name": label, "sentence": "", "level": int(level[node]), "count": int(counts[node])})
            doc = {"v": 2, "built_at": int(time.time() * 1000), "nodes": out_nodes}
            p = os.path.join(data_dir(), "scenes", f"{fan}.json"); os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p + ".tmp", "w") as f: json.dump(doc, f)
            os.replace(p + ".tmp", p)
            written += 1
        return {"fans": written}
    finally:
        db.close()


if __name__ == "__main__":
    a = sys.argv[1:]
    if a == ["place"]:
        print("place", json.dumps(place())); sys.exit(0)
    elif a[:1] == ["cuts"] and len(a) == 3 and a[1] == "--fans":
        print("cuts", json.dumps(cuts([int(f) for f in a[2].split(",") if f]))); sys.exit(0)
    print(__doc__); sys.exit(2)
