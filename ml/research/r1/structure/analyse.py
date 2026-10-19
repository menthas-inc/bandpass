"""Tables for prereg S0-S6 from run.py's rows.

    ml/bin/py research/r1/structure/analyse.py > research/r1/structure/tables.md
"""
import os, sqlite3, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek

D = "research/r1/structure/"
SNAP = "data/snapshots/crawl-20261017T184704.db"
con = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
R0 = {int(x[0]) for x in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id "
                                     "where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint = 'collection_items'")}
CUTS = {"T1": "out_s_T1", "T2": "out_s_T2", "T3": "out_s_T3"}
MET = ("recall@20", "recall@100", "auc")
BOOT = int(os.environ.get("BOOT", 2000))
fam = lambda n: n.split("|")[0]
c = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
ok = lambda t: t[1] > 0
pct = lambda x: f"{100 * x:.2f}"


def load(folder, task, unit):
    p = f"{D}{folder}/{task}_{unit}.parquet"
    return pd.read_parquet(p) if os.path.exists(p) else None


def pop_of(d, which):
    if which == "R0":
        return d[d.fan.isin(R0)]
    if which == "NEW":
        return d[~d.fan.isin(R0)]
    return d


class By(dict):
    """ranker -> rows, filtered to a population on access (memory is shared with other agents)."""
    def __init__(self, full, which):
        super().__init__(full)
        self.which = which

    def __getitem__(self, n):
        return pop_of(dict.__getitem__(self, n), self.which)


class Rows:
    """One task's rows for one population; means cached."""
    def __init__(self, full_by, which):
        self.by = By(full_by, which)
        self._m = {}

    def mean(self, n, m):
        if (n, m) not in self._m:
            self._m[(n, m)] = ek.case_metrics(self.by[n])[m].mean()
        return self._m[(n, m)]

    def best(self, f, m):
        fs = f if isinstance(f, tuple) else (f,)
        names = [n for n in self.by if fam(n) in fs]
        return max(names, key=lambda n: (self.mean(n, m), n)) if names else None


def paired(R, a, b, m):
    return ek.paired(R.by[a], R.by[b], m, BOOT)


units = ("album", "band", "track", "label")
COLS = ["ranker", "fan", "origin", "tag", "target", "rank", "in_universe", "candidates", "n_targets", "auc"]


class Data:
    """(unit, cutoff, population) -> Rows, holding one unit in memory at a time (the VM is shared)."""
    def __init__(self):
        self.u, self.d = None, {}

    def _load(self, u):
        if u == self.u:
            return
        self.u, self.d = u, {}
        import gc; gc.collect()
        for k, f in CUTS.items():
            d = load(f, "fan", u)
            ctl = load(f, "ctl_fan", u)
            if d is not None and ctl is not None:
                d = pd.concat([d[COLS], ctl[COLS]])
            if d is not None:
                full = {n: g for n, g in d[COLS].groupby("ranker")}
                del d
                for p in ("R0", "FULL", "NEW"):
                    self.d[(k, p)] = Rows(full, p)

    def get(self, key, default=None):
        self._load(key[0])
        return self.d.get(key[1:], default)

    def __getitem__(self, key):
        r = self.get(key)
        if r is None:
            raise KeyError(key)
        return r

    def __contains__(self, key):
        return self.get(key) is not None


data = Data()
print("# r1-structure tables\n")
print(f"Snapshot crawl-20261017T184704, strict admissibility, validation fans. Differences in points, paired bootstrap {BOOT}, fans resampled. "
      "Every config selected on R0 at T1 per metric and frozen; popularity tuned per metric the same way.\n")

