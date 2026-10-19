"""Amendment 5: protocol R re-reads (self-only candidates out, seeded random ties), corrected ceilings, H5b (real
distractors on the 200 probed bands), and the H6 power gate. Also reproduces the original protocol's own-band figure.

usage: fix.py <probe snapshot (crawl-20261017T194316.db)>   -> stdout (out/fix.md)
"""
import sys, json, sqlite3
probe_db = sys.argv[1]
sys.argv = sys.argv[:1]
sys.path.insert(0, "/work/research/r1/content"); sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import run as R
from lib import evalkit as ek
from lib.baselines import rp3beta, popularity

W, to, BAND = R.W, R.to, R.BAND
D90 = 90 * ek.DAY
pct = lambda t: f"{t[0]:.2f} [{t[1]:.2f}, {t[2]:.2f}]"
src = pd.read_parquet(f"{R.OUT}/page_sources.parquet")
R0 = set(src[src.requester == "round0-pages100"].fan.astype(int))
OOE = set(src[src.requester == "r0-replay"].fan.astype(int)) - set(src[src.requester != "r0-replay"].fan.astype(int)) \
    - set(W.edges.fan[(W.edges.src == "list") & W.edges.key.isin(set(W.owned) | set(W.wished))])
E = W.edges.copy(); E["ent"] = E.key.map(to)
kn = E.groupby("ent").fan.agg(lambda s: frozenset(s))                     # every fan with the album anywhere in the snapshot
ON_PAGE = set(E.ent[E.src != "list"])
EO = E[(E.src == "p100") & E.fan.isin(OOE)]

# probe discographies (H5b)
pb = json.load(open(f"{R.OUT}/probe_bands.json")); P = set(pb["uniform"])
DISC, DBAND = {}, {}
con = sqlite3.connect(f"file:{probe_db}?mode=ro", uri=True)
for p, b in con.execute("select r.params, r.body from responses r join jobs j on j.response_id = r.id where j.requester='r1-content' and r.endpoint='band_details' and r.outcome='ok'"):
    bid = f"b{json.loads(p)['band_id']}"
    for d in json.loads(b).get("discography", []):
        if d.get("release_date") and d.get("item_id"):
            e = to(("a" if d.get("item_type") == "album" else "t") + str(d["item_id"]))
            DISC.setdefault(bid, []).append((e, ek.ms(d["release_date"]))); DBAND.setdefault(e, bid)
print(f"probe: {len(DISC)} discographies, {sum(b in DISC for b in P)} of {len(P)} uniform bands")
band_of = lambda e: BAND.get(e) or DBAND.get(e, "")

def knowers(ents):
    """Per entity: number of snapshot fans that have it, the sole one when there is one (else -1), whether it is on a page."""
    k = [kn.get(e, frozenset()) for e in ents]
    return np.array([len(x) for x in k]), np.array([next(iter(x)) if len(x) == 1 else -1 for x in k]), np.array([e in ON_PAGE for e in ents])

def selfonly(ents, me, person, K=None):
    """Self-only mask over ents (protocol R): person -> no page edge; fan -> every edge (if any) is the fan's own."""
    cnt, sole, page = K if K is not None else knowers(ents)
    return ~page if person else (cnt == 0) | ((cnt == 1) & (sole == me))

def rank_hits(s, js, rnd, k=100):
    """Hits@k for target indices js under score s (excluded = -inf, <= 0 unranked), ties by rnd (larger first)."""
    order = np.lexsort((-rnd, -s)); pos = np.empty(len(s), int); pos[order] = np.arange(len(s))
    return np.array([np.isfinite(s[j]) and s[j] > 0 and pos[j] < k for j in js], bool)

