"""Load the pinned world once and cache it (pickle), plus the exposure side data: followed bands (dated), release dates,
page provenance (which requester's job fetched each fan's page)."""
import sys, os, json, pickle, sqlite3
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
from lib.bpdata import responses
PIN = "/work/data/snapshots/crawl-20261017T222218.db"
D = "/work/research/r2/attack-pop/"
P = D + "world.pkl"

def build():
    W = ek.load_world(PIN)
    con = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
    fb = {}
    for p, b, _ in responses(con, "following_bands"):
        if int(p.get("fan_id", 0)) == W.person:
            for f in b.get("followeers") or []:
                fb[int(f["band_id"])] = ek.ms(pd.Timestamp(f["date_followed"]))
    rel = {}
    for p, b, _ in responses(con, "tralbum_details"):
        k = f"{p['tralbum_type']}{p['tralbum_id']}"
        if b.get("release_date"):
            rel.setdefault(k, int(b["release_date"]) * 1000 if str(b["release_date"]).isdigit() else ek.ms(pd.Timestamp(b["release_date"])))
    for p, b, _ in responses(con, "band_details"):
        for d in b.get("discography") or []:
            k = f"{d.get('item_type', 'a')[0]}{d.get('item_id')}"
            if d.get("release_date"):
                try:
                    rel.setdefault(k, ek.ms(pd.Timestamp(d["release_date"])))
                except Exception:
                    pass
    prov = {}
    for req, params in con.execute("select requester, params from jobs where endpoint='collection_items' and state='done'"):
        f = int(json.loads(params)["fan_id"]); prov.setdefault(f, set()).add(req)
    return W, fb, rel, prov

def load():
    if os.path.exists(P):
        return pickle.load(open(P, "rb"))
    out = build(); pickle.dump(out, open(P, "wb")); return out

if __name__ == "__main__":
    W, fb, rel, prov = load()
    print("edges", len(W.edges), W.edges.src.value_counts().to_dict(), "pages100", len(W.pages100), "follows", len(W.follows), "unknown-date", sum(v == 0 for v in W.follows.values()))
    print("followed bands", len(fb), "oldest", pd.Timestamp(min(fb.values()), unit="ms") if fb else None, "release dates", len(rel))
    from collections import Counter
    print(Counter(frozenset(v) for f, v in prov.items() if f in W.pages100).most_common(12))
    print("min_shared", W.min_shared)
