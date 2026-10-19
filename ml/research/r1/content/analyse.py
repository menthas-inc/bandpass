"""Tables for prereg H1-H4 from out/rows_fan.parquet and out/rows_person*.parquet. Selection on the T1 fan task (r0 fans)."""
import sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek

OUT = "/work/research/r1/content/out"
F = pd.read_parquet(f"{OUT}/rows_fan.parquet")
P = pd.read_parquet(f"{OUT}/rows_{sys.argv[1] if len(sys.argv) > 1 else 'person'}.parquet")
pct = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
MET = ("recall@20", "recall@100", "auc")

def sel(rows, scope, T, prefix, metric):
    r = rows[(rows.scope == scope) & (rows["T"] == T) & rows.ranker.str.startswith(prefix)]
    if prefix == "bt|": r = r[~r.ranker.str.startswith("bt+")]
    cm = {n: ek.case_metrics(g)[metric].mean() for n, g in r.groupby("ranker")}
    return max(cm, key=lambda n: (cm[n], n))

def origin_level(a, b, metric="recall@100", boot=10000, seed=0):
    j = {"recall@20": 20, "recall@100": 100}[metric]
    da = a.assign(h=a["rank"].astype(float).fillna(np.inf) < j).groupby("origin").h.mean()
    db = b.assign(h=b["rank"].astype(float).fillna(np.inf) < j).groupby("origin").h.mean()
    d = (da - db).values
    bs = np.random.default_rng(seed).choice(d, (boot, len(d))).mean(1)
    return float(d.mean()), float(np.quantile(bs, 0.025)), float(np.quantile(bs, 0.975))

def block(pop_label, fan):
    print(f"\n## Fan task ({pop_label}), whole universe U(T) = G + C(T)\n")
    for m in MET:
        pick = {p: sel(fan, "all", "T1", p, m) for p in ("pop|", "bt|", "bt+text|", "text")}
        print(f"\n### {m}: selected at T1: {pick}\n")
        print("| T | pop | bt | bt+text | text | warm ceiling | extended ceiling | bt - pop | bt+text - pop | bt+text - bt |")
        print("|---|---|---|---|---|---|---|---|---|---|")
        for T in ("T1", "T2", "T3"):
            r = {p: fan[(fan.scope == "all") & (fan["T"] == T) & (fan.ranker == n)] for p, n in pick.items()}
            s = {p: ek.summary(x, 1000)[m] for p, x in r.items()}
            wc = ek.summary(fan[(fan.scope == "all") & (fan["T"] == T) & (fan.ranker == "pop|w=all")], 1000)
            ext = ek.summary(r["pop|"], 1000)["ceiling"]
            d = lambda a, b: pct(ek.paired(r[a], r[b], m, 2000))
            print(f"| {T} | {pct(s['pop|'])} | {pct(s['bt|'])} | {pct(s['bt+text|'])} | {pct(s['text'])} | {pct(wc['reached'])} | {pct(ext)} | {d('bt|', 'pop|')} | {d('bt+text|', 'pop|')} | {d('bt+text|', 'bt|')} |")
    print(f"\n## Fan task ({pop_label}), cold only: cold targets ranked among C(T)\n")
    bp = sel(fan, "cold", "T1", "bandpop", "recall@100")
    bx = sel(fan, "cold", "T1", "bt+text", "recall@100")
    names = ["random", "ctl|own", bp, "bandrp3", "text", "text_noband", bx]
    print(f"selected at T1 by R@100: {bp}, {bx}\n")
    print("| T | cases | targets | " + " | ".join(names) + " | text - bandpop | text_noband - random | text - ctl|own | text - bandrp3 | bt+text - bandpop |")
    print("|---|---|---|" + "---|" * (len(names) + 5))
    for T in ("T1", "T2", "T3"):
        r = {n: fan[(fan.scope == "cold") & (fan["T"] == T) & (fan.ranker == n)] for n in names}
        s = ek.summary(r["text"], 1000)
        d = lambda a, b: pct(ek.paired(r[a], r[b], "recall@100", 2000))
        print(f"| {T} | {s['cases']} | {s['targets']} | " + " | ".join(pct(ek.summary(r[n], 1000)["recall@100"]) for n in names)
              + f" | {d('text', bp)} | {d('text_noband', 'random')} | {d('text', 'ctl|own')} | {d('text', 'bandrp3')} | {d(bx, bp)} |")
    print("\nCold-only AUC (in-universe = C(T)):", {n: round(100 * ek.summary(fan[(fan.scope == 'cold') & (fan['T'] == 'T1') & (fan.ranker == n)], 200)['auc'][0], 2) for n in names})
    return pick

r0 = F[F.r0]
picks = block("round0-pages100 val fans, primary", r0)
block("all pages100 val fans", F)

print("\n## The person, album, pre-ship origins (origin-level interval) and post-ship\n")
pre, post = P[P.tag == "pre"], P[P.tag == "post"]
bp = sel(r0, "cold", "T1", "bandpop", "recall@100"); bx = sel(r0, "cold", "T1", "bt+text", "recall@100")
pk = sel(r0, "all", "T1", "pop|", "recall@100"); bk = sel(r0, "all", "T1", "bt|", "recall@100"); hk = sel(r0, "all", "T1", "bt+text|", "recall@100")
print(f"frozen from T1 (R@100): pop {pk}, bt {bk}, bt+text {hk}\n")
print("| Scope | Ranker | pre-ship R@100 [evalkit] | ceiling | post-ship R@100 | diff vs pop, origin-level |")
print("|---|---|---|---|---|---|")
for n in (pk, "pop|w=all", bk, hk, "text", "text_noband", "ctl|own"):
    a = pre[(pre.scope == "all") & (pre.ranker == n)]; b = pre[(pre.scope == "all") & (pre.ranker == pk)]
    s = ek.summary(a, 2000); q = ek.summary(post[(post.scope == "all") & (post.ranker == n)], 200)
    print(f"| all | {n} | {pct(s['recall@100'])} | {pct(s['ceiling'])} | {100 * q['recall@100'][0]:.2f} | {pct(origin_level(a, b))} |")
for n in ("random", "ctl|own", bp, "bandrp3", "text", "text_noband", bx):
    a = pre[(pre.scope == "cold") & (pre.ranker == n)]; b = pre[(pre.scope == "cold") & (pre.ranker == bp)]
    s = ek.summary(a, 2000)
    print(f"| cold | {n} | {pct(s['recall@100'])} | {pct(s['ceiling'])} | - | vs bandpop {pct(origin_level(a, b))} |")
print("\nPer origin, all scope, R@100 (pop / bt / bt+text) and targets:")
for o, g in pre[pre.scope == "all"].groupby("origin"):
    v = {n: (g[g.ranker == n]["rank"].astype(float).fillna(np.inf) < 100).mean() for n in (pk, bk, hk)}
    print(pd.Timestamp(o, unit="ms").date(), g[g.ranker == pk].shape[0], " / ".join(f"{100 * x:.1f}" for x in v.values()))

print("\n## Transfer: Kendall tau, fan T1 (r0) vs person pre-ship, R@100, over bt and bt+text variants\n")
names = sorted(n for n in r0[(r0.scope == "all")].ranker.unique() if n.startswith("bt"))
fr = {n: r0[(r0.scope == "all") & (r0["T"] == "T1") & (r0.ranker == n)] for n in names}
pr = {n: pre[(pre.scope == "all") & (pre.ranker == n)] for n in names}
print("tau [95%]:", ek.kendall_boot(fr, pr, "recall@100", 300))
