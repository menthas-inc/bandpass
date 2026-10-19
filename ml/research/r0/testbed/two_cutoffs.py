"""The fan task's main comparison at both global cutoffs (2026-07-01 and 2026-04-01), configs fixed by the first
cutoff's validation selection; then pooled over cutoffs (cases = fan x cutoff, resampled together)."""
import sys
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
A, B = sys.argv[1], sys.argv[2]
c = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
print("| Unit | Cutoff | Cases | pop | best co-purchase | R@20 pop | R@20 co | Δ R@20 | Δ R@100 | Δ AUC | ceiling |")
print("|---|---|---|---|---|---|---|---|---|---|---|")
for u in ek.UNITS:
    a, b = pd.read_parquet(f"{A}/fan_{u}.parquet"), pd.read_parquet(f"{B}/fan_{u}.parquet")
    m = lambda d, n: ek.case_metrics(d[d.ranker == n])["recall@20"].mean()
    fam = lambda f: max((n for n in a.ranker.unique() if n.split("|")[0] == f), key=lambda n: (m(a, n), n))
    pop = fam("pop")
    co = max((fam(f) for f in ("rp3", "ease", "012") if any(n.startswith(f + "|") for n in a.ranker.unique())), key=lambda n: m(a, n))
    for name, d in (("2026-07-01", a), ("2026-04-01", b), ("pooled", pd.concat([a, b]))):
        x, y = d[d.ranker == co], d[d.ranker == pop]
        s = ek.summary(x, 1000)
        print(f"| {u} | {name} | {s['cases']} | {pop} | {co} | {c(ek.summary(y, 1000)['recall@20'])} | {c(s['recall@20'])} | {c(ek.paired(x, y, 'recall@20'))} | {c(ek.paired(x, y, 'recall@100'))} | {c(ek.paired(x, y, 'auc'))} | {100 * s['ceiling'][0]:.1f} |")
