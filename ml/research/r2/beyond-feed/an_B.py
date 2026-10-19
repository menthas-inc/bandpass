"""Test B tables (prereg.md): NF lists against pop|w=60 and feed-mix (completed follows), micro first; B3 ceiling; B4.
    ml/bin/py research/r2/beyond-feed/an_B.py"""
import sys
sys.path.insert(0, "/work/research/r2/beyond-feed")
import numpy as np, pandas as pd
sys.argv = [sys.argv[0], "rows_A.parquet", "idx"]
from an_A import cmp, fmt, D   # an_A prints Test A's tables on import; the B tables follow its output

B = pd.read_parquet(D + "rows_B.parquet")
A4 = pd.read_parquet(D + "rows_B4.parquet"); A4 = A4[A4.tie == "idx"]
A = pd.read_parquet(D + "rows_A.parquet"); A = A[(A.tie == "idx") & (A.ranker == "pop|w=60")]
keep = ["ranker", "origin", "target", "rank", "avail", "agecls", "feed_deliv"]
R = pd.concat([B[keep], A[keep], A4[A4.ranker.isin(["feed-mix", "feedF-mix", "rec-mix"])][keep].assign(ranker=lambda d: d.ranker + "@full")])
R = R[R.avail.astype(bool)].copy()
R["o"] = pd.to_datetime(R.origin, unit="ms")
R["hit"] = R["rank"].astype(float).fillna(np.inf) < 100
R = R.sort_values(["ranker", "origin", "target"])
print("\n\n# TEST B")
for per, m in {"pooled 2022+": R.o >= "2022-01-01", "E1 2024+": R.o >= "2024-01-01", "E1b 2022-23": R.o < "2024-01-01"}.items():
    sub = R[m]
    for stratum, sm in (("OLD", sub.agecls == "old"), ("not feed-delivered", ~sub.feed_deliv.astype(bool)), ("all", sub.agecls.notna())):
        s = sub[sm]
        print(f"\n### {per}, {stratum}: {(s.ranker == 'pop|w=60').sum()} targets")
        print("hits: " + ", ".join(f"{n} {int(s[s.ranker == n].hit.sum())}" for n in sorted(s.ranker.unique()) if not n.startswith("ceil")))
        for c in ("ceil-NF", "ceil-NF-notG"):
            print(f"{c}: {100 * s[s.ranker == c].hit.mean():.1f}% of targets")
        for a, b in (("NF-rr-mix", "pop|w=60"), ("NF-lex-mix", "pop|w=60"), ("NF-rr-mix", "feed-mix@full"), ("NF-lex-mix", "feed-mix@full"),
                     ("feed-mix@full", "rec-mix@full"), ("feedF-mix@full", "rec-mix@full"), ("feed-mix@full", "pop|w=60")):
            print(f"- {a} - {b}: {fmt(cmp(s, a, b))}")

# addendum 2: B's list-side hits (NF-*-mix hits pop|w=60 misses) by the owner's stratum, Old targets, pooled
P = R[R.ranker == "pop|w=60"].set_index(["origin", "target"]).hit
Bm = B.merge(A[["origin", "target", "avail", "agecls"]].rename(columns={"avail": "av", "agecls": "ag"}), on=["origin", "target"], how="left")
for n in ("NF-rr-mix", "NF-lex-mix"):
    x = R[(R.ranker == n) & (R.agecls == "old")].merge(B[B.ranker == n][["origin", "target", "nf_stratum"]], on=["origin", "target"])
    side = x[x.hit.values & ~P.reindex(list(zip(x.origin, x.target))).values]
    print(f"{n}: Old list-side hits {len(side)}, by stratum {side.nf_stratum.value_counts().to_dict()}")
