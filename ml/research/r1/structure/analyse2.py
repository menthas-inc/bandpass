"""Prereg addendum 3 tables (P1 to P5) from r2.py's rows (out_rev/) and the round's saved rows (out_s_T1).

    ml/bin/py research/r1/structure/analyse2.py > research/r1/structure/review1.md
"""
import os, sqlite3, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from scipy.stats import kendalltau
from lib import evalkit as ek

D = "research/r1/structure/"
O = D + "out_rev/"
con = sqlite3.connect("file:data/snapshots/crawl-20261017T184704.db?mode=ro", uri=True)
R0 = {int(x[0]) for x in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id "
                                     "where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint = 'collection_items'")}
RP, P2, P1, TW = "rp3|a=0.75,b=0.0", "pop2|w=30,g=2", "pop|w=730", "shuf-rp3|a=0.75,b=0.0"
c = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
pct = lambda x: f"{100 * x:.2f}"


def cluster_paired(a, b, m, groups=None, boot=4000, seed=0):
    """Person: cases (carts or quarters) resampled whole, or groups of cases resampled whole. Returns (point, lo, hi, se)."""
    ma, mb = ek.case_metrics(a).set_index("origin")[m], ek.case_metrics(b).set_index("origin")[m]
    d = (ma - mb.reindex(ma.index)).dropna()
    g = np.arange(len(d)) if groups is None else pd.factorize(groups(d.index))[0]
    cl = [d.values[g == k] for k in range(g.max() + 1)]
    rnd = np.random.default_rng(seed)
    B = np.array([np.concatenate([cl[k] for k in rnd.integers(0, len(cl), len(cl))]).mean() for _ in range(boot)])
    return float(d.mean()), float(np.quantile(B, .025)), float(np.quantile(B, .975)), float(B.std())


quarter = lambda idx: pd.to_datetime(np.asarray(idx), unit="ms").to_period("Q").astype(str)
out = print
out("# Review 1 tables (prereg addendum 3)\n")
out("Snapshot crawl-20261017T184704, 0 calls. Frozen configs: band `rp3|a=0.75,b=0.0` against `pop2|w=30,g=2`, `pop|w=730` and its shuffled twin.\n")

# ---------------------------------------------------------------- P1
p = O + "person_cart_band.parquet"
if os.path.exists(p):
    pc = pd.read_parquet(p); pc = pc[pc.tag == "pre"]
    by = {n: g for n, g in pc.groupby("ranker")}
    cm = ek.case_metrics(by[RP])
    out(f"## P1. Band on the person's carts (pre-ship, strict)\n\n{len(cm)} carts with a new-band target, {len(by[RP])} targets, "
        f"{len(set(quarter(cm.origin)))} quarters; ceiling {pct(cm.ceiling.mean())}; mean targets a cart {len(by[RP]) / len(cm):.1f}.\n")
    out("| ranker | R@20 | R@100 | AUC |\n|---|---|---|---|")
    for n in (RP, P2, P1, TW, "blend|w=30,g=2", "rrp3|w=365,a=0.75", "rrp3|w=120,a=0.5", "ctl|random"):
        if n in by:
            m = ek.case_metrics(by[n])
            out(f"| `{n}` | {pct(m['recall@20'].mean())} | {pct(m['recall@100'].mean())} | {pct(m['auc'].mean())} |")
    out("\n| difference | metric | carts resampled | quarters resampled | MDE (carts) |\n|---|---|---|---|---|")
    for o in (P2, P1, TW):
        for m in ("recall@100", "recall@20", "auc"):
            t = cluster_paired(by[RP], by[o], m); q = cluster_paired(by[RP], by[o], m, quarter)
            out(f"| {RP} minus {o} | {m} | {c(t)} | {c(q)} | {100 * 2.8 * t[3]:.2f} |")
    for n in ("blend|w=30,g=2", "rrp3|w=365,a=0.75"):
        t = cluster_paired(by[n], by[P2], "recall@100"); out(f"| {n} minus {P2} | recall@100 | {c(t)} | {c(cluster_paired(by[n], by[P2], 'recall@100', quarter))} | |")
    # best popularity on the person in hindsight (not a test, the bar the walk would have to clear)
    pops = [n for n in by if n.split("|")[0] in ("pop", "pop2")]
    best = max(pops, key=lambda n: ek.case_metrics(by[n])["recall@100"].mean())
    out(f"\nHindsight-best popularity on the carts (R@100): `{best}` {pct(ek.case_metrics(by[best])['recall@100'].mean())}; "
        f"rp3 minus it {c(cluster_paired(by[RP], by[best], 'recall@100'))} (selection on the test set, so optimistic for popularity).\n")

