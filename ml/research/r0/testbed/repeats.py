"""H8 (prereg addendum 3): the person's album holdout, where new albums from owned bands are targets, against the control
"owned bands and labels, newest first". Paired with the stored person and fan album rows.

    ml/bin/py research/r0/testbed/repeats.py data/snapshots/crawl-20261017T154616.db
"""
import os, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek

D = "research/r0/testbed/"
W = ek.load_world(sys.argv[1])


def own_newest(G, H):
    """History albums of the candidate's band + of its label; ties by the album's first edge time, newest first."""
    band, label = G.attrs["band"].values, G.attrs["label"].values
    Tm = G.Tm.tocsc()
    first = np.array([Tm.data[Tm.indptr[j]:Tm.indptr[j + 1]].min() if Tm.indptr[j + 1] > Tm.indptr[j] else 0 for j in range(len(G.ents))])
    tie = 0.9 * (first - first.min()) / (first.max() - first.min() + 1)
    out = np.zeros((H.shape[0], len(G.ents)), np.float32)
    for i in range(H.shape[0]):
        idx = H[i].indices
        ob, ol = pd.Series(band[idx]).value_counts(), pd.Series(label[idx]).value_counts()
        out[i] = pd.Series(band).map(ob).fillna(0).values + pd.Series(label).map(ol).fillna(0).values + tie + 1e-6
    return out


p = D + "out_h8_person_album.parquet"
if not os.path.exists(p):
    rows = []
    for G, case in ek.person_cases(W, "album"):
        rows.append(ek.evaluate(G, [case], own_newest(G, G.hist([case.history])), "ctl|own-newest"))
    pd.concat(rows).to_parquet(p)
pf = D + "out_h8_fan_album.parquet"
if not os.path.exists(pf):
    G = ek.as_of(W, ek.ms("2026-07-01"), "album")
    cases = ek.fan_cases(W, G)
    ek.evaluate(G, cases, own_newest(G, G.hist([c.history for c in cases])), "ctl|own-newest").to_parquet(pf)

c = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
to_b = ek.unit_of(W, "band")
album_band = W.meta.groupby("album")["band"].first().to_dict()
for task, new, st in (("person pre-ship", pd.read_parquet(p), pd.read_parquet(D + "out/person_album.parquet")),
                      ("fan T1", pd.read_parquet(pf), pd.read_parquet(D + "out/fan_album.parquet"))):
    new = new[new.tag == "pre"] if task.startswith("person") else new
    st = st[st.tag == "pre"] if task.startswith("person") else st
    g = lambda n: st[st.ranker == n]
    s = ek.summary(new, 1000)
    print(f"\n### {task}: ctl|own-newest R@20 {100 * s['recall@20'][0]:.2f} R@100 {100 * s['recall@100'][0]:.2f} AUC {100 * s['auc'][0]:.1f} (cases {s['cases']}, targets {s['targets']})\n")
    print("| against | R@20 | R@100 | AUC |\n|---|---|---|---|")
    for n in ("pop|w=120", "pop|w=60", "pop|w=365", "rp3|a=0.5,b=0.0", "ctl|own"):
        print(f"| {n} | " + " | ".join(c(ek.paired(new, g(n), m)) for m in ("recall@20", "recall@100", "auc")) + " |")
    if task.startswith("person"):
        hist_bands = {}
        for o in new.origin.unique():
            hist_bands[o] = {to_b(k) for k, at in W.owned.items() if at < o}
        rep = np.array([album_band.get(t, to_b(t)) in hist_bands[o] for t, o in zip(new.target, new.origin)])
        print(f"\nShare of the person's pre-ship album targets from a band already owned: {100 * rep.mean():.1f}% of {len(rep)}.")
        for n, d in (("ctl|own-newest", new), ("pop|w=120", g("pop|w=120")), ("rp3|a=0.5,b=0.0", g("rp3|a=0.5,b=0.0")), ("ctl|own", g("ctl|own"))):
            d = d.sort_values(["origin", "target"])
            r = np.array([album_band.get(t, to_b(t)) in hist_bands[o] for t, o in zip(d.target, d.origin)])
            k = d["rank"].astype(float).fillna(np.inf).values
            print(f"- {n}: R@100 on owned-band targets {100 * (k[r] < 100).mean():.1f}%, on new-band targets {100 * (k[~r] < 100).mean():.1f}% (micro)")
