"""Critic 1 audit of r1-supply: feed-like and recency-only baselines, interleave controls, hit decomposition,
availability of D_T hits at T.   ml/bin/py research/r1/supply/critic1/audit.py /work/data/snapshots/crawl-20261017T200735.db"""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from supply import world, person_meta, discographies, Supply, extend, s_scores, merge, order, origin_level, PRIMARY, cfg_name
from follows import followed

W = world(); pb, pl = person_meta(W); fol = followed(W)
S = Supply(W, discographies(sys.argv[1]), pb, pl)
# earliest dated list membership per album entity (any buyer, not only admissible fans)
e = W.edges[W.edges.src == "list"]
first_buy = e.assign(ent=e.key.map(S.to_a)).groupby("ent").t.min().to_dict()
rows, audit = [], []
for G, c in ek.person_cases(W, "album"):
    T = c.origin
    U = S.universe(T); Ab, Al = S.affinity(T)
    Gx, n0 = extend(G, U)
    H = Gx.hist([c.history]); Hg = G.hist([c.history]); mask = list(H[0].indices); N = len(Gx.ents)
    pad = lambda s: np.concatenate([np.asarray(s).ravel(), np.zeros(N - n0, np.float32)])
    P = pad(bl.popularity(G, Hg, [-1], 60)[0]); P120 = pad(bl.popularity(G, Hg, [-1], 120)[0]); P365 = pad(bl.popularity(G, Hg, [-1], 365)[0])
    R3 = pad(bl.rp3beta(G, Hg, [-1], 0.5, 0.0)[0])
    Sp = s_scores(Gx, U, Ab, Al, T, *PRIMARY)
    # recency only over D_T (owned bands' newest releases, no affinity, no cadence)
    rec = np.zeros(N, np.float32)
    for x, (b, l, d) in U.items(): rec[Gx.ent_index[x]] = 2 ** (-(T - d) / (180 * ek.DAY)) + 1e-12
    # feed: followed-before-T owners' releases with release_date < T, newest first (Bandcamp's feed at T), within G'
    fb = {b for b, t in fol.items() if t < T}
    feed = np.zeros(N, np.float32)
    for x, (b, l, d) in U.items():
        if S.ent_src[x] & fb: feed[Gx.ent_index[x]] = 2 ** (-(T - d) / (180 * ek.DAY)) + 1e-12
    sc = {"S-mix": merge([order(Sp), order(P)], mask, N), "pop|w=60": P, "pop|w=120": P120,
          "S": Sp, "rec": rec, "rec-mix": merge([order(rec), order(P)], mask, N),
          "feed": feed, "feed-mix": merge([order(feed), order(P)], mask, N),
          "S-mix120": merge([order(Sp), order(P120)], mask, N),
          "pop60+365": merge([order(P), order(P365)], mask, N), "pop60+rp3": merge([order(P), order(R3)], mask, N)}
    for n, s in sc.items():
        r = ek.evaluate(Gx, [c], s[None, :], n); r["cold"] = [t not in G.ent_index for t in r.target]; rows.append(r)
    # hits audit: S-mix and pop hits, with source and dates
    hs = {n: {t for t, k in zip(*[ek.evaluate(Gx, [c], sc[n][None, :], n)[x] for x in ("target", "rank")]) if k is not None and k < 100} for n in ("S-mix", "pop|w=60", "S", "feed")}
    for t in hs["S-mix"] | hs["pop|w=60"]:
        bought = min(at for k, at in W.owned.items() if S.to_a(k) == t)
        audit.append(dict(origin=str(pd.Timestamp(T, unit="ms").date()), target=t, in_smix=t in hs["S-mix"], in_pop=t in hs["pop|w=60"], in_S=t in hs["S"], in_feed=t in hs["feed"],
                          cold=t not in G.ent_index, inD=t in U, rel_days_before_T=round((T - U[t][2]) / ek.DAY) if t in U else None,
                          first_any_buyer_days_vs_T=round((first_buy[t] - T) / ek.DAY) if t in first_buy else None,
                          bought_days_after_T=round((bought - T) / ek.DAY), followed=bool(S.ent_src.get(t, set()) & fb)))
R = pd.concat(rows); pre = R[R.tag == "pre"]
g = lambda n: pre[pre.ranker == n]
f = lambda t: f"{100*t[0]:+.2f} [{100*t[1]:+.2f}, {100*t[2]:+.2f}]"
print("R@100 macro / micro hits (pre-ship)")
for n in sc:
    s = ek.summary(g(n), 200); hits = int((g(n)["rank"].astype(float) < 100).sum())
    print(f"  {n:12s} {100*s['recall@100'][0]:5.2f}  hits {hits}")
for a, b in (("S-mix", "feed-mix"), ("S-mix", "rec-mix"), ("S", "feed"), ("S", "rec"), ("S-mix", "pop|w=120"), ("S-mix120", "pop|w=120"),
             ("pop60+365", "pop|w=60"), ("pop60+rp3", "pop|w=60"), ("feed-mix", "pop|w=60")):
    print(f"  {a} - {b}: {f(origin_level(g(a), g(b)))}")
# micro discordance S-mix vs pop
a = g("S-mix").sort_values(["origin", "target"]); b = g("pop|w=60").sort_values(["origin", "target"])
ha = a["rank"].astype(float).values < 100; hb = b["rank"].astype(float).values < 100
print("discordant: S-mix only", int((ha & ~hb).sum()), "pop only", int((~ha & hb).sum()), "both", int((ha & hb).sum()))
# leave-one-origin-out on S-mix - pop
ca, cb = ek.case_metrics(g("S-mix")), ek.case_metrics(g("pop|w=60"))
d = 100 * (ca["recall@100"].values - cb["recall@100"].values)
print("per-origin diff", np.round(d, 2).tolist(), "n_targets", ca.n_targets.tolist() if "n_targets" in ca else "")
print("LOO means", np.round([np.delete(d, i).mean() for i in range(len(d))], 2).tolist())
A = pd.DataFrame(audit); pd.set_option("display.width", 250)
print(A.sort_values(["origin", "target"]).to_string(index=False))