# ---------------------------------------------------------------- P4
out("## P4. Transfer at band, R@100, point Kendall tau (no interval, see prereg addendum 3)\n")
fan = pd.concat([pd.read_parquet(f"{D}out_s_T1/fan_band.parquet"), pd.read_parquet(f"{D}out_s_T1/ctl_fan_band.parquet")])
fan = fan[fan.fan.isin(R0)]
fm = {n: ek.case_metrics(g)["recall@100"].mean() for n, g in fan.groupby("ranker")}
pq = pd.concat([pd.read_parquet(f"{D}out_s_T1/person_band.parquet"), pd.read_parquet(f"{D}out_s_T1/ctl_person_band.parquet")])
pq = pq[pq.tag == "pre"]
pqm = {n: ek.case_metrics(g)["recall@100"].mean() for n, g in pq.groupby("ranker")}
sides = {"quarters (9)": pqm}
if os.path.exists(p):
    sides["carts"] = {n: ek.case_metrics(g)["recall@100"].mean() for n, g in by.items()}
out("| configs | person side | n | tau |\n|---|---|---|---|")
for fams in (("rp3",), ("pop", "pop2"), ("pop", "pop2", "rp3"), ("pop", "pop2", "rp3", "ease")):
    for k, pm in sides.items():
        ns = sorted(n for n in fm if n in pm and n.split("|")[0] in fams)
        if len(ns) > 3:
            out(f"| {'+'.join(fams)} | {k} | {len(ns)} | {kendalltau([fm[n] for n in ns], [pm[n] for n in ns]).statistic:.2f} |")
out("\nThe decision itself: the fan task says walk over popularity. On the person, each family that holds on fans, frozen config minus pop2 (R@100):\n")
out("| family | config | fan R0 T1 | person quarters (origin-level) | person carts |\n|---|---|---|---|---|")
byq = {n: g for n, g in pq.groupby("ranker")}
for fam, n in (("rp3", RP), ("blend", "blend|w=30,g=2"), ("rrp3", "rrp3|w=365,a=0.75"), ("core2-rp3", "core2-rp3|a=0.75,b=0.0"), ("ease", "ease|l=1000")):
    fa = fan[fan.ranker == n]; fb = fan[fan.ranker == P2]
    f_ = c(ek.paired(fa, fb, "recall@100", 2000)) if len(fa) else "-"
    q_ = c(cluster_paired(byq[n], byq[P2], "recall@100")) if n in byq else "-"
    k_ = c(cluster_paired(by[n], by[P2], "recall@100")) if os.path.exists(p) and n in by else "not run"
    out(f"| {fam} | `{n}` | {f_} | {q_} | {k_} |")
out()

# ---------------------------------------------------------------- P2
out("## P2. Replication on fans never used as cases (strict, frozen configs, R@100)\n")
out("| cutoff | population | cases | rp3 | pop2 | rp3 minus pop2 | rp3 minus pop w=730 | rp3 minus twin |\n|---|---|---|---|---|---|---|---|")
pooled = []
for tag in ("T1", "T2", "T3", "T4"):
    f = f"{O}fan_band_{tag}.parquet"
    if not os.path.exists(f):
        continue
    d = pd.read_parquet(f)
    tb = d.tag
    pops_ = {"R0-train": d[(tb == "train") & d.fan.isin(R0)], "FULL-train": d[tb == "train"],
             "R0-val (check: the round's rows)": d[(tb == "val") & d.fan.isin(R0)], "NEW-val (this round's config)": d[(tb == "val") & ~d.fan.isin(R0)]}
    if tag == "T4":
        pops_ = {"val+train, all pages": d, "R0 val+train": d[d.fan.isin(R0)]}
    else:
        pooled.append(d.assign(cut=tag))
    for k, x in pops_.items():
        a, b = x[x.ranker == RP], x[x.ranker == P2]
        if a.empty:
            continue
        n = ek.case_metrics(a)
        out(f"| {tag} | {k} | {len(n)} | {pct(n['recall@100'].mean())} | {pct(ek.case_metrics(b)['recall@100'].mean())} | "
            f"{c(ek.paired(a, b, 'recall@100'))} | {c(ek.paired(a, x[x.ranker == P1], 'recall@100'))} | {c(ek.paired(a, x[x.ranker == TW], 'recall@100'))} |")
