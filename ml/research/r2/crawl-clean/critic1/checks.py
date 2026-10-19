"""Critic 1 checks on r2-crawl-clean. 0 calls.

    ml/bin/py research/r2/crawl-clean/critic1/checks.py leak|tie|fan
leak: are the clean universe's off-world strata (labelled by CURRENT shared) selected on the person's future items?
tie:  H27a (world all - 200, carts and quarters) under pop|w=30, tied with the named pop|w=60 on fan validation.
fan:  H27a on the fan task (R0 val fans, T1-T3): case fans fixed, the other world fans 200 (20 hash subsets) vs all.
"""
import os, sys, hashlib
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
from clean import *
import multiprocessing as mp
from concurrent.futures import ProcessPoolExecutor

X = ctx(); W = X["W"]
WS = sorted(f for f in X["S"] if X["stratum"][f] == "world")
OFF = {h: sorted(f for f in X["S"] if X["stratum"][f] == "off" + h) for h in ("5+", "2-4", "1")}
le = X["le"]
s_now = le.fan.astype(int).value_counts()
rng = np.random.default_rng(0)


def leak():
    to = ek.unit_of(W, "album")
    pe = X["pe"].assign(e=X["pe"].key.map(to))
    rows = []
    for c in X["cart"]:
        if c.tag != "pre":
            continue
        T = c.origin
        s = s_T(T)
        fut_items = {k for k, t in W.owned.items() if t >= T}
        lf = le[le.key.isin(fut_items) & (le.t < T)]          # memberships, dated before T, on items the person got later
        fut_buyers = set(lf.fan.astype(int))
        tg = set(c.targets)
        d = pe[(pe.t < T) & pe.e.isin(tg)]
        y = d.groupby("fan").e.nunique()
        for h, fans in list(OFF.items()) + [("world", WS)]:
            adm = admissible_fans(T, fans, s)
            nb = [f for f in adm if f in fut_buyers]
            low = [f for f in adm if s.get(f, 0) < (5 if h == "5+" else 2 if h == "2-4" else 1)]
            rows.append((T, h, len(adm), len(nb), len(low), int(sum(y.get(f, 0) for f in adm)), int(sum(y.get(f, 0) for f in nb))))
    d = pd.DataFrame(rows, columns=["T", "stratum", "admitted", "pre_T_buyers_of_future_items", "s_T_below_label", "target_incidences", "of_which_from_those_buyers"])
    print(d.groupby("stratum")[d.columns[2:]].sum().to_string())
    d.to_csv(os.path.join(HERE, "leak.csv"), index=False)


def run(a):
    kind, ci, name, fans, rk = a
    c = X[kind][ci]
    adm = admissible_fans(c.origin, fans)
    G = graph_at(c.origin, adm)
    return [(kind, ci, name, n, float((rr["rank"].astype(float) < 100).mean()), int((rr["rank"].astype(float) < 100).sum())) for n, rr in score(G, [c], rk).items()]


def tie():
    rk = ["pop|w=30", "pop|w=60", "pop|w=120"]
    todo = []
    for kind in ("cart", "quarter"):
        for ci, c in enumerate(X[kind]):
            if c.tag != "pre":
                continue
            for sub in range(20):
                o = sorted(WS, key=lambda f: hashlib.md5(f"r2cc-ws{sub}:{f}".encode()).hexdigest())
                todo.append((kind, ci, f"h{sub}", o[:200], rk))
            todo.append((kind, ci, "world", list(WS), rk))
    rows = []
    with ProcessPoolExecutor(4, mp_context=mp.get_context("fork")) as ex:
        for r in ex.map(run, todo, chunksize=4):
            rows += r
    d = pd.DataFrame(rows, columns=["kind", "ci", "set", "ranker", "r", "hits"])
    d.to_csv(os.path.join(HERE, "tie.csv"), index=False)
    for (kind, n), z in d.groupby(["kind", "ranker"]):
        A = z[z.set != "world"].pivot_table(index="set", columns="ci", values="r").values
        fr = z[z.set == "world"].sort_values("ci").r.values
        K, m = A.shape
        g = np.array([(fr[o] - A[s][:, o].mean(0)).mean() for o, s in zip(rng.integers(0, m, (4000, m)), rng.integers(0, K, (4000, K)))])
        print(f"{kind} {n}: world all - 200 = {(fr - A.mean(0)).mean() * 100:+.2f} [{np.quantile(g, .025) * 100:+.2f}, {np.quantile(g, .975) * 100:+.2f}]  (n={m})")


