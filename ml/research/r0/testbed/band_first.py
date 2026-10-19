"""H6 (prereg addendum): albums ranked by their band's RP3beta score at the band unit, within a band by in-sample album
popularity. One configuration: the band unit's validation-selected RP3 config, read from run.py's rows.

    ml/bin/py research/r0/testbed/band_first.py data/snapshots/<snap>.db research/r0/testbed/out
"""
import sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl

snap, out = sys.argv[1], sys.argv[2]
ROUND_ROBIN = len(sys.argv) > 3 and sys.argv[3] == "round-robin"
W = ek.load_world(snap)
fan_b = pd.read_parquet(f"{out}/fan_band.parquet")
rp3 = {n: ek.case_metrics(g)["recall@20"].mean() for n, g in fan_b.groupby("ranker") if n.startswith("rp3|")}
cfg = max(rp3, key=lambda n: (rp3[n], n))
a, b = (float(v.split("=")[1]) for v in cfg.split("|")[1].split(","))
print(f"band config {cfg}")


def band_first(Ga, Gb, cases):
    band_of = Ga.attrs["band"].values
    Hb = Gb.hist([sorted({band_of[Ga.ent_index[e]] for e in c.history if e in Ga.ent_index}) for c in cases])
    selves = [Gb.fan_index.get(c.fan, -1) if c.self_row >= 0 else -1 for c in cases]
    Sb = bl.rp3beta(Gb, Hb, selves, a, b)
    col = np.array([Gb.ent_index.get(x, -1) for x in band_of])
    pop = np.log1p(Ga.pop) / (np.log1p(Ga.pop.max()) + 1)
    out_ = np.zeros((len(cases), len(Ga.ents)), np.float64)
    # within-band position of each album by in-sample popularity (0 = the band's most popular)
    order = np.lexsort((-Ga.pop, band_of))
    within = np.zeros(len(band_of), int)
    for k in range(1, len(order)):
        within[order[k]] = within[order[k - 1]] + 1 if band_of[order[k]] == band_of[order[k - 1]] else 0
    for i in range(len(cases)):
        s = Sb[i]
        rank = np.zeros(len(s)); o = np.argsort(s, kind="stable"); rank[o] = np.arange(1, len(s) + 1)
        rank[s <= 0] = 0
        r = np.where(col >= 0, rank[np.maximum(col, 0)], 0)
        if ROUND_ROBIN:   # H6b: every band's best album in band order, then every band's second, ...
            out_[i] = np.where(r > 0, (len(s) + 1) * (within.max() + 1 - within) + r, 0)
        else:             # H6: band order first, album popularity within the band
            out_[i] = np.where(r > 0, r + pop, 0)
    return out_


T = ek.ms("2026-07-01")
Ga, Gb = ek.as_of(W, T, "album"), ek.as_of(W, T, "band")
cases = ek.fan_cases(W, Ga)
fan_rows = ek.evaluate(Ga, cases, band_first(Ga, Gb, cases), "band-first-rr" if ROUND_ROBIN else "band-first")
prow = []
for (Gpa, c), (Gpb, cb) in zip(ek.person_cases(W, "album"), ek.person_cases(W, "band")):
    assert c.origin == cb.origin
    prow.append(ek.evaluate(Gpa, [c], band_first(Gpa, Gpb, [c]), "band-first-rr" if ROUND_ROBIN else "band-first"))
person_rows = pd.concat(prow)

fa = pd.read_parquet(f"{out}/fan_album.parquet")
pa = pd.read_parquet(f"{out}/person_album.parquet")
mean = lambda g: ek.case_metrics(g)["recall@20"].mean()
sel = {}
for fam in ("pop", "rp3", "ease", "012"):
    names = {n: mean(g) for n, g in fa.groupby("ranker") if n.split("|")[0] == fam}
    sel[fam] = max(names, key=lambda n: (names[n], n))
best_co = max((sel[f] for f in ("rp3", "ease", "012")), key=lambda n: mean(fa[fa.ranker == n]))
pct = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
s = ek.summary(fan_rows, 2000)
print(f"\n| Task | band-first R@20 | R@100 | AUC | reached | vs {sel['pop']} ΔR@20 | ΔR@100 | ΔAUC | vs {best_co} ΔR@20 | ΔR@100 | ΔAUC |")
print("|---|---|---|---|---|---|---|---|---|---|---|")
for task, rows, ref in (("fan", fan_rows, fa), ("person-pre", person_rows[person_rows.tag == "pre"], pa[pa.tag == "pre"]), ("person-post", person_rows[person_rows.tag == "post"], pa[pa.tag == "post"])):
    s = ek.summary(rows, 2000)
    cells = [pct(s["recall@20"]), pct(s["recall@100"]), pct(s["auc"]), f"{100 * s['reached'][0]:.1f}"]
    for other in (sel["pop"], best_co):
        o = ref[ref.ranker == other]
        cells += [pct(ek.paired(rows, o, m, 2000)) for m in ("recall@20", "recall@100", "auc")]
    print(f"| {task} | " + " | ".join(cells) + " |")
