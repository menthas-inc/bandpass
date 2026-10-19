"""Tables from run.py's rows: the baseline table, the paired differences, the controls, the transfer.

    ml/bin/py research/r0/testbed/analyse.py research/r0/testbed/out > research/r0/testbed/out/tables.md
"""
import glob, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek

out = sys.argv[1]
BOOT = 2000
fam = lambda n: n.split("|")[0]
pct = lambda x: f"{100 * x:.2f}"
ci = lambda t: f"{pct(t[0])} [{pct(t[1])}, {pct(t[2])}]"
rows = {}
for p in sorted(glob.glob(f"{out}/*.parquet")):
    d = pd.read_parquet(p)
    task, unit = d.task.iloc[0], d.unit.iloc[0]
    for name, g in d.groupby("ranker"):
        if task == "person":
            rows[(task + "-pre", unit, name)] = g[g.tag == "pre"]
            rows[(task + "-post", unit, name)] = g[g.tag == "post"]
        else:
            rows[(task, unit, name)] = g
units = [u for u in ek.UNITS if any(k[1] == u for k in rows)]
mean = lambda r, m="recall@20": ek.case_metrics(r)[m].mean() if len(r) else float("nan")

print("# Round 0 baseline tables (r0-testbed)\n")
print("Fan task: validation fans with 100-item pages, T = 2026-07-01, targets in the next 90 days. Person: origins every 3 months 2024-01-01..2026-07-01, 90-day windows cut at 2026-09-11 (pre); post = 2026-09-11..newest purchase. Recall in %, 95% bootstrap intervals (fans resampled; person: origins then targets).\n")
selected = {}
for u in units:
    names = sorted({k[2] for k in rows if k[1] == u and k[0] == "fan"})
    fan = {n: mean(rows[("fan", u, n)]) for n in names}
    for f in ("pop", "rp3", "ease", "012"):
        cand = [n for n in names if fam(n) == f]
        if cand:
            selected[(u, f)] = max(cand, key=lambda n: (fan[n], n))
    for f in ("ctl", "shuf-rp3"):
        for n in names:
            if fam(n) == f:
                selected[(u, n)] = n
    selected[(u, "shuf-rp3")] = "shuf-" + selected[(u, "rp3")]