ATTACK = ("rp3", "ease", "blend", "rrp3", "wrp3")
sel = {}
for u in units:
    if (u, "T1", "R0") not in data:
        continue
    R1 = data[(u, "T1", "R0")]
    for m in MET:
        sel[(u, "pop", m)] = R1.best("pop", m)
    print(f"## {u}\n")
    print("| population | cutoff | cases | targets | ceiling | oracle R@100 | " + " | ".join(f"{m} pop (tuned)" for m in MET) + " |")
    print("|---|---|---|---|---|---|---|---|---|")
    for p in ("R0", "FULL", "NEW"):
        for k in CUTS:
            if (u, k, p) not in data:
                continue
            R = data[(u, k, p)]
            any_ = R.by[next(iter(R.by))]
            cm = ek.case_metrics(any_)
            inu = any_.groupby("fan").agg(n=("target", "size"), u=("in_universe", "sum"))
            oracle = (np.minimum(inu.u, 100) / inu.n).mean()
            print(f"| {p} | {k} | {len(cm)} | {len(any_)} | {pct(cm.ceiling.mean())} | {pct(oracle)} | " + " | ".join(f"{pct(R.mean(R1.best('pop', m), m))} `{R1.best('pop', m)}`" for m in MET) + " |")
    print("\nPaired difference, family config (selected on R0 T1 for the metric) minus popularity tuned for the metric. A win needs all three cutoffs above zero.\n")
    print("| family | metric | config | ranker reach T1 | T1 R0 | T2 R0 | T3 R0 | T1 FULL | T1 NEW | T2 NEW | T3 NEW | holds? |")
    print("|---|---|---|---|---|---|---|---|---|---|---|---|")
    for f in ATTACK + tuple(f"core{k}-rp3" for k in (2, 3, 5)) + ("shuf-rp3", "ctl"):
        for m in MET:
            cn = R1.best(f, m)
            if cn is None:
                continue
            pn = R1.best("pop", m)
            sel[(u, f, m)] = cn
            reach = ek.case_metrics(R1.by[cn])["reached"].mean()
            cells, wins = [], []
            for k, p in (("T1", "R0"), ("T2", "R0"), ("T3", "R0"), ("T1", "FULL"), ("T1", "NEW"), ("T2", "NEW"), ("T3", "NEW")):
                R = data.get((u, k, p))
                if R is None or cn not in R.by:
                    cells.append("n/a"); continue
                t = paired(R, cn, pn, m)
                cells.append(c(t))
                if p == "R0":
                    wins.append(ok(t))
            print(f"| {f} | {m} | `{cn}` | {pct(reach)} | " + " | ".join(cells) + f" | {'YES' if len(wins) == 3 and all(wins) else 'no'} |")
    # S3: core-cut rp3 against core-cut pop, both tuned
    print("\nS3, the k-core cut: core-rp3 (tuned) minus core-pop (tuned), R@100, and the core's ceiling.\n")
    print("| k | ceiling T1 | T1 | T2 | T3 |\n|---|---|---|---|---|")
    for kk in (2, 3, 5):
        a, b = R1.best(f"core{kk}-rp3", "recall@100"), R1.best(f"core{kk}-pop", "recall@100")
        if a is None:
            continue
        td = pd.read_parquet(f"{D}out_s_T1/tdeg_{u}.parquet")
        td = td[td.fan.isin(R0)]
        ceil = (td.deg >= kk).groupby(td.fan).mean().mean()
        print(f"| {kk} | {pct(ceil)} | " + " | ".join(c(paired(data[(u, k, 'R0')], a, b, 'recall@100')) if (u, k, 'R0') in data else 'n/a' for k in CUTS) + f" | `{a}` vs `{b}`")
    print()

# S4: strata
print("## S4: where in the population (album and band, rp3 R@100-selected minus pop R@100-tuned, FULL population)\n")
for u in ("album", "band"):
    if (u, "T1", "R0") not in data:
        continue
    R1 = data[(u, "T1", "R0")]
    cn, pn = R1.best("rp3", "recall@100"), R1.best("pop", "recall@100")
    print(f"### {u}: `{cn}` vs `{pn}`\n")
    print("| stratum | T1 | T2 | T3 |\n|---|---|---|---|")
    for cov, lab in (("niche", ("most niche (low history degree)", "middle", "most mainstream")), ("s", ("lowest closeness", "middle", "highest closeness"))):
        for q in range(3):
            cells = []
            for k, f in CUTS.items():
                cv = pd.read_parquet(f"{D}{f}/cov_{u}.parquet")
                cut = pd.qcut(cv[cov].rank(method="first"), 3, labels=False)
                fans = set(cv.fan[cut == q])
                full = data[(u, k, "FULL")]
                a, b = full.by[cn], full.by[pn]
                t = ek.paired(a[a.fan.isin(fans)], b[b.fan.isin(fans)], "recall@100", BOOT)
                cells.append(c(t) + f" (n={len(fans)})")
            print(f"| {cov}: {lab[q]} | " + " | ".join(cells) + " |")
    print()

