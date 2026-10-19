"""H9 (prereg addendum 3): ceiling_gain.py under strict admissibility, and upgrade orders by a reward computed as of each
origin (shared memberships, newest membership, 20-item page keys in the degree-2 set) against random. Pre-ship origins
only; 0 calls (every answer cached). Also the album 2-core size (albums with 2+ fans) as a density measure.

    ml/bin/py research/r0/testbed/replay2.py data/snapshots/crawl-20261017T154616.db > research/r0/testbed/replay2.md
"""
import hashlib, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.bpdata import load_export

W = ek.load_world(sys.argv[1])
x = load_export()
p20 = pd.DataFrame([(int(r.fan_id), r.key, ek._month_end(r.month), "p20") for r in x.edges.itertuples() if r.fan_id in W.pages100 and r.month == r.month and r.month],
                   columns=["fan", "key", "t", "src"])
E = pd.concat([W.edges, p20], ignore_index=True)
TO = {u: ek.unit_of(W, u) for u in ("album", "band")}  # unit_of builds a dict per call: build once
for u in ("album", "band"):
    E[u] = E.key.map(TO[u])
P100 = np.array(sorted(W.pages100))
crawled = set(W.edges.fan[W.edges.src != "list"]) | set(P100)
LEVELS = (0, 100, 250, 500, 1000)
h = lambda f: hashlib.md5(f"bandpass-r0-order:{f}".encode()).hexdigest()
origins = [t for t in ek.person_origins() if t < ek.SHIP]
ends = [min(origins[i + 1] if i + 1 < len(origins) else t + ek.HORIZON, ek.SHIP) for i, t in enumerate(origins)]
res = []
for t, end in zip(origins, ends):
    had = {k for k, at in W.owned.items() if at < t} | {k for k, at in W.wished.items() if 0 < at < t}
    L = E[(E.src == "list") & (E.t < t) & E.key.isin(had)]
    shared = L.fan.value_counts()
    adm = {False: set(shared.index) & crawled, True: set(shared.index[shared >= W.min_shared]) & crawled}
    pre = E[(E.t < t) & ((E.src != "list") | E.key.isin(had))]
    lvl0 = pre[pre.src != "p100"]
    deg = lvl0[lvl0.fan.isin(adm[True])].groupby("key").fan.nunique()
    dense = set(deg.index[deg >= 2])
    p20t = lvl0[(lvl0.src == "p20") & lvl0.fan.isin(set(P100))]
    rewards = {"shared": shared, "recent": L.groupby("fan").t.max(), "core": p20t[p20t.key.isin(dense)].fan.value_counts()}
    orders = {f"random{s}": np.random.default_rng(s).permutation(P100) for s in range(5)}
    for name, r in rewards.items():
        orders[name] = np.array(sorted(P100, key=lambda f: (-r.get(f, -1), h(f))))
    tg = {u: {TO[u](k) for k, at in W.owned.items() if t <= at < end} - {TO[u](k) for k, at in W.owned.items() if at < t} for u in ("album", "band")}
    for strict in (True, False):
        for oname, order in orders.items():
            if not strict and not oname.startswith("random"):
                continue
            for n in LEVELS:
                chosen = set(order[:n])
                keep = pre.fan.isin(adm[strict]) & ~((pre.src == "p100") & ~pre.fan.isin(chosen)) & ~((pre.src == "p20") & pre.fan.isin(chosen))
                g = pre[keep]
                core = int((g.groupby("album").fan.nunique() >= 2).sum())
                for u in ("album", "band"):
                    if tg[u]:
                        uni = set(g[u].unique())
                        res.append((strict, oname, n, u, t, len(tg[u]), len(tg[u] & uni), core))
    print(f"origin {pd.Timestamp(t, unit='ms').date()} done", file=sys.stderr, flush=True)

d = pd.DataFrame(res, columns=["strict", "order", "fans", "unit", "origin", "targets", "in_universe", "core2"])
d["ceiling"] = d.in_universe / d.targets
d["kind"] = d.order.where(~d.order.str.startswith("random"), "random")
print("# Crawl replay under strict admissibility, reward orders against random\n")
print("Person pre-ship origins (9), macro mean of the reach ceiling (%), and the album 2-core (albums with 2+ fans, mean over origins). "
      "random: mean over 5 seeds [min, max]. Rewards as of each origin. 0 calls.\n")
print("| Admissibility | Unit | Order | " + " | ".join(f"{n}" for n in LEVELS) + " | points / 100 calls (0 to 1,000) |")
print("|---|---|---|" + "---|" * (len(LEVELS) + 1))
for strict in (False, True):
    for u in ("album", "band"):
        for kind in ("random", "shared", "recent", "core"):
            g = d[(d.strict == strict) & (d.unit == u) & (d.kind == kind)]
            if g.empty:
                continue
            m = g.groupby(["fans", "order"]).ceiling.mean().groupby("fans")
            mean, lo, hi = m.mean(), m.min(), m.max()
            cells = [f"{100 * mean[n]:.1f}" + (f" [{100 * lo[n]:.1f}, {100 * hi[n]:.1f}]" if kind == "random" and 0 < n < 1000 else "") for n in LEVELS]
            print(f"| {'strict' if strict else 'non-strict'} | {u} | {kind} | " + " | ".join(cells) + f" | {100 * (mean[1000] - mean[0]) / 10:.2f} |")
print("\nAlbum 2-core size (mean over origins), strict:\n")
print("| Order | " + " | ".join(str(n) for n in LEVELS) + " |\n|---|" + "---|" * len(LEVELS))
for kind in ("random", "shared", "recent", "core"):
    g = d[d.strict & (d.unit == "album") & (d.kind == kind)].groupby("fans").core2.mean()
    print(f"| {kind} | " + " | ".join(f"{g[n]:.0f}" for n in LEVELS) + " |")
