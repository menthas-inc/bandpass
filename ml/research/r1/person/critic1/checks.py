"""Critic 1 checks (no calls): (A) micro vs cart-mean ceiling, quarterly vs carts; (B) the served H6 blend (H6 top 50 +
pop ranks < 50) against pop top 100 under h6_estimate's own model, instead of the 150-item union; (C) the H6 ceiling
with the pre-registered 120-day window rather than any release before the origin."""
import sys, json, sqlite3
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from lib.bpdata import responses
from carts import cart_origins

W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
# (A)
for unit in (() if len(sys.argv) > 1 else ("track", "album")):
    for name, orig in (("quarterly", None), ("carts", cart_origins(W.owned, "2024-01-01"))):
        rows = [ek.evaluate(G, [c], bl.popularity(G, G.hist([c.history]), [-1], 60)) for G, c in ek.person_cases(W, unit, origins=orig, post_ship=False)]
        R = pd.concat(rows)
        print(f"A {unit} {name}: cases {R.origin.nunique()} targets {len(R)} micro ceiling {100*R.in_universe.mean():.1f} "
              f"cart-mean ceiling {100*R.groupby('origin').in_universe.mean().mean():.1f} micro R@100 {100*(R['rank'].astype(float) < 100).mean():.2f}")

conn = sqlite3.connect("file:data/snapshots/crawl-20261017T194515.db?mode=ro", uri=True)
disco = {}
for p, b, _ in responses(conn, "band_details"):
    bid = int(p["band_id"])
    if bid not in disco:
        disco[bid] = {f"{'a' if d['item_type'] == 'album' else 't'}{d['item_id']}": ek.ms(d["release_date"])
                      for d in b.get("discography", []) if d.get("release_date")}
S = json.load(open("research/r1/person/out/sample_bands.json"))
sel = set(json.load(open("research/r1/person/out/disco_bands.json")))
sample = [b for b in S["sample"] if b in disco]
band = W.meta["band"].to_dict(); ab = W.meta.groupby("album")["band"].first().to_dict()
R = pd.read_parquet("research/r1/person/out/grid-2022-g72/album_disc.parquet")
R = R[(R.ranker == "pop|w=60") & (R.tag == "pre")]
WIN = 120 * ek.DAY
MIX = len(sys.argv) > 1
out = []
for o, g in R.groupby("origin"):
    aff = {}
    for k, at in W.owned.items():
        if at < o:
            aff[band.get(k)] = aff.get(band.get(k), 0) + np.exp(-(o - at) / (365 * ek.DAY))
    n_s = [sum(1 for key, r in disco[b].items() if o - WIN <= r < o and key not in W.owned) for b in sample if f"b{b}" in aff]
    n_sel = [sum(1 for key, r in disco[b].items() if o - WIN <= r < o and key not in W.owned) for b in sel if f"b{b}" in aff and b in disco]
    rate = float(np.mean(n_s))
    if MIX: rate = (rate * 829 + sum(n_sel)) / (829 + len(n_sel))  # population rate: the 90 selected owned bands are owned bands too
    for t, rank, inu in zip(g.target, g["rank"], g.in_universe):
        b = band.get(t) or ab.get(t)
        hit, inwin, anyb = False, False, False
        if b in aff and b[1:].isdigit() and int(b[1:]) in disco:
            r = disco[int(b[1:])].get(t)
            anyb = r is not None and r < o
            inwin = r is not None and o - WIN <= r < o
            if inwin:
                above = sum(1 for bb, a in aff.items() if a > aff[b]) * rate
                newer = sum(1 for key, rr in disco[int(b[1:])].items() if r < rr < o and key not in W.owned)
                hit = above + newer < 50
        rk = float(rank) if rank == rank and rank is not None else np.inf
        out.append((o, t, hit, rk < 100, rk < 50, bool(inu), bool(inu) or anyb, bool(inu) or inwin, rate, np.mean(n_sel) if n_sel else np.nan))
d = pd.DataFrame(out, columns=["origin", "target", "h6", "p100", "p50", "inu", "inu_any", "inu_win", "rate", "rate_sel"])
d["union150"] = d.h6 | d.p100
d["blend100"] = d.h6 | d.p50
cart = d.groupby("origin")[["h6", "p100", "p50", "union150", "blend100", "inu", "inu_any", "inu_win", "rate", "rate_sel"]].mean()
for per, m in (("2022-23", cart.index < ek.ms("2024-01-01")), ("2024+", cart.index >= ek.ms("2024-01-01")), ("all", cart.index > 0)):
    c = 100 * cart[m]
    print(f"B/C {per}: carts {m.sum()} H6top50 {c.h6.mean():.1f} pop<50 {c.p50.mean():.1f} pop<100 {c.p100.mean():.1f} "
          f"union150 {c.union150.mean():.1f} BLEND100 {c.blend100.mean():.1f} | ceiling {c.inu.mean():.1f} any-release {c.inu_any.mean():.1f} 120d-window {c.inu_win.mean():.1f} "
          f"| releases/band/120d sampled {c.rate.mean()/100:.2f} outcome-selected {c.rate_sel.mean()/100:.2f}")
    dd = (cart[m].blend100 - cart[m].p100).values
    rng = np.random.default_rng(0); bs = [dd[rng.integers(0, len(dd), len(dd))].mean() for _ in range(2000)]
    print(f"   blend100 - pop100 (model-based, cart bootstrap): {100*dd.mean():.2f} [{100*np.quantile(bs,.025):.2f}, {100*np.quantile(bs,.975):.2f}]")
