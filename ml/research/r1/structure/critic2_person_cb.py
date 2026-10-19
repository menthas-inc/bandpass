"""Critic 2: on the person, co-buyer popularity with thresholds scaled to the person's history (k absolute up to 80,
and the top q share of graph fans by overlap). Does a tighter neighbourhood beat pop2 where k=3 cannot differ from it?
    ml/bin/py research/r1/structure/critic2_person_cb.py STRICT=1 SINCE=2021-01-01 <out> x band
"""
import os, sys
sys.path.insert(0, "/work")
src = open("/work/research/r1/structure/run.py").read()
exec(src.split("def grid(")[0])
SINCE = os.environ.get("SINCE", "2024-01-01")

def nbpop(G, H, M):
    allc = (M @ G.X).toarray().astype(np.float32)
    rec = (M @ recent_X(G, 30)).toarray()
    m = np.array([np.median(r[r > 0]) if (r > 0).any() else 1 for r in allc])[:, None]
    return (np.log1p(rec) + 2 * np.log1p(allc / m)).astype(np.float32)

rows = []
for Gp, c in ek.person_cases(W, "band", origins=ek.cart_origins(W, since=SINCE), strict=STRICT, post_ship=False):
    H = Gp.hist([c.history]); O = (H @ Gp.X.T).toarray()[0]
    for k in (1, 3, 9, 20, 40, 80):
        rows.append(ek.evaluate(Gp, [c], nbpop(Gp, H, sp.csr_matrix((O >= k).astype(np.float32))[None, :] if False else sp.csr_matrix((O >= k)[None, :].astype(np.float32))), f"nb|k={k}"))
    for q in (0.5, 0.25, 0.1):
        thr = np.quantile(O[O > 0], 1 - q)
        rows.append(ek.evaluate(Gp, [c], nbpop(Gp, H, sp.csr_matrix((O >= thr)[None, :].astype(np.float32))), f"nb|top={q}"))
    rows.append(ek.evaluate(Gp, [c], bl.rp3beta(Gp, H, [-1], 0.75, 0.0), "rp3|a=0.75,b=0.0"))
    log("cart", pd.Timestamp(c.origin, unit="ms").date(), "targets", len(c.targets), "fans", int((O > 0).sum()), "median overlap", float(np.median(O[O > 0])))
df = pd.concat(rows); df = df[df.tag == "pre"]
df.to_parquet(f"{out}/critic2_nb_person_{SINCE[:4]}.parquet")
cm = {n: ek.case_metrics(g).set_index(["fan", "origin"])["recall@100"] * 100 for n, g in df.groupby("ranker")}
pp = pd.read_parquet(f"/work/research/r1/structure/out_rev/person_cart_band{'' if SINCE == '2024-01-01' else '_' + SINCE[:4]}.parquet")
pp = pp[(pp.tag == "pre") & (pp.ranker == "pop2|w=30,g=2")]
base = ek.case_metrics(pp).set_index(["fan", "origin"])["recall@100"] * 100
rng = np.random.default_rng(3)
for n, s in cm.items():
    d = (s - base.reindex(s.index)).values
    b = d[rng.integers(0, len(d), (4000, len(d)))].mean(1)
    print(f"{n:22s} R@100 {s.mean():6.2f}  minus pop2 {d.mean():+.2f} [{np.percentile(b,2.5):+.2f}, {np.percentile(b,97.5):+.2f}]  carts {len(d)}")
