"""Inclusion log for every fan in the graph: why and from where it was fetched, with a design probability where one exists.

Writes out/inclusion.csv.gz: fan_id, path, requester, reason, via_key, shared, n_lists, overlap_rank, fetched_at, pi
  path:  ego-overlap (the shipped pass, top fans by shared items: deterministic, pi = 1 inside the cutoff, 0 outside)
         ego-overlap+pages100 (also in round 0's hash sample of 1,000 of the 5,000: pi = 1000/5000 given ego-overlap)
         out-of-ego (r0-replay: discover genre -> random release -> random buyer; pi from the two stages)
ml/bin/py research/r0/replay/inclusion.py [snapshot path]
"""
from __future__ import annotations
import hashlib, json, os, sys
from collections import defaultdict
sys.path.insert(0, "/work"); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pandas as pd
from lib.bpdata import load_export, snapshot

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")


def main(snap=None):
    x = load_export()
    st = x.raw["storage"]
    when = {r.key: r.purchased_at for r in x.owned.itertuples()}
    seeds = sorted(when, key=lambda k: -(when[k] or 0))
    lists = {k[len("collectors:"):]: v.get("fanIds", []) for k, v in st.items() if k.startswith("collectors:")}
    member = defaultdict(list)
    for key in seeds + x.wished:
        for f in lists.get(key, []):
            member[int(f)].append(key)
    fans = x.fans.copy()
    fans["overlap_rank"] = fans.shared.rank(ascending=False, method="min")
    sample = set(sorted((int(f) for f in fans.fan_id if f != x.fan_id), key=lambda i: hashlib.md5(f"round0:{i}".encode()).hexdigest())[:1000])
    rows = []
    for r in fans.itertuples():
        f = int(r.fan_id)
        m = member.get(f, [])
        rows.append({"fan_id": f, "path": "ego-overlap+pages100" if f in sample else ("ego-" + str(r.source)), "requester": "extension-pass" + (" round0-pages100" if f in sample else ""),
                     "reason": f"shared {r.shared} with the person's items (top-5,000 cutoff)", "via_key": m[0] if m else None, "shared": r.shared,
                     "n_lists": len(m), "overlap_rank": r.overlap_rank, "fetched_at": r.fetched_at, "pi": 1.0,  # deterministic and path dependent: no design weight exists for it
                     "pi_pages100": 1000 / len(fans) if f in sample else 0.0})
    if snap is not None or os.path.exists(os.path.join(OUT, "ego-out-design.csv")):
        d = pd.read_csv(os.path.join(OUT, "ego-out-design.csv"))
        ego = set(fans.fan_id.astype(int))
        for r in d.itertuples():
            rows.append({"fan_id": int(r.fan_id), "path": "out-of-ego" + (" (also ego)" if int(r.fan_id) in ego else ""), "requester": "r0-replay",
                         "reason": f"random buyer of random release from discover rand slice '{r.tag}'", "via_key": r.release, "shared": None, "n_lists": None,
                         "overlap_rank": None, "fetched_at": None, "pi": r.pi, "pi_pages100": r.pi})
    p = os.path.join(OUT, "offworld-design.csv")
    if os.path.exists(p):
        for r in pd.read_csv(p).itertuples():
            rows.append({"fan_id": int(r.fan_id), "path": "off-world", "requester": "r0-replay",
                         "reason": f"uniform draw over the person's list buyers the overlap crawl never fetched (shared {r.shared})", "via_key": None,
                         "shared": r.shared, "n_lists": None, "overlap_rank": None, "fetched_at": None, "pi": r.pi, "pi_pages100": r.pi})
    out = pd.DataFrame(rows)
    os.makedirs(OUT, exist_ok=True)
    out.to_csv(os.path.join(OUT, "inclusion.csv.gz"), index=False)
    print(out.path.value_counts().to_string())
    print("shared quantiles", out.shared.quantile([0, .1, .5, .9, 1]).to_dict())


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)
