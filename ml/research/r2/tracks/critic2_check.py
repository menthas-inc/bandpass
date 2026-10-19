"""Critic 2: independent recompute of P1 on the R0 train rows, plus album clustering and concentration. 0 calls."""
import numpy as np, pandas as pd
D = "/work/research/r2/tracks/"
GAP = 72 * 3_600_000
def carts(d):
    d = d.sort_values(["fan", "tag", "tt"]).copy()
    new = (d.fan != d.fan.shift()) | (d.tag != d.tag.shift()) | (d.tt - d.tt.shift() > GAP)
    d["cart"] = new.cumsum(); return d
for name in ("rows_fans_train_r1", "rows_fans_r1"):
    F = carts(pd.read_parquet(D + name + ".parquet"))
    k = F[(F.n >= 2) & (F.n_src != "unknown")].copy()
    for r in ("rstar", "feat", "pos"):
        k[r] = (k[f"w_{r}"] == 0).astype(float)
    k["d_f"] = k.rstar - k.feat; k["d_p"] = k.rstar - k.pos
    pc = k.groupby("cart").agg(fan=("fan", "first"), d_f=("d_f", "mean"), d_p=("d_p", "mean"))
    print(name, "targets", len(k), "carts", len(pc), "fans", pc.fan.nunique(), "albums", k.album.nunique())
    print("  point r*-feat %.2f r*-pos %.2f" % (100 * pc.d_f.mean(), 100 * pc.d_p.mean()))
    print("  tt missing", k.tt.isna().sum(), "n_src", k.n_src.value_counts().to_dict())
    # album-clustered bootstrap at target level (per-target mean, albums resampled)
    rng = np.random.default_rng(0)
    ga = [g.d_f.values for _, g in k.groupby("album")]
    bs = []
    for _ in range(2000):
        idx = rng.integers(0, len(ga), len(ga)); bs.append(np.concatenate([ga[i] for i in idx]).mean())
    print("  target-level r*-feat %.2f, album-clustered [%.2f, %.2f]" % (100 * k.d_f.mean(), *(100 * np.quantile(bs, [.025, .975]))))
    # concentration: share of discordant pairs from the 10 most frequent albums
    disc = k[k.d_f != 0]
    top = disc.album.value_counts()
    print("  discordant", len(disc), "r* wins", (disc.d_f > 0).sum(), "top10 albums hold", top.head(10).sum(), "max album", top.iloc[0])
    print("  without top10 albums r*-feat target-level %.2f" % (100 * k[~k.album.isin(top.head(10).index)].d_f.mean()))
    # fan concentration
    fd = pc.groupby("fan").d_f.sum().sort_values()
    print("  fans with the 10 largest positive sums hold", round(fd.tail(10).sum(), 1), "of", round(fd.sum(), 1))
    # does r* differ from feat only via buyers? share where r* choice has >=1 buyer and != featured
    # how often target is the featured, known featured
    print("  feat known share", round(k.groupby("album").w_feat.size().shape[0] and (k.is_feat.notna()).mean(), 3), "target is featured", round(k.is_feat.mean(), 3))
    # by n
    k["nb"] = pd.cut(k.n, [1, 2, 4, 8, 1000])
    print(k.groupby("nb", observed=True)[["rstar", "feat", "pos", "d_f"]].mean().round(3).assign(cnt=k.groupby("nb", observed=True).size()))