def fanjob(a):
    tag, T, sub = a
    R0 = set(X["C"]["world_s"])
    base = admissible_fans(T, WS)
    val = [f for f in base if ek.bucket(f) == "val"]
    others = [f for f in base if ek.bucket(f) != "val"]
    if sub == "all":
        keep = others
    else:
        keep = sorted(others, key=lambda f: hashlib.md5(f"c1-{sub}:{f}".encode()).hexdigest())[:200]
    G = graph_at(T, val + keep)
    cases = [c for c in ek.fan_cases(W, G, buckets=("val",)) if c.fan in R0]
    out = []
    for n, rr in score(G, cases, ["pop|w=60", "pop|w=30", "popall", "rp3|a=0.5,b=0.0"], drop_rows=[c.self_row for c in cases]).items():
        r, h = r100(rr)
        for (f, o), v in r.items():
            out.append((tag, sub, n, f, v))
    return out


def fan():
    TS = {"T1": "2026-07-01", "T2": "2026-04-01", "T3": "2026-01-01"}
    todo = [(tag, ek.ms(t), sub) for tag, t in TS.items() for sub in ["all"] + list(range(20))]
    rows = []
    with ProcessPoolExecutor(4, mp_context=mp.get_context("fork")) as ex:
        for r in ex.map(fanjob, todo):
            rows += r
    d = pd.DataFrame(rows, columns=["T", "sub", "ranker", "fan", "r"])
    d.to_csv(os.path.join(HERE, "fan.csv"), index=False)
    for n, z in d.groupby("ranker"):
        a = z[z["sub"] == "all"].set_index(["T", "fan"]).r
        b = z[z["sub"] != "all"].groupby(["T", "fan"]).r.mean()
        k = a.index.intersection(b.index)
        dif = (a[k] - b[k]).values
        bs = dif[rng.integers(0, len(dif), (4000, len(dif)))].mean(1)
        print(f"fan task {n}: all - 200 others = {dif.mean() * 100:+.2f} [{np.quantile(bs, .025) * 100:+.2f}, {np.quantile(bs, .975) * 100:+.2f}] over {len(k)} fan-cases; level all {a[k].mean() * 100:.2f}")


if __name__ == "__main__":
    {"leak": leak, "tie": tie, "fan": fan}.get(sys.argv[1], lambda: None)()


def head():
    """What E1's 500-2,000 call budgets cover: per quarterly origin, census0's first 2,000 picks by band and by cell."""
    from collections import Counter
    for c in X["quarter"]:
        if c.tag != "pre":
            continue
        s = s_T(c.origin).to_dict()
        band = lambda v: 0 if v >= 20 else 1 if v >= 10 else 2 if v >= 5 else None
        md5u = lambda z: int(hashlib.md5(z.encode()).hexdigest(), 16) / 2 ** 128
        cen = sorted((f for f, v in s.items() if band(v) is not None), key=lambda f: (band(s[f]), md5u(f"census-random:{f}")))
        P = cen[:2000]
        bc = Counter(band(s[f]) for f in P); cc = Counter("world" if X["C"]["cell"].get(f) == "world" else "off" for f in P)
        print(pd.Timestamp(c.origin, unit="ms").date(), "census size", len(cen), "s>=10:", sum(band(v) in (0, 1) for v in s.values()),
              "first 2000 by band", dict(bc), "by cell", dict(cc))


if __name__ == "__main__" and sys.argv[1] == "head":
    head()