out()

# ---------------------------------------------------------------- P5
if pooled:
    out("## P5. Closeness: band rp3 minus pop2 R@100 by decile of s (cut per cutoff), T1 to T3 pooled, fan-clustered\n")
    out("| decile of s | cases | fans | median s | rp3 minus pop2 | rp3 minus twin |\n|---|---|---|---|---|---|")
    al = pd.concat(pooled)
    cv = pd.concat([pd.read_parquet(f"{O}cov_band_{t}.parquet").assign(cut=t) for t in ("T1", "T2", "T3")])
    cv["dec"] = cv.groupby("cut").s.transform(lambda s: pd.qcut(s.rank(method="first"), 10, labels=False))
    al = al.merge(cv[["fan", "cut", "dec", "s"]], on=["fan", "cut"])
    al["origin"] = al["cut"].map({"T1": 1, "T2": 2, "T3": 3})  # cases are (fan, cutoff); ek.paired clusters by fan
    for lab, sel in (("top decile", al.dec == 9), ("deciles 8-9", al.dec >= 8), ("deciles 0-4", al.dec <= 4), ("all", al.dec >= 0)):
        x = al[sel]
        a, b, t = x[x.ranker == RP], x[x.ranker == P2], x[x.ranker == TW]
        out(f"| {lab} | {len(ek.case_metrics(a))} | {a.fan.nunique()} | {int(x.s.median())} | {c(ek.paired(a, b, 'recall@100'))} | {c(ek.paired(a, t, 'recall@100'))} |")
    out()

# ---------------------------------------------------------------- P3
out("## P3. 012 (shipped, fixed port) against two-window popularity, album, R0 val, strict\n")
out("| cutoff | cases | 012 R@100 | pop2 R@100 | pop2 minus 012 R@100 | AUC: pop2 cut to 1,000 minus 012 | AUC within the port's pool: pop2 minus 012 | targets in pool |\n|---|---|---|---|---|---|---|---|")
for tag in ("T1", "T2", "T3"):
    f = f"{O}port_album_{tag}.parquet"
    if not os.path.exists(f):
        continue
    d = pd.read_parquet(f); d = d[d.fan.isin(R0)]
    g = {n: x for n, x in d.groupby("ranker")}
    pt, pp = g["012|l2=0.01,steps=120"], g["pop2|w=30,g=0.5"]
    pa = pd.read_parquet(f"{O}poolauc_album_{tag}.parquet"); pa = pa[pa.fan.isin(R0)]
    per = (pa.assign(d=pa.pool_auc_pop2 - pa.pool_auc_012).groupby("fan").d.mean())
    rnd = np.random.default_rng(0)
    B = [per.values[rnd.integers(0, len(per), len(per))].mean() for _ in range(2000)]
    out(f"| {tag} | {len(ek.case_metrics(pt))} | {pct(ek.case_metrics(pt)['recall@100'].mean())} | {pct(ek.case_metrics(pp)['recall@100'].mean())} | "
        f"{c(ek.paired(pp, pt, 'recall@100'))} | {c(ek.paired(g['pop2cut1000|w=60,g=2'], pt, 'auc'))} | "
        f"{c((per.mean(), np.quantile(B, .025), np.quantile(B, .975)))} | {len(pa)} of {len(pt)} |")

