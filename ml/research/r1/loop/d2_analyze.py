"""D2 analysis: closed minus open, paired by policy, origin and seed."""
import sys, numpy as np, pandas as pd
for inj in (500, 100):
    df = pd.read_pickle(f"/work/research/r1/loop/d2_runs_{inj}.pkl")
    df["date"] = pd.to_datetime(df.origin, unit="ms").dt.date.astype(str)
    o = df[df.ranker == "open"].set_index(["policy", "date", "seed"])
    rows = []
    rnd = np.random.default_rng(0)
    for (pol, date, rk), g in df[df.ranker != "open"].groupby(["policy", "date", "ranker"]):
        g = g.set_index(["policy", "date", "seed"])
        op = o.loc[g.index]
        dpop = (g.logpop - op.logpop).values
        dsh = g.share_engaged.values
        dceil = (g.ceiling - op.ceiling).values
        b = lambda v: np.nanquantile([np.nanmean(rnd.choice(v, len(v))) for _ in range(2000)], [.025, .975]) if np.isfinite(v).any() else (np.nan, np.nan)
        # fans fetched: Jaccard closed vs open
        jac = np.mean([len(set(a) & set(c)) / max(1, len(set(a) | set(c))) for a, c in zip(g.fans, op.fans)])
        rows.append(dict(policy=pol, origin=date, ranker=rk, pages_after=g.pages_after.mean(), share_engaged=np.mean(dsh), share_ci=tuple(np.round(b(dsh), 3)),
                         d_logpop=np.nanmean(dpop), d_logpop_ci=tuple(np.round(b(dpop), 3)), d_ceiling_pts=100 * np.mean(dceil), d_ceiling_ci=tuple(np.round(100 * np.array(b(dceil)), 1)),
                         open_ceiling=100 * op.ceiling.mean(), jaccard_fans=jac))
    R = pd.DataFrame(rows)
    pd.set_option("display.width", 250); pd.set_option("display.max_columns", 20)
    print(f"=== inject at {inj} calls, budget 1000, 8 seeds ===")
    print(R.round(3).to_string(index=False))
    R.to_csv(f"/work/research/r1/loop/d2_summary_{inj}.csv", index=False)
