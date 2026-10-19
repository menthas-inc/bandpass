"""r2-tracks analysis of rows_person.parquet and rows_fans.parquet (prereg.md). Writes results.md.

    ml/bin/py research/r2/tracks/analyse.py
"""
import sys, os
import numpy as np, pandas as pd
from scipy.stats import kendalltau

D = "/work/research/r2/tracks/"
WINDOWS = ("30", "60", "120", "365", "None")
RANKERS = ("rstar", "feat", "pos", "buyers")
B = 2000
out = []
say = lambda *a: (print(*a), out.append(" ".join(str(x) for x in a)))


def hits(d, kind, w="60", k=1, r="rstar", tag=""):
    """Per-target value in [0, 1] for one list."""
    a, s = d[f"a{w}"], d[f"s{w}k{k}"]
    if kind == "two":
        wr = d[f"w_{r}"]
        return ((a.notna()) & wr.notna() & (wr < k) & (s + wr.fillna(1e9) < 100)).astype(float)
    if kind == "oracle":
        return ((a.notna()) & (a < 100)).astype(float) / d.m
    if kind == "random":
        n = d.n.clip(lower=1)
        j = np.arange(3)[None, :]
        ok = (j < np.minimum(k, n.values)[:, None]) & ((s.fillna(1e9).values[:, None] + j) < 100) & a.notna().values[:, None]
        return pd.Series(ok.sum(1) / n.values, index=d.index)
    if kind == "album":
        return ((a.notna()) & (a < 100)).astype(float)
    if kind == "chance":
        return ((d.rand_rank.notna()) & (d.rand_rank < 100) & (d.w_rstar == 0)).astype(float)
    if kind == "direct":
        x = d[f"d{w}{tag}"]
        return (x.notna() & (x < 100)).astype(float)
    if kind == "C":
        return (d[f"w_{r}"] == 0).astype(float)
    if kind == "Crandom":
        return 1 / d.n.clip(lower=1)
    raise KeyError(kind)


def cases(d):
    return pd.factorize(pd.Series(list(zip(d.fan, d.origin))))[0]


def macro(v, c):
    return float(pd.Series(v.values).groupby(c).mean().mean())


def boot_diff(d, x, y, two_stage=False, cluster=None, seed=0):
    """Mean over cases of the per-case mean difference x - y; 95% bootstrap of cases (or of clusters, e.g. fans)."""
    c = cases(d)
    diff = pd.Series((x - y).values).groupby(c).mean()
    point = float(diff.mean())
    rnd = np.random.default_rng(seed)
    n = len(diff)
    if cluster is not None:
        cl = pd.Series(cluster.values).groupby(c).first().values
        u = pd.factorize(cl)[0]
        groups = [np.flatnonzero(u == g) for g in range(u.max() + 1)]
        bs = [diff.values[np.concatenate([groups[g] for g in rnd.integers(0, len(groups), len(groups))])].mean() for _ in range(B)]
    elif two_stage:
        mem = [np.flatnonzero(c == i) for i in range(n)]
        dv = (x - y).values
        bs = []
        for _ in range(B):
            bs.append(np.mean([dv[mem[i][rnd.integers(0, len(mem[i]), len(mem[i]))]].mean() for i in rnd.integers(0, n, n)]))
    else:
        bs = [diff.values[rnd.integers(0, n, n)].mean() for _ in range(B)]
    lo, hi = np.quantile(bs, [0.025, 0.975])
    return point, float(lo), float(hi)


def loco(d, x, y):
    c = cases(d)
    diff = pd.Series((x - y).values).groupby(c).mean()
    vals = [diff.drop(i).mean() for i in diff.index]
    return min(vals), max(vals)


def fmt(t, s=100):
    return f"{s * t[0]:+.2f} [{s * t[1]:+.2f}, {s * t[2]:+.2f}]"


def disc(x, y):
    return int(((x > 0) & (y == 0)).sum()), int(((x == 0) & (y > 0)).sum())


P = pd.read_parquet(D + (sys.argv[1] if len(sys.argv) > 1 else "rows_person.parquet"))
F = pd.read_parquet(D + "rows_fans.parquet") if os.path.exists(D + "rows_fans.parquet") else None

