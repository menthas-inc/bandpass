"""The person's pre-ship holdout: frozen configs (selected on the fan task, R0 strict T1, per metric) against
metric-tuned popularity; the S8 test (ego popularity against global popularity); transfer (Kendall tau).

Two intervals: evalkit's (origins, then targets within origins) and the origin-level one the synthesis made primary
(origins resampled whole, each origin's recall over all its targets).

    ml/bin/py research/r1/structure/person.py out_s_T1 > research/r1/structure/person_strict.md
"""
import json, os, sqlite3, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek

D = "research/r1/structure/"
folder = sys.argv[1]
sel = json.load(open(f"{D}selected.json"))
POP = {(k.split("|")[0], k.split("|")[2]): v for k, v in sel.items() if k.split("|")[1] == "pop"}
# addendum 1: the stronger popularity (pop or pop2) replaces pop where its rows exist
STRONG = {(k.split("|")[0], k.split("|")[2]): v for k, v in sel.items() if k.split("|")[1] == "popstrong"}
MET = ("recall@20", "recall@100", "auc")
c = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
pct = lambda x: f"{100 * x:.2f}"
con = sqlite3.connect("file:data/snapshots/crawl-20261017T184704.db?mode=ro", uri=True)
R0 = {int(x[0]) for x in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id "
                                     "where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint = 'collection_items'")}


def origin_paired(a, b, m, boot=4000, seed=0):
    """Origins resampled whole: the mean over origins of each origin's metric difference."""
    ma, mb = ek.case_metrics(a).set_index("origin")[m], ek.case_metrics(b).set_index("origin")[m]
    d = (ma - mb.reindex(ma.index)).dropna().values
    rnd = np.random.default_rng(seed)
    B = np.array([d[rnd.integers(0, len(d), len(d))].mean() for _ in range(boot)])
    return float(d.mean()), float(np.quantile(B, .025)), float(np.quantile(B, .975))


print(f"# The person's pre-ship holdout ({folder})\n")
print("Configs frozen from the fan task (R0, strict, T1). Each cell: difference in points; first interval origin-level (primary), second evalkit's origin-then-target.\n")
for u in ("album", "track", "band", "label"):
    p = f"{D}{folder}/person_{u}.parquet"
    if not os.path.exists(p):
        continue
    d = pd.read_parquet(p)
    cp = f"{D}{folder}/ctl_person_{u}.parquet"
    if os.path.exists(cp):
        d = pd.concat([d, pd.read_parquet(cp)[d.columns]])
    pre = d[d.tag == "pre"]
    for m in MET:
        if (u, m) in STRONG and STRONG[(u, m)] in set(pre.ranker):
            POP[(u, m)] = STRONG[(u, m)]
    by = {n: g for n, g in pre.groupby("ranker")}
    any_ = next(iter(by.values()))
    cm = ek.case_metrics(any_)
    print(f"## {u}\n\n{len(cm)} origins, {len(any_)} targets, ceiling {pct(cm.ceiling.mean())} (mean over origins).\n")
    print("| family | metric | config | value | pop tuned | vs pop (origin-level) | vs pop (evalkit) |\n|---|---|---|---|---|---|---|")
    for f in ("rp3", "ease", "blend", "rrp3", "wrp3"):
        for m in MET:
            cn, pn = sel.get(f"{u}|{f}|{m}"), POP.get((u, m))
            if cn is None or pn is None or cn not in by:
                continue
            print(f"| {f} | {m} | `{cn}` | {pct(ek.case_metrics(by[cn])[m].mean())} | `{pn}` {pct(ek.case_metrics(by[pn])[m].mean())} | "
                  f"{c(origin_paired(by[cn], by[pn], m))} | {c(ek.paired(by[cn], by[pn], m, 2000))} |")
    # S8
    if "gpop|acc" in by:
        print("\nS8: ego popularity against global popularity and the controls (R@100 and AUC).\n")
        print("| ego | other | R@100 origin-level | R@100 evalkit | AUC origin-level |\n|---|---|---|---|---|")
        ego = POP.get((u, "recall@100"), "pop|w=60")
        for o in ("gpop|acc", "gpop|out", "ctl|random", "ctl|own", sel.get(f"{u}|shuf-rp3|recall@100", "shuf-rp3|a=0.5,b=0.0")):
            if o in by:
                print(f"| `{ego}` | `{o}` | {c(origin_paired(by[ego], by[o], 'recall@100'))} | {c(ek.paired(by[ego], by[o], 'recall@100', 2000))} | {c(origin_paired(by[ego], by[o], 'auc'))} |")
        print("\n| ranker | R@20 | R@100 | AUC | reached |\n|---|---|---|---|---|")
        for n in (ego, "gpop|acc", "gpop|out", "ctl|random", "ctl|own"):
            if n in by:
                cmn = ek.case_metrics(by[n])
                print(f"| `{n}` | {pct(cmn['recall@20'].mean())} | {pct(cmn['recall@100'].mean())} | {pct(cmn['auc'].mean())} | {pct(cmn['reached'].mean())} |")
    # transfer
    fp = f"{D}out_s_T1/fan_{u}.parquet"
    if os.path.exists(fp):
        fan = pd.read_parquet(fp)
        fan = fan[fan.fan.isin(R0)]
        for fams in (("rp3", "ease"), ("rp3", "ease", "rrp3", "wrp3"), ("rp3", "ease", "blend", "rrp3", "wrp3")):
            cos = sorted(n for n in by if n.split("|")[0] in fams and n in set(fan.ranker))
            fb = {n: g for n, g in fan[fan.ranker.isin(cos)].groupby("ranker")}
            r = []
            for m in ("recall@100", "auc"):
                t = ek.kendall_boot(fb, {n: by[n] for n in cos}, m, 300)
                r.append(f"{m} {t[0]:.2f} [{t[1]:.2f}, {t[2]:.2f}]")
            print(f"\nTransfer, Kendall tau over {len(cos)} configs of {'+'.join(fams)} (fan R0 T1 vs person pre-ship): " + "; ".join(r))
        print()
