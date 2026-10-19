"""Post hoc: the cold component ownband (items of the history's bands, ties by 30-day popularity) as a single list over
every target, against the best parent; uniform val. Not pre-registered: it surfaced in tau.py's orders."""
import sys
sys.path.insert(0, "/work/research/r3/age-route")
from lib_an import *
from analyse import Pop
L = []
for md in sys.argv[1:]:
    P = Pop(md); m = P.sel("uniform", "val")
    lv = {n: level(P.slice(n, 60, "all")[m]) for n in ("pop60m", "pop2", "rp3", "RP3*", "ease1000", "012", "ownband", "ownlabel", "coband") if n in P.names}
    bp = max((n for n in ("pop60m", "pop2", "rp3", "RP3*", "ease1000", "012") if n in lv), key=lambda n: lv[n])
    for K in (100, 20):
        d = P.diff(P.slice("ownband", 60, "all", K), P.slice(bp, 60, "all", K), m)
        L.append(f"- {md.upper()} R@{K}: ownband {level(P.slice('ownband', 60, 'all', K)[m]):.2f} minus {bp} {level(P.slice(bp, 60, 'all', K)[m]):.2f}: {fmt(d)}")
    # ownband restricted to catalog_60: is the gain young or catalog?
    d = P.diff(P.slice("ownband", 60, "cat"), P.slice(bp, 60, "cat"), m)
    L.append(f"  - on catalog_60 only: ownband minus {bp} {fmt(d)}")
    print("\n".join(L[-3:]), flush=True)
open(D + "ownband_all.md", "w").write("\n".join(L) + "\n")