# ---------------- freeze the windows on the fan task at T1
if F is not None:
    f1 = F[F.tag == "T1"]
    c1 = cases(f1)
    sel_two = {w: macro(hits(f1, "two", w), c1) for w in WINDOWS}
    sel_dir = {w: macro(hits(f1, "direct", w), c1) for w in WINDOWS}
    WA = max(sel_two, key=sel_two.get)
    WD = max(sel_dir, key=sel_dir.get)
    say("## Freezing on R0 fans, T1\n")
    say("| window | two-stage (r*, k=1) R@100 | direct track pop R@100 |\n|---|---|---|")
    for w in WINDOWS:
        say(f"| {w} | {100 * sel_two[w]:.2f} | {100 * sel_dir[w]:.2f} |")
    say(f"\nFrozen: album window w={WA}, direct track window w={WD}.\n")
else:
    WA, WD = "60", "120"
    say("fan rows missing: provisional windows album 60, direct 120\n")


def decomposition(d, label, cluster=None):
    c = cases(d)
    say(f"### {label}: {c.max() + 1} cases, {len(d)} single-track targets\n")
    rows = [("ceiling: target key in the track graph", d.ceil_track.astype(float)),
            ("ceiling: album in the album graph (release level)", d.ceil_rel.astype(float)),
            (f"album reached in top 100 (w={WA})", hits(d, "album", WA)),
            ("two-stage oracle track (k=1)", hits(d, "oracle", WA)),
            ("two-stage r* (k=1)", hits(d, "two", WA, 1, "rstar")),
            ("two-stage featured, position (k=1)", hits(d, "two", WA, 1, "feat")),
            ("two-stage position (k=1)", hits(d, "two", WA, 1, "pos")),
            ("two-stage buyers (k=1)", hits(d, "two", WA, 1, "buyers")),
            ("two-stage random track (k=1)", hits(d, "random", WA, 1)),
            ("two-stage r* (k=2)", hits(d, "two", WA, 2, "rstar")),
            ("two-stage r* (k=3)", hits(d, "two", WA, 3, "rstar")),
            ("two-stage random track (k=3)", hits(d, "random", WA, 3)),
            ("chance: random album stage, r*", hits(d, "chance")),
            (f"direct track pop w={WD}", hits(d, "direct", WD)),
            (f"direct track pop w={WD}, tie_seed 0", hits(d, "direct", WD, tag="s"))]
    for w in WINDOWS:
        if w != WD:
            rows.append((f"direct track pop w={w}", hits(d, "direct", w)))
    say("| quantity | macro % | micro hits |\n|---|---|---|")
    for n, v in rows:
        say(f"| {n} | {100 * macro(v, c):.2f} | {v.sum():.1f} |")
    say("")


def h2(d, label, cluster=None, two_stage=False):
    e = d[d.n >= 2]
    cluster = None if cluster is None else e.fan
    c = cases(e)
    say(f"### H2 {label}: within-album choice C on {len(e)} targets with n >= 2 ({c.max() + 1} cases)\n")
    say("| ranker | C macro % | C micro | minus random, case-level | two-stage | LOCO range |\n|---|---|---|---|---|---|")
    cr = hits(e, "Crandom")
    res = {}
    for r in RANKERS:
        x = hits(e, "C", r=r)
        b = boot_diff(e, x, cr, cluster=cluster)
        ts = boot_diff(e, x, cr, two_stage=True) if two_stage else None
        lo = loco(e, x, cr) if cluster is None else None
        res[r] = macro(x, c)
        say(f"| {r} | {100 * res[r]:.2f} | {x.sum():.0f} | {fmt(b)} | {fmt(ts) if ts else '-'} | {'-' if lo is None else f'[{100 * lo[0]:+.2f}, {100 * lo[1]:+.2f}]'} |")
    res["random"] = macro(cr, c)
    say(f"| random (1/n) | {100 * res['random']:.2f} | {cr.sum():.1f} | | | |")
    say(f"| oracle | 100 | | | | |\n")
    say(f"tracklist source: {e.n_src.value_counts().to_dict()}; median n {e.n.median():.0f}; target is featured {100 * e.is_feat.mean():.1f}%, "
        f"has in-sample buyers {100 * (e.buyers_t > 0).mean():.1f}%\n")
    return res