def case_scores(G2, cases, Gb, selves_b):
    """Dense score matrices over G2.ents for the cold and merged rankers."""
    bands = G2.attrs.band.values
    codes, uniq = pd.factorize(bands); uniq = pd.Index(uniq)
    own = np.zeros((len(cases), len(uniq)))
    for i, c in enumerate(cases):
        for h in c.history:
            j = G2.ent_index.get(h); b = bands[j] if j is not None else BAND.get(h)
            if b in uniq: own[i, uniq.get_loc(b)] += 1
    own = own[:, codes]
    Hb = Gb.hist([[band_of(h) for h in c.history] for c in cases])
    sb = rp3beta(Gb, Hb, selves_b, 0.5, 0.25)
    bi = np.array([Gb.ent_index.get(b, -1) for b in bands])
    br = np.where(bi[None, :] >= 0, sb[:, np.maximum(bi, 0)], 0).astype(np.float64)
    warm = np.ones(len(G2.ents), bool); warm[R.N0:] = False
    def bmean(w):
        p = np.asarray(popularity(G2, np.zeros((1, 1)), [0], w)[0], np.float64)
        s = np.bincount(codes, weights=p * warm, minlength=len(uniq)); n = np.bincount(codes, weights=warm.astype(float), minlength=len(uniq))
        return p, np.where(n > 0, s / np.maximum(n, 1), 0)[codes]
    p365, bp365 = bmean(365); p60, bp60 = bmean(60)
    cf = R.profiles(cases, R.EF) @ R.ent_emb(G2, R.EF).T + 1
    ct = R.profiles(cases, R.ET) @ R.ent_emb(G2, R.ET).T + 1
    ptie = np.log1p(p60) / (10 * np.log1p(p60.max() + 1))
    big = br.max(1, keepdims=True) * 2 + 1
    one = np.ones((1, 1))
    cold = {"random": one * 1e-6, "text": cf, "text_noband": ct, "own": own + 1e-6, "bandpop|w=365": one * bp365, "bandrp3": br,
            "own>rp3": own * big + br + 1e-6, "own>text": own * 10 + cf}
    merged = {"pop|w=60": one * p60, "bt|w=60,lam=1": one * np.where(warm, p60, bp60), "ctl|own": own + ptie + 1e-6}
    return cold, merged, own, bands, br, bp365

