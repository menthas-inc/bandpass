"""The person's followed bands/labels (dated) as a supply source: target shares by owned / followed-only / neither."""
import sys, sqlite3; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.bpdata import responses
from supply import world, person_meta, PIN

def followed(W):
    conn = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
    out = {}
    for p, b, _ in responses(conn, "following_bands"):
        if int(p.get("fan_id", 0)) == W.person:
            for f in b.get("followeers") or []:
                out[int(f["band_id"])] = ek.ms(pd.Timestamp(f["date_followed"]))
    return out

if __name__ == "__main__":
    W = world(); pband, plabel = person_meta(W); fol = followed(W)
    ab = W.meta.groupby("album")["band"].first().to_dict()
    lab = W.meta.groupby("album")["label"].first().to_dict()
    print("followed", len(fol), "of which owned bands/labels (ever)", len(set(fol) & (set(pband.values()) | set(plabel.values()))))
    tot = []
    allf = set()
    for G, c in ek.person_cases(W, "album"):
        T = c.origin
        keys = [k for k, at in W.owned.items() if at < T]
        ob = {pband[k] for k in keys if k in pband} | {plabel[k] for k in keys if k in plabel}
        fb = {b for b, t in fol.items() if t < T}
        allf |= fb - ob
        for t in c.targets:
            b = ab.get(t, "?"); b = int(b[1:]) if b[1:].isdigit() else None
            l = lab.get(t, ""); l = int(l[1:]) if l.startswith("l") else None
            cls = "owned" if (b in ob or l in ob) else "followed-only" if (b in fb or l in fb) else "neither"
            tot.append((c.tag, cls, t in G.ent_index))
    d = pd.DataFrame(tot, columns=["tag", "cls", "inG"])
    print(d[d.tag == "pre"].groupby("cls").agg(n=("inG", "size"), inG=("inG", "mean")))
    print("followed-not-owned bands before the last origin:", len(allf))