def h3(d, label, cluster=None, two_stage=False):
    x, y = hits(d, "two", WA, 1, "rstar"), hits(d, "direct", WD)
    b = boot_diff(d, x, y, cluster=cluster)
    say(f"### H3 {label}: two-stage (w={WA}, r*, k=1) minus direct track pop (w={WD}), R@100\n")
    say(f"- case-level: {fmt(b)}")
    if two_stage:
        say(f"- two-stage bootstrap: {fmt(boot_diff(d, x, y, two_stage=True))}")
        lo = loco(d, x, y)
        say(f"- LOCO range: [{100 * lo[0]:+.2f}, {100 * lo[1]:+.2f}]")
    say(f"- micro hits {x.sum():.0f} vs {y.sum():.0f}, discordant {disc(x, y)}")
    for k in (2, 3):
        xk = hits(d, "two", WA, k, "rstar")
        say(f"- k={k}: {fmt(boot_diff(d, xk, y, cluster=cluster))}, micro {xk.sum():.0f}")
    xo = hits(d, "oracle", WA)
    say(f"- oracle-track two-stage minus direct: {fmt(boot_diff(d, xo, y, cluster=cluster))}")
    xr = hits(d, "random", WA, 1)
    say(f"- random-track two-stage minus direct: {fmt(boot_diff(d, xr, y, cluster=cluster))}")
    xs = hits(d, "two", WA, 1, "rstar")
    ys = hits(d, "direct", WD, tag="s")
    say(f"- against direct with tie_seed 0: {fmt(boot_diff(d, xs, ys, cluster=cluster))}")
    best = max(WINDOWS, key=lambda w: macro(hits(d, "direct", w), cases(d)))
    say(f"- sensitivity, against the best direct window in hindsight (w={best}): {fmt(boot_diff(d, x, hits(d, 'direct', best), cluster=cluster))}\n")


say("# r2-tracks results\n")
pre, post = P[P.tag == "pre"], P[P.tag == "post"]
say("## The person, single-track targets, carts since 2024\n")
decomposition(pre, "pre-ship")
pres = h2(pre, "person pre-ship", two_stage=True)
h3(pre, "person pre-ship", two_stage=True)
decomposition(post, "post-ship (one origin)")
if F is not None:
    say("## The fan task, R0 fans, single-track targets\n")
    fres = {}
    for T in ("T1", "T2", "T3"):
        f = F[F.tag == T]
        decomposition(f, f"fans {T}")
        fres[T] = h2(f, f"fans {T}")
        h3(f, f"fans {T}")
    allr = h2(F, "fans pooled T1-T3 (cases fan x cutoff, clustered by fan)", cluster=F.fan)
    h2(F[F.n_src != "unknown"], "fans pooled, albums of known size only (sensitivity)", cluster=F.fan)
    h2(P[(P.tag == "pre") & (P.n_src == "tl")], "person pre-ship, full tracklist only (sensitivity)")
    names = list(RANKERS) + ["random"]
    tau = kendalltau([allr[n] for n in names], [pres[n] for n in names]).statistic
    say(f"## H4 transfer\n\nKendall tau over within-album rankers {names}, fans pooled vs person pre-ship C: {tau:.2f}")
    say("fan order: " + " > ".join(sorted(names, key=lambda n: -allr[n])))
    say("person order: " + " > ".join(sorted(names, key=lambda n: -pres[n])))
open(D + ("results_strict.md" if len(sys.argv) > 1 else "results.md"), "w").write("\n".join(out) + "\n")

# ---------------- post hoc (not registered): r* against what ships (src/recommend/wiring.ts leads with tracks[0], position 1)
say("\n## Post hoc, not registered: r* against the shipped card's track (position 1) and the featured track\n")
for label, d, cl, ts in (("person pre-ship", P[(P.tag == "pre") & (P.n >= 2)], None, True),
                         ("fans pooled", F[F.n >= 2] if F is not None else None, "fan", False)):
    if d is None:
        continue
    x = hits(d, "C", r="rstar")
    for other in ("pos", "feat"):
        y = hits(d, "C", r=other)
        b = boot_diff(d, x, y, cluster=None if cl is None else d.fan)
        extra = f", two-stage {fmt(boot_diff(d, x, y, two_stage=True))}" if ts else ""
        say(f"- {label}: C(r*) minus C({other}) {fmt(b)}{extra}; discordant {disc(x, y)}")
    reached = d[d[f"a{WA}"].notna() & (d[f"a{WA}"] < 100)]
    say(f"- {label}, targets whose album is in the top 100: {len(reached)}; C r* {reached.w_rstar.eq(0).sum()}, pos {reached.w_pos.eq(0).sum()}, feat {reached.w_feat.eq(0).sum()}, random {(1 / reached.n).sum():.1f}")
open(D + ("results_strict.md" if len(sys.argv) > 1 else "results.md"), "w").write("\n".join(out) + "\n")