# S5: round 0's frozen band configs on the new fans
print("## S5: round 0's frozen band configs on NEW fans (never in round 0)\n")
print("| metric | co-purchase | pop | T1 | T2 | T3 |\n|---|---|---|---|---|---|")
for m, cn, pn in (("recall@20", "rp3|a=0.75,b=0.0", "pop|w=180"), ("recall@100", "rp3|a=0.5,b=0.25", "pop|w=540")):
    print(f"| {m} | `{cn}` | `{pn}` | " + " | ".join(c(paired(data[('band', k, 'NEW')], cn, pn, m)) if ('band', k, 'NEW') in data else "n/a" for k in CUTS) + " |")
print()

# target-degree diagnostic
print("## Diagnostic: R@100 by the target's in-sample degree (T1, R0; stratified on the target, not a product)\n")
print("| unit | ranker | deg 1 | deg 2 | deg 3-4 | deg 5-9 | deg 10+ |\n|---|---|---|---|---|---|---|")
for u in units:
    if (u, "T1", "R0") not in data:
        continue
    R1 = data[(u, "T1", "R0")]
    td = pd.read_parquet(f"{D}out_s_T1/tdeg_{u}.parquet").drop_duplicates(["fan", "target"])
    for n in (R1.best("pop", "recall@100"), R1.best("rp3", "recall@100"), R1.best("blend", "recall@100")):
        r = R1.by[n].merge(td, on=["fan", "target"])
        hit = r["rank"].astype(float).fillna(np.inf) < 100
        bins = pd.cut(r.deg, [0.5, 1.5, 2.5, 4.5, 9.5, 1e9], labels=False)
        print(f"| {u} | `{n}` | " + " | ".join(f"{100 * hit[bins == i].mean():.2f} ({(bins == i).sum()})" for i in range(5)) + " |")
print()
# Addendum 1: the stronger popularity (best of pop and pop2) and the shuffled twins
print("## Addendum 1: against the stronger popularity (pop or pop2, tuned per metric), and against the shuffled twin\n")
TWIN = {"rp3": "shuf-rp3", "blend": "shufblend", "rrp3": "shufrrp3"}
for u in units:
    R1 = data.get((u, "T1", "R0"))
    if R1 is None or not any(fam(n) == "pop2" for n in R1.by):
        continue
    print(f"### {u}\n")
    print("| family | metric | config | stronger pop | T1 | T2 | T3 | holds? | twin | twin T1 | twin T2 | twin T3 | twin holds? |")
    print("|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for f in ("rp3", "ease", "blend", "rrp3", "wrp3", "core2-rp3"):
        for m in MET:
            cn, pn = R1.best(f, m), R1.best(("pop", "pop2"), m)
            sel[(u, "popstrong", m)] = pn
            cells, wins = [], []
            for k in CUTS:
                t = paired(data[(u, k, "R0")], cn, pn, m); cells.append(c(t)); wins.append(ok(t))
            tw = TWIN.get(f)
            twn = cn.replace(f + "|", tw + "|") if tw else None
            tcells, twins = [], []
            if twn and twn in R1.by:
                for k in CUTS:
                    t = paired(data[(u, k, "R0")], cn, twn, m); tcells.append(c(t)); twins.append(ok(t))
            else:
                tcells = ["n/a"] * 3
            print(f"| {f} | {m} | `{cn}` | `{pn}` | " + " | ".join(cells) + f" | {'YES' if all(wins) else 'no'} | `{twn}` | " + " | ".join(tcells) + f" | {'YES' if twins and all(twins) else 'no'} |")
    print()
pd.Series({"|".join(k): v for k, v in sel.items()}).to_json(f"{D}selected.json")
