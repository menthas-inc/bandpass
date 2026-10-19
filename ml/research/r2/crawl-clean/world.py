"""Shared setup for r2-crawl-clean: the pinned world (cached), the known-pi page samples and their design cells.

    from world import load, PIN
    C = load()   # dict: W, le (dated lists of the person's items), lists, cells, sampled, ...
"""
from __future__ import annotations
import csv, glob, hashlib, json, os, pickle, sqlite3, sys
from collections import Counter, defaultdict
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import lib.evalkit as ek

PIN = "/work/data/snapshots/crawl-20261017T222218.db"
# an exploration snapshot (after synthesis-r1 drained) is named on the command line as --snap=<file name>
EXPLORE = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--snap=")), None)
S184 = "/work/data/snapshots/crawl-20261017T184704.db"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
CACHE = os.path.join(OUT, f"world-{EXPLORE or 'pin'}.pkl")


def _requester_fans(snap, requester):
    conn = sqlite3.connect(f"file:{snap}?mode=ro", uri=True)
    q = ("select r.params, r.body from jobs j join responses r on r.id = j.response_id where r.endpoint = 'collection_items' "
         "and j.requester = ? and r.outcome = 'ok'")
    out = {}
    for p, b in conn.execute(q, (requester,)):
        q_ = json.loads(p)
        if "older_than_token" not in q_:
            out[int(q_["fan_id"])] = len(json.loads(b).get("items") or [])
    return out


def _design_r0_pool():
    """make_plan.py's off-world strata, recomputed on snapshot 184704 (fans not fetched and not in bg-round0's jobs),
    by its (duplicate-counting) shared; plus the same rule applied to designval's 200 off-world fans, who were excluded
    from that pool only because they had been fetched as a design sample themselves."""
    sys.path.insert(0, "/work")
    from lib import bpdata
    db = sqlite3.connect(f"file:{S184}?mode=ro", uri=True)
    x = bpdata.load_export()
    mine = {int(k[1:]) for k in list(x.owned.key) + list(x.wished)}
    fetched = {int(json.loads(p)["fan_id"]) for (p,) in db.execute("select params from responses where endpoint='collection_items' and outcome='ok'")}
    bg = {int(json.loads(p)["fan_id"]) for (p,) in db.execute("select params from jobs where requester='bg-round0'")}
    shared = Counter()
    for params, body in db.execute("select params, body from responses where endpoint='collectors' and outcome='ok'"):
        p, b = json.loads(params), json.loads(body)
        if p["tralbum_id"] in mine:
            for t in (b.get("thumbs") or b.get("results") or []):
                if t.get("fan_id") and t["fan_id"] != x.fan_id:
                    shared[int(t["fan_id"])] += 1
    lab = lambda s: "1" if s == 1 else "2-4" if s <= 4 else "5+"
    return shared, fetched, bg, lab


def build():
    snap = f"/work/data/snapshots/{EXPLORE}" if EXPLORE else PIN
    W = ek.load_world(snap)
    x = json.load(open(max(glob.glob("/work/data/exports/bandpass-export-*.json"), key=os.path.getmtime)))
    world = sorted(f["fanId"] for f in x["graph"]["fans"] if f["fanId"] != W.person)
    world_s = sorted(world, key=lambda i: hashlib.md5(f"round0:{i}".encode()).hexdigest())[:1000]
    pool = {int(f) for k, v in x["storage"].items() if k.startswith("collectors:") for f in v.get("fanIds", [])} - set(world) - {W.person}
    off_dv = [int(r["fan_id"]) for r in csv.DictReader(open("/work/research/r0/replay/out/offworld-design.csv"))]
    d0 = defaultdict(list)
    for r in csv.DictReader(open("/work/research/r0/synthesis/design-r0.csv")):
        if r["stratum"].startswith("offworld-overlap-"):
            d0[r["stratum"].split("-", 2)[2]].append((int(r["id"]), int(r["stratum_size"])))
    shared184, fetched184, bg184, lab = _design_r0_pool()
    d0pool = defaultdict(set)
    for f, s in shared184.items():
        if f not in fetched184 and f not in bg184:
            d0pool[lab(s)].add(f)
    sizes = {h: len(v) for h, v in d0pool.items()}
    for h, v in d0.items():
        assert sizes[h] == v[0][1], (h, sizes[h], v[0][1])   # the recomputed strata are make_plan's
        assert {f for f, _ in v} <= d0pool[h]
    le = W.edges[(W.edges.src == "list") & W.edges.key.isin(set(W.owned))].sort_values("t", ascending=False)
    U = set(le.fan.astype(int))
    # design cells over the open population U: world, and off-world by (in designval's pool, make_plan stratum or none)
    wset = set(world)
    cell = {}
    for f in U:
        if f in wset:
            cell[f] = "world"
            continue
        h = None
        for k, v in d0pool.items():
            if f in v:
                h = k
        if h is None and f in set(off_dv):
            h = lab(shared184.get(f, 1))       # designval's own sample: the stratum it would have had
        cell[f] = ("P" if f in pool else "N") + ":" + (h or "none")
    sampled = {f: "world" for f in world_s}
    for f in off_dv:
        sampled[f] = "dv"
    for h, v in d0.items():
        for f, _ in v:
            sampled[f] = "d0-" + h
    if EXPLORE:   # synthesis-r1's next population: current shared 5+, never covered by a job, pi 0.196
        for r in csv.DictReader(open("/work/research/r1/synthesis/design-r1.csv")):
            if r["part"] == "next-5plus" and int(r["id"]) in cell:
                sampled.setdefault(int(r["id"]), "r1-next5")
    pages = _requester_fans(snap, "round0-pages100") | _requester_fans(snap, "r0-replay") | _requester_fans(snap, "synthesis-r0") | (_requester_fans(snap, "synthesis-r1") if EXPLORE else {})
    sampled = {f: s for f, s in sampled.items() if f in pages}     # an answered first page (empty = private, y = 0)
    C = dict(W=W, le=le, U=U, cell=cell, sampled=sampled, n_items=pages, world=world, world_s=world_s, pool=pool, off_dv=off_dv,
             sizes184=sizes)
    pickle.dump(C, open(CACHE, "wb"), protocol=5)
    return C


def load():
    if os.path.exists(CACHE):
        return pickle.load(open(CACHE, "rb"))
    return build()


if __name__ == "__main__":
    C = load()
    W = C["W"]
    cc = Counter(C["cell"].values())
    sc = Counter((C["cell"].get(f, "notU"), s) for f, s in C["sampled"].items())
    print("person", W.person, "min_shared", W.min_shared, "U", len(C["U"]), "strata184", C["sizes184"])
    print("cells", sorted(cc.items()))
    print("sampled by (cell, source)", sorted(sc.items()))
    print("sampled with >0 items", sum(C["n_items"].get(f, 0) > 0 for f in C["sampled"]), "of", len(C["sampled"]))
    for unit in ("album",):
        q = [c for _, c in ek.person_cases(W, unit, edges=W.edges[W.edges.src == "list"].head(1))]
        print("quarterly origins", [(pd.Timestamp(c.origin, unit="ms").date().isoformat(), c.tag, len(c.targets)) for c in q])
        k = [c for _, c in ek.person_cases(W, unit, origins=ek.cart_origins(W), edges=W.edges[W.edges.src == "list"].head(1))]
        print("cart origins since 2024", len(k), [(c.tag, len(c.targets)) for c in k])
