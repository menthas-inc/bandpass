"""Tables for E8 and E9 (prereg amendment 1): per-1,000-call rates of each arm, fans first, the person beside.

    ml/bin/py research/r2/crawl-clean/e8_tables.py      -> out/e8.md
"""
import os, sys
import numpy as np, pandas as pd
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
BOOT = 4000
rng = np.random.default_rng(0)
f3 = lambda p, lo, hi: f"{p:+.2f} [{lo:+.2f}, {hi:+.2f}]"


def arm_means(d, keys):
    """Per unit (rows of keys) R@100 of each arm, draws averaged."""
    d = d.assign(arm=d.set.str.split("#").str[0])
    return d.groupby(keys + ["arm"]).r.mean().unstack("arm")


def rates(P, sz, by):
    """Per unit rates per 1,000 calls (R@100 points); sz has m, B0, B0h, B0q per origin (column by)."""
    z = sz.set_index(by)
    m = P.index.get_level_values(by).map(z.m).values.astype(float)
    dD = (P.index.get_level_values(by).map(z.B0).values - P.index.get_level_values(by).map(z.B0h).values).astype(float)
    k = 100 * 1000
    R = pd.DataFrame(index=P.index)
    for base, pre in (("B0", "B0+"), ("B0q", "B0q+")):
        for a in ("TAIL", "LOW", "ONE"):
            R[f"{pre}{a}"] = (P[f"{pre}{a}"] - P[base]) / m * k
        R[f"{pre}TAIL-LOW"] = R[f"{pre}TAIL"] - R[f"{pre}LOW"]
        R[f"{pre}TAIL-ONE"] = R[f"{pre}TAIL"] - R[f"{pre}ONE"]
    R["doubling"] = (P["B0"] - P["B0h"]) / dD * k
    R["B0+TAIL-doubling"] = R["B0+TAIL"] - R["doubling"]
    R["level B0"] = P["B0"] * 100
    R["level B0+TAILall"] = P["B0+TAILall"] * 100
    return R


def boot_cluster(v, cl, w=None):
    """Mean and 95% interval, clusters (fans or origins) resampled whole."""
    v = np.asarray(v, float); w = np.ones_like(v) if w is None else np.asarray(w, float)
    codes, uniq = pd.factorize(cl)
    S = np.bincount(codes, v * w); Wt = np.bincount(codes, w)
    pt = S.sum() / Wt.sum()
    b = rng.integers(0, len(uniq), (BOOT, len(uniq)))
    bs = S[b].sum(1) / Wt[b].sum(1)
    return pt, np.quantile(bs, .025), np.quantile(bs, .975)


def main():
    L = ["# E8 and E9: the census tail from today's paged set (prereg amendment 1)", "",
         "R@100 points per 1,000 calls (album unit). Arms by as-of s_T: TAIL 5-9, LOW 2-4, ONE 1; equal m per origin.",
         "B0 = today's paged set (no samples, no case fans); B0q its hash quarter (E9's thin base). doubling = (B0 - B0h) per added page.", ""]
    d = pd.read_csv(os.path.join(OUT, "e8-fan.csv")); sz = pd.read_csv(os.path.join(OUT, "e8-sizes.csv"))
    ooe = None
    try:
        import csv
        ooe = {int(r["fan_id"]): float(r["pi"]) for r in csv.DictReader(open("/work/research/r0/replay/out/ego-out-design.csv"))}
    except Exception:
        pass
    L.append("Sizes per T (mean): " + ", ".join(f"{c} {sz[c].mean():.0f}" for c in ("m", "TAIL", "LOW", "ONE", "B0", "B0q", "cases")))
    cols = ["B0+TAIL", "B0+LOW", "B0+ONE", "B0+TAIL-LOW", "doubling", "B0+TAIL-doubling", "B0q+TAIL", "B0q+LOW", "B0q+ONE", "B0q+TAIL-LOW", "B0q+TAIL-ONE", "level B0", "level B0+TAILall"]
    for stratum in ("uniform", "R0", "ooe", "all"):
        q = d if stratum == "all" else d[d.stratum == stratum]
        P = arm_means(q, ["T", "fan", "ranker"])
        R = rates(P, sz, "T").reset_index()
        n = R[R.ranker == "pop|w=60"].shape[0]
        L += ["", f"## Fans, stratum {stratum} (val; {n} fan-cases, {R.fan.nunique()} fans; fan-cluster bootstrap)" + (" weighted 1/pi" if stratum == "ooe" else ""), "",
              "| ranker | " + " | ".join(cols) + " |", "|---|" + "---|" * len(cols)]
        for rk, g in R.groupby("ranker"):
            w = g.fan.map(ooe).rdiv(1).values if stratum == "ooe" and ooe else None
            L.append(f"| {rk} | " + " | ".join(f3(*boot_cluster(g[c].values, g.fan.values, w)) for c in cols) + " |")
    p = pd.read_csv(os.path.join(OUT, "e8-person.csv")); psz = pd.read_csv(os.path.join(OUT, "e8-person-sizes.csv"))
    P = arm_means(p, ["ci", "ranker"])
    R = rates(P, psz, "ci").reset_index()
    L += ["", "## The person (diagnostic; exposure-confounded: the person buys mostly from Bandcamp's feed), 16 pre-ship carts, cart bootstrap", "",
          "Sizes per cart (mean): " + ", ".join(f"{c} {psz[c].mean():.0f}" for c in ("m", "TAIL", "LOW", "ONE", "B0", "B0q")), "",
          "| ranker | " + " | ".join(cols) + " |", "|---|" + "---|" * len(cols)]
    for rk, g in R.groupby("ranker"):
        L.append(f"| {rk} | " + " | ".join(f3(*boot_cluster(g[c].values, g.ci.values)) for c in cols) + " |")
    ce = d.assign(arm=d.set.str.split("#").str[0]).groupby(["stratum", "arm"]).ceil.mean().unstack("arm")[["B0", "B0+TAILall", "B0q"]] * 100
    L += ["", "Reach ceiling (share of targets in the arm's universe), fans: " + ce.round(1).to_string().replace("\n", "; ")]
    pc = p.assign(arm=p.set.str.split("#").str[0]).groupby("arm").ceil.mean()[["B0", "B0+TAILall", "B0q"]] * 100
    L += ["Reach ceiling, person: " + pc.round(1).to_string().replace("\n", "; ")]
    t = "\n".join(L); print(t); open(os.path.join(OUT, "e8.md"), "w").write(t + "\n")


if __name__ == "__main__":
    main()