print("## Baseline table (configuration selected on fan validation recall@20, equal 12-config budgets)\n")
print("| Unit | Ranker (selected) | Fan R@20 | Fan R@100 | Fan AUC | Fan ceiling | Person pre R@20 | Person pre R@100 | Person pre AUC | Person pre ceiling | Post R@20 | Post R@100 | Post AUC | Post ceiling |")
print("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
for u in units:
    for f in ("pop", "rp3", "ease", "012", "ctl|own", "ctl|random", "shuf-rp3"):
        n = selected.get((u, f))
        if not n:
            continue
        s = ek.summary(rows[("fan", u, n)], BOOT)
        pr = rows.get(("person-pre", u, n)); po = rows.get(("person-post", u, n))
        sp_ = ek.summary(pr, BOOT) if pr is not None and len(pr) else {}
        so = ek.summary(po, BOOT) if po is not None and len(po) else {}
        g = lambda d, m: ci(d[m]) if m in d else "n/a"
        print(f"| {u} | {n} | {g(s, 'recall@20')} | {g(s, 'recall@100')} | {g(s, 'auc')} | {pct(s['ceiling'][0])} | {g(sp_, 'recall@20')} | {g(sp_, 'recall@100')} | {g(sp_, 'auc')} | {pct(sp_['ceiling'][0]) if sp_ else 'n/a'} | {g(so, 'recall@20')} | {g(so, 'recall@100')} | {g(so, 'auc')} | {pct(so['ceiling'][0]) if so else 'n/a'} |")
    s = ek.summary(rows[("fan", u, selected[(u, 'pop')])], 10)
    print(f"| {u} | (fan cases {s['cases']}, targets {s['targets']}) | | | | | | | | | | | | |")

print("\n## Paired differences (recall@20 and recall@100, points; a - b)\n")
print("| Unit | Task | a | b | Δ R@20 [95%] | Δ R@100 [95%] | Δ AUC [95%] |")
print("|---|---|---|---|---|---|---|")
for u in units:
    fan_names = {f: selected.get((u, f)) for f in ("pop", "rp3", "ease", "012")}
    co = [n for f, n in fan_names.items() if f != "pop" and n]
    best_co = max(co, key=lambda n: mean(rows[("fan", u, n)]))
    pairs = [(best_co, fan_names["pop"]), ("ctl|own", fan_names["pop"]), (best_co, "ctl|own"), (selected[(u, "shuf-rp3")], fan_names["pop"]), (fan_names["rp3"], selected[(u, "shuf-rp3")])]
    for task in ("fan", "person-pre", "person-post"):
        for a, b in pairs:
            ra, rb = rows.get((task, u, a)), rows.get((task, u, b))
            if ra is None or rb is None or not len(ra):
                continue
            d20, d100, dauc = ek.paired(ra, rb, "recall@20", BOOT), ek.paired(ra, rb, "recall@100", BOOT), ek.paired(ra, rb, "auc", BOOT)
            print(f"| {u} | {task} | {a} | {b} | {ci(d20)} | {ci(d100)} | {ci(dauc)} |")

print("\n## Transfer: Kendall tau between the fan task's and the person's (pre-ship) ordering of every configuration\n")
print("| Unit | Configs | tau R@20 [95%] | tau R@100 [95%] | tau AUC [95%] |")
print("|---|---|---|---|---|")
for u in units:
    names = [k[2] for k in rows if k[0] == "fan" and k[1] == u and fam(k[2]) in ("pop", "rp3", "ease", "012")]
    fr = {n: rows[("fan", u, n)] for n in names}
    pr = {n: rows[("person-pre", u, n)] for n in names if ("person-pre", u, n) in rows and len(rows[("person-pre", u, n)])}
    if len(pr) < 4:
        continue
    t20 = ek.kendall_boot(fr, pr, "recall@20", 500)
    t100 = ek.kendall_boot(fr, pr, "recall@100", 500)
    f3 = lambda t: f"{t[0]:.2f} [{t[1]:.2f}, {t[2]:.2f}]"
    tauc = ek.kendall_boot(fr, pr, "auc", 500)
    print(f"| {u} | {len(pr)} | {f3(t20)} | {f3(t100)} | {f3(tauc)} |")

print("\n## The person by origin (selected configs)\n")
print("| Unit | Origin | Tag | Targets | Ceiling | pop R@100 / AUC | rp3 R@100 / AUC | ease R@100 / AUC | own R@100 / AUC |")
print("|---|---|---|---|---|---|---|---|---|")
for u in units:
    by = {}
    for f in ("pop", "rp3", "ease", "ctl|own"):
        n = selected.get((u, f))
        if not n:
            continue
        for tag in ("pre", "post"):
            r = rows.get((f"person-{tag}", u, n))
            if r is None or not len(r):
                continue
            for _, x in ek.case_metrics(r).iterrows():
                by.setdefault((x.origin, tag), {})[f] = x
    for (o, tag), d in sorted(by.items()):
        x = next(iter(d.values()))
        n_t = int(len(rows[(f"person-{tag}", u, selected[(u, 'pop')])].query("origin == @o")))
        print(f"| {u} | {pd.Timestamp(o, unit='ms').date()} | {tag} | {n_t} | {pct(x['ceiling'])} | " + " | ".join(f"{pct(d[f]['recall@100'])} / {d[f]['auc']:.2f}" if f in d else "n/a" for f in ("pop", "rp3", "ease", "ctl|own")) + " |")

print("\n## Every configuration (recall@20 %, fan validation / person pre; AUC fan / person pre)\n")
for u in units:
    names = sorted({k[2] for k in rows if k[0] == "fan" and k[1] == u})
    line = []
    for n in names:
        pr = rows.get(("person-pre", u, n))
        ok = pr is not None and len(pr)
        line.append(f"{n}: {pct(mean(rows[('fan', u, n)]))} / {pct(mean(pr)) if ok else 'n/a'}; {ek.case_metrics(rows[('fan', u, n)])['auc'].mean():.3f} / {ek.case_metrics(pr)['auc'].mean() if ok else float('nan'):.3f}")
    print(f"- **{u}**: " + "; ".join(line))

if len(sys.argv) > 2:
    W = ek.load_world(sys.argv[2])
    print("\n## The person: what a window's purchases are (pre-ship origins pooled, then post-ship)\n")
    print("| Unit | Tag | Purchases | Distinct entities | Already in history (repeat) | New entities (targets) |")
    print("|---|---|---|---|---|---|")
    origins = ek.person_origins()
    for u in ek.UNITS:
        to = ek.unit_of(W, u)
        for tag, spans in (("pre", [(t, min(origins[i + 1] if i + 1 < len(origins) else t + ek.HORIZON, ek.SHIP)) for i, t in enumerate(origins)]), ("post", [(ek.SHIP, max(W.owned.values()) + 1)])):
            n = ents = rep = 0
            for t, e in spans:
                hist = {to(k) for k, at in W.owned.items() if at < t}
                win = {to(k) for k, at in W.owned.items() if t <= at < e}
                n += sum(1 for at in W.owned.values() if t <= at < e)
                ents += len(win); rep += len(win & hist)
            print(f"| {u} | {tag} | {n} | {ents} | {rep} ({pct(rep / max(ents, 1))}%) | {ents - rep} |")