def evaluate_R(G2, cases, Gb, selves_b, person=False, extra=None):
    """Per (case, target) hits for protocol R and the original protocol (own only); cold-only and merged; ceilings."""
    n, n0 = len(G2.ents), R.N0
    rows, ceil = [], []
    for i0 in range(0, len(cases), 60):
        cs = cases[i0:i0 + 60]
        cold, merged, own, bands, br, bp = case_scores(G2, cs, Gb, selves_b[i0:i0 + 60])
        H = G2.hist([c.history for c in cs])
        for i, c in enumerate(cs):
            rnd = np.random.default_rng([0, c.fan % 2**31, int(c.origin // ek.DAY)]).random(n)
            so = np.zeros(n, bool); so[n0:] = selfonly(None, c.fan, person, G2.K)
            base = np.zeros(n, bool); base[H[i].indices] = True; base[list(G2.excluded)] = True
            hb = {band_of(h) for h in c.history}
            ts = [t for t in c.targets]
            js = [G2.ent_index.get(t, -1) for t in ts]
            iscold = np.array([j >= n0 for j in js]); inG = np.array([0 <= j < n0 for j in js])
            leak = np.array([j >= n0 and so[j] for j in js])
            ownb = np.array([band_of(t) in hb for t in ts])
            ceil.append((c.fan, c.origin, inG.mean(), (inG | iscold).mean(), (inG | (iscold & ~leak)).mean(), iscold.sum(), (iscold & leak).sum()))
            jj = [max(j, 0) for j in js]
            def emit(name, scope, s, excl, keep):
                s = np.where(excl, -np.inf, s)
                h = rank_hits(s, jj, rnd if "index" not in scope else -np.arange(n, dtype=float))
                for t, hit, k, o in zip(ts, h, keep, ownb):
                    if k: rows.append((name, scope, c.fan, c.origin, t, bool(hit), bool(o)))
            ex_cold = base.copy(); ex_cold[:n0] = True
            keep_cold = iscold                                                     # self-only targets stay, as misses
            for name, S in cold.items():
                emit(name, "coldR", np.broadcast_to(S[i if S.shape[0] > 1 else 0], (n,)).astype(float), ex_cold | so, keep_cold)
            emit("own", "cold-orig-index", own[i] + 1e-6, ex_cold, iscold)        # original protocol, reproduction
            emit("own", "cold-orig-random", own[i] + 1e-6, ex_cold, iscold)
            keep_all = np.ones(len(ts), bool)                                      # targets outside U_R(T) are misses
            for name, S in merged.items():
                emit(name, "allR", np.broadcast_to(S[i if S.shape[0] > 1 else 0], (n,)).astype(float), base | so, keep_all)
            if extra is not None:
                extra(c, G2, own[i], bands, br[i], bp, rnd, rows, hb)
    return pd.DataFrame(rows, columns=["ranker", "scope", "fan", "origin", "target", "hit", "own"]), \
        pd.DataFrame(ceil, columns=["fan", "origin", "warm", "ext_orig", "ext_R", "n_cold", "n_selfonly"])

def h5b(T):
    """Extra rows: probed-band cold targets among real discography distractors (full and new)."""
    full = {e: r for b in P for e, r in DISC.get(b, []) if r < T + D90}
    cache = {}
    def f(c, G2, own_i, bands, br_i, bp, rnd, rows, hb):
        n0 = R.N0; hist = set(c.history)
        if "snapP" not in cache:
            sp_ = [e for e in G2.ents[n0:] if BAND.get(e) in P]; cache["snapP"] = (sp_, knowers(sp_))
        sp_, K = cache["snapP"]
        snapP = [e for e, s in zip(sp_, selfonly(sp_, c.fan, c.fan == W.person, K)) if not s]
        hc = pd.Series([band_of(h) for h in c.history]).value_counts().to_dict()
        for kind, C in (("full", set(full) | set(snapP)), ("new", {e for e, r in full.items() if r >= T - D90})):
            C = sorted(e for e in C if e not in G2.ent_index or G2.ent_index[e] >= n0)
            C = [e for e in C if e not in hist]
            if not C: continue
            ci = {e: i for i, e in enumerate(C)}
            cb = [band_of(e) for e in C]
            o = np.array([hc.get(b, 0) for b in cb], float)
            bpv = np.array([G2.bandpop.get(b, 0.0) for b in cb]); brv = np.array([G2.bandrp3_row.get(b, 0.0) for b in cb])
            rr = np.random.default_rng([1, c.fan % 2**31, int(T // ek.DAY)]).random(len(C))
            tg = [t for t in c.targets if band_of(t) in P and t not in hist and not (t in G2.ent_index and G2.ent_index[t] < n0)]
            for name, s in (("own", o + 1e-6), ("bandpop|w=365", bpv), ("bandrp3", brv), ("random", np.full(len(C), 1e-6))):
                for t in tg:
                    j = ci.get(t)
                    hit = j is not None and rank_hits(s, [j], rr)[0]
                    rows.append((name, f"h5b-{kind}", c.fan, c.origin, t, bool(hit), band_of(t) in hb))
    return f

def boot_diff(D, a, b, scope, person=False, B=2000, own=None):
    """Mean over cases of per-case recall, a - b, paired bootstrap over cases (fans) or origins (the person)."""
    X = D[(D.scope == scope) & D.ranker.isin([a, b])]
    if own is not None: X = X[X.own == own]
    M = X.pivot_table(index=["fan", "origin", "target"], columns="ranker", values="hit", aggfunc="first").dropna()
    if M.empty or a not in M or b not in M: return None
    pc = M.groupby(level=["fan", "origin"]).mean() * 100
    d = (pc[a] - pc[b]).values
    rng = np.random.default_rng(0)
    bs = rng.choice(d, (10000 if person else B, len(d))).mean(1)
    return d.mean(), np.quantile(bs, 0.025), np.quantile(bs, 0.975), pc[a].mean(), pc[b].mean(), len(d), len(M)

def level(D, a, scope, own=None):
    X = D[(D.scope == scope) & (D.ranker == a)]
    if own is not None: X = X[X.own == own]
    return 100 * X.groupby(["fan", "origin"]).hit.mean().mean(), len(X)

def show(label, D, C, person=False):
    print(f"\n### {label}")
    print(f"cases {C.shape[0]}; cold targets {int(C.n_cold.sum())}, self-only {int(C.n_selfonly.sum())} ({C.n_selfonly.sum() / max(C.n_cold.sum(), 1):.1%});"
          f" ceilings: warm {100 * C.warm.mean():.2f}, extended original {100 * C.ext_orig.mean():.2f}, extended R {100 * C.ext_R.mean():.2f}")
    for sc in ("cold-orig-index", "cold-orig-random"):
        print(f"original protocol own ({sc}): {level(D, 'own', sc)[0]:.2f}")
    for a in ("random", "text", "text_noband", "own", "bandpop|w=365", "bandrp3", "own>rp3", "own>text"):
        l, n = level(D, a, "coldR"); print(f"  coldR {a}: R@100 {l:.2f} (targets {n})")
    pairs = [("text", "bandpop|w=365", None), ("text_noband", "random", None), ("text", "own", None), ("own", "bandpop|w=365", None),
             ("own", "random", None), ("bandrp3", "bandpop|w=365", None), ("own>rp3", "bandrp3", None), ("own>rp3", "own", None),
             ("own>text", "own", None), ("text", "random", False), ("text_noband", "random", False), ("bandrp3", "random", False),
             ("bandpop|w=365", "random", False)]
    for a, b, o in pairs:
        r = boot_diff(D, a, b, "coldR", person, own=o)
        if r: print(f"  coldR {a} - {b}{' [non-own targets]' if o is False else ''}: {pct(r[:3])} (cases {r[5]}, targets {r[6]})")
    for a in ("pop|w=60", "bt|w=60,lam=1", "ctl|own"):
        print(f"  allR {a}: R@100 {level(D, a, 'allR')[0]:.2f}")
    for a in ("bt|w=60,lam=1", "ctl|own"):
        r = boot_diff(D, a, "pop|w=60", "allR", person)
        if r: print(f"  allR {a} - pop|w=60: {pct(r[:3])}")
    for kind in ("full", "new"):
        sc = f"h5b-{kind}"
        if (D.scope == sc).any():
            print(f"  {sc}: " + ", ".join(f"{a} {level(D, a, sc)[0]:.2f}" for a in ("own", "bandpop|w=365", "bandrp3", "random")) + f" (targets {level(D, 'own', sc)[1]})")
            for a, b in (("own", "bandpop|w=365"), ("own", "random"), ("bandrp3", "bandpop|w=365"), ("bandpop|w=365", "random")):
                r = boot_diff(D, a, b, sc, person)
                if r: print(f"    {sc} {a} - {b}: {pct(r[:3])} (cases {r[5]})")

def prep(G):
    G2, cold = R.extend(G)
    R.N0 = int((~cold).sum())
    G2.K = knowers(G2.ents[R.N0:])
    return G2

def attach_band(G2, Gb, cases, selves_b):
    """Per-band lookups H5b needs, from the case-independent band popularity (rp3 is per case: set in extra)."""
    bands = G2.attrs.band.values; warm = np.arange(len(G2.ents)) < R.N0
    p = np.asarray(popularity(G2, np.zeros((1, 1)), [0], 365)[0], np.float64)
    s = pd.Series(p[warm]).groupby(bands[warm]).mean()
    G2.bandpop = s.to_dict()

def run_fan(Tn, T, which):
    G = ek.as_of(W, T, "album"); G2 = prep(G)
    Gb = ek.as_of(W, T, "band")
    if which == "ego":
        cases = [c for c in ek.fan_cases(W, G2) if c.fan in R0]
        selves = [Gb.fan_index.get(c.fan, -1) for c in cases]
    else:
        G2.excluded = {G2.ent_index[to(k)] for k in W.owned if to(k) in G2.ent_index}
        cases = []
        for f, g in EO.groupby("fan"):
            h = sorted(set(g.ent[g.t < T])); tg = sorted(set(g.ent[(g.t >= T) & (g.t < T + ek.HORIZON)]) - set(h))
            if len(h) >= 3 and tg: cases.append(ek.Case(int(f), h, tg, -1, T, "ooe"))
        selves = [-1] * len(cases)
    attach_band(G2, Gb, cases, selves)
    ex5 = h5b(T)
    def extra(c, G2_, own_i, bands, br_i, bp, rnd, rows, hb):
        G2_.bandrp3_row = pd.Series(br_i).groupby(bands).max().to_dict()
        ex5(c, G2_, own_i, bands, br_i, bp, rnd, rows, hb)
    D, C = evaluate_R(G2, cases, Gb, selves, extra=extra)
    D.to_parquet(f"{R.OUT}/fix_{which}_{Tn}.parquet")
    show(f"{'in ego, r0 val' if which == 'ego' else 'out of ego, r0-replay'} {Tn}", D, C)
    return D, C

def h6_gate():
    d = pd.read_csv("/work/research/r0/synthesis/design-r0.csv")
    S = {to(f"a{i}") for i in d[d.stratum == "album-2core-sample"].id}
    print(f"\n### H6 power gate: {len(S)} sampled albums")
    for Tn, T in (("T1", "2026-07-01"), ("T2", "2026-04-01"), ("T3", "2026-01-01")):
        T = ek.ms(T); G = ek.as_of(W, T, "album")
        cs = [c for c in ek.fan_cases(W, G) if c.fan in R0]
        coldS = [e for e in S if e not in G.ent_index]
        n = sum(1 for c in cs for t in c.targets if t in S and t not in G.ent_index and band_of(t) not in {band_of(h) for h in c.history})
        p0 = min(1.0, 100 / max(len(coldS), 1))
        # paired binary hits, conservative sd of the difference at p1 = p0 (null): sqrt(2 p0 (1 - p0))
        mde = 100 * 2.80 * np.sqrt(2 * p0 * (1 - p0)) / np.sqrt(max(n, 1))
        print(f"{Tn}: non-own cold targets in the sample {n} over {len(cs)} cases; cold sampled candidates {len(coldS)}; random R@100 {100 * p0:.1f}; MDE {mde:.1f} points")

if __name__ == "__main__":
    h6_gate()
    for Tn, T in (("T1", "2026-07-01"), ("T2", "2026-04-01"), ("T3", "2026-01-01")):
        run_fan(Tn, ek.ms(T), "ego")
        if Tn != "T3": run_fan(Tn, ek.ms(T), "ooe")
    Ds, Cs = [], []
    for G, c in ek.person_cases(W, "album"):
        if c.tag != "pre": continue
        G2 = prep(G); Gb = ek.as_of(W, c.origin, "band")
        D, C = evaluate_R(G2, [c], Gb, [-1], person=True)
        Ds.append(D); Cs.append(C)
    D, C = pd.concat(Ds), pd.concat(Cs)
    D.to_parquet(f"{R.OUT}/fix_person.parquet")
    show("the person, pre-ship (origin-level, 10,000 draws)", D, C, person=True)
