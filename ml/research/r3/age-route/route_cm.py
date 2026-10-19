"""H3 with the learned cold model: coldmix's young_B list in q slots, rp3's catalog_B list in the rest. B and q are the
ownband route's, chosen on train (B 60, q 50); not re-tuned on val. TC uniform val, fan x cutoff intervals. 0 calls."""
import sys
sys.path.insert(0, "/work/research/r3/age-route")
import numpy as np, pandas as pd
from lib_an import *
from analyse import Pop
B, q, CAT = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
MODE = sys.argv[4] if len(sys.argv) > 4 else "tc"
P = Pop(MODE); m = P.sel("uniform", "val")
CR = pd.read_parquet(D + f"coldmix_ranks_{MODE}.parquet"); CR = CR[CR.B == B]
# coldmix ranks carry G's entity index, not the name: count per case the young targets it puts in its top qq instead
case_of = pd.Series(np.arange(P.n), index=pd.MultiIndex.from_arrays([P.fans, P.key.groupby(P.codes).origin.first().values]))
CR["ci"] = case_of.reindex(pd.MultiIndex.from_arrays([CR.fan.values, CR.origin.values])).values
y = slice_mask(P.key, B, "young"); c = slice_mask(P.key, B, "cat")
ntg = np.bincount(P.codes, minlength=P.n).astype(float)
L = []
say = lambda *a: (print(*a), L.append(" ".join(map(str, a))))
rc = P.cols[f"r_{B}"][CAT].values
for qq in sorted(set(QS) | {q}):
    yh = np.bincount(CR.ci[CR["rank"] < qq].dropna().astype(int), minlength=P.n)
    chh = np.bincount(P.codes, (c & (rc < 100 - qq)).astype(float), P.n)
    v = (yh + chh) / ntg
    own = P.route("ownband", CAT, B, qq)
    tag = " (train-chosen)" if qq == q else ""
    bp = max([n for n in ["pop60m", "pop2", "rp3", "RP3*", "ease1000", "012"] if n in P.names], key=lambda n: level(P.slice(n, B, "all")[m]))
    say(f"- {MODE} q {qq}{tag}: coldmix route {level(v[m]):.2f}; minus {CAT} {fmt(P.diff(v, P.slice(CAT, B, 'all'), m))}; minus best parent {bp} {fmt(P.diff(v, P.slice(bp, B, 'all'), m))}; minus the ownband route {fmt(P.diff(v, own, m))}")
open(D + f"route_cm_{MODE}_{CAT}.md", "w").write(f"# coldmix route, {MODE} uniform val, B {B}, catalog {CAT}\n" + "\n".join(L) + "\n")