# ---------------------------------------------------------------- P1 secondary (addendum 4): carts since 2021
p21 = O + "person_cart_band_2021.parquet"
if os.path.exists(p21):
    x = pd.read_parquet(p21); x = x[x.tag == "pre"]; b21 = {n: g for n, g in x.groupby("ranker")}
    out(f"\n## P1 secondary: carts since 2021 ({len(ek.case_metrics(b21[RP]))} carts, {len(b21[RP])} targets)\n")
    out("| difference | R@100, carts resampled | quarters resampled |\n|---|---|---|")
    for o in (P2, P1, TW):
        out(f"| {RP} minus {o} | {c(cluster_paired(b21[RP], b21[o], 'recall@100'))} | {c(cluster_paired(b21[RP], b21[o], 'recall@100', quarter))} |")

# ---------------------------------------------------------------- S10 (addendum 5)
if os.path.exists(O + "cb_band_T1.parquet"):
    out("\n## S10. Co-buyer popularity (the fan-task mirror of the person's popularity), band, strict, R@100\n")
    v1 = pd.read_parquet(O + "cb_band_T1.parquet"); v1 = v1[(v1.tag == "val") & v1.fan.isin(R0)]
    sc = {n: ek.case_metrics(g)["recall@100"].mean() for n, g in v1.groupby("ranker")}
    CBS = max(sc, key=sc.get)
    out("Selected on R0-val T1: " + ", ".join(f"`{n}` {pct(v)}" for n, v in sorted(sc.items(), key=lambda t: -t[1])) + f". Frozen: `{CBS}`.\n")
    out("| cutoff | population | cases | cbpop | rp3 minus cbpop | cbpop minus pop2 | rp3 minus pop2 |\n|---|---|---|---|---|---|---|")
    for tag in ("T1", "T2", "T3"):
        cb = pd.read_parquet(f"{O}cb_band_{tag}.parquet"); d = pd.read_parquet(f"{O}fan_band_{tag}.parquet")
        for k, f in (("R0-train", lambda z: z[(z.tag == "train") & z.fan.isin(R0)]), ("FULL-train", lambda z: z[z.tag == "train"])):
            a, b, q = f(d[d.ranker == RP]), f(cb[cb.ranker == CBS]), f(d[d.ranker == P2])
            out(f"| {tag} | {k} | {len(ek.case_metrics(a))} | {pct(ek.case_metrics(b)['recall@100'].mean())} | {c(ek.paired(a, b, 'recall@100'))} | "
                f"{c(ek.paired(b, q, 'recall@100'))} | {c(ek.paired(a, q, 'recall@100'))} |")
    if os.path.exists(O + "cb_person_cart_band.parquet") and os.path.exists(p):
        x = pd.read_parquet(O + "cb_person_cart_band.parquet"); x = x[x.tag == "pre"]; bc = {n: g for n, g in x.groupby("ranker")}
        out(f"\nPerson carts (2024): `{CBS}` R@100 {pct(ek.case_metrics(bc[CBS])['recall@100'].mean())}; minus pop2 {c(cluster_paired(bc[CBS], by[P2], 'recall@100'))}; "
            f"rp3 minus it {c(cluster_paired(by[RP], bc[CBS], 'recall@100'))}.")
        for n in sorted(bc):
            out(f"- `{n}` R@100 {pct(ek.case_metrics(bc[n])['recall@100'].mean())}")

# ---------------------------------------------------------------- P3 person (carts, album)
pp_ = O + "port_person_cart_album.parquet"
if os.path.exists(pp_):
    x = pd.read_parquet(pp_); x = x[x.tag == "pre"]; bp = {n: g for n, g in x.groupby("ranker")}
    z = "012|l2=0.01,steps=120"
    out(f"\n## P3 person: 012 on the person's album carts (2024, pre-ship, strict; {len(ek.case_metrics(bp[z]))} carts, {len(bp[z])} targets)\n")
    for n in sorted(bp):
        m = ek.case_metrics(bp[n]); out(f"- `{n}` R@20 {pct(m['recall@20'].mean())}, R@100 {pct(m['recall@100'].mean())}, AUC {pct(m['auc'].mean())}, ceiling {pct(m['ceiling'].mean())}")
    for n, m in (("pop2|w=30,g=0.5", "recall@100"), ("pop2|w=30,g=0.5", "recall@20"), ("pop2|w=60,g=2", "auc")):
        out(f"- {n} minus 012, {m}: carts {c(cluster_paired(bp[n], bp[z], m))}; quarters {c(cluster_paired(bp[n], bp[z], m, quarter))}")
