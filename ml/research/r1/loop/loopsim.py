"""D2 (prereg.md): the play channel in the crawl replay. At INJECT calls the ranker scores the as-of graph; its top 20
unowned albums become engaged items whose buyer lists go to the head of the list queue (pass.ts `engaged`). Open loop and
closed loop run to BUDGET calls from the same RNG seed; drift is measured on the pages fetched after INJECT.

    ml/bin/py research/r1/loop/loopsim.py [n_seeds]
"""
from __future__ import annotations
import os, sys, random, time, datetime as dt, math
from collections import defaultdict
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r0/replay")
os.environ.setdefault("SNAP", "/work/data/snapshots/crawl-20261017T184704.db")
import numpy as np, pandas as pd
import lib.evalkit as ek, lib.baselines as bl
import sim, replay_ek

INJECT, BUDGET, TOPK = int(os.environ.get("INJECT", 500)), 1000, 20
POLS = ("shipped", "pages-first", "lists150", "uniform", "recency", "bg-overlap", "bg-lex")
RANKERS = ("open", "pop60", "rp3", "random")
ORIGINS = (ek.SHIP, ek.ms("2026-07-01"))
FMT = "%d %b %Y %H:%M:%S GMT"
lex = lambda t: dt.datetime.fromtimestamp(t / 1000, dt.timezone.utc).strftime(FMT) if t else ""
C = {}


def replay(RW, policy, seeds, rng_seed, T, engage):
    """sim.replay with an injection hook and the bg orders; returns the log [(calls, kind, target, why)]."""
    h = sim.h
    rnd = random.Random(f"{policy}:{rng_seed}")
    todo = [s for s in seeds if s in RW.lists]
    if policy == "lists150":
        todo = random.Random(f"l150:{rng_seed}").sample(todo, min(150, len(todo)))
    free = policy.startswith("bg-")          # bg-round0 read pages with every list already known
    shared, best, via, seen_lists, members, newest = defaultdict(int), {}, {}, [], {}, defaultdict(str)
    done, frontier, since, engaged_keys = set(), [], 0, set()
    log, calls, built, injected = [], 0, [False], False
    lists = dict(RW.lists)
    tie = lambda f: h(f"{rng_seed}:{f}")
    scatter = lambda f: h(f"scatter:{f}")

    def take_list(key, eng=False):
        nonlocal since
        members[key] = []
        for pos, (f, mod) in enumerate(lists[key]):
            if mod is not None and mod >= T:
                continue
            if f in RW.pages:
                members[key].append(f)
                if not (eng and policy in ("shipped", "pages-first")):
                    shared[f] += 1
                else:
                    shared[f] += 0
                best[f] = min(best.get(f, pos), pos)
                via.setdefault(f, key)
                newest[f] = max(newest[f], lex(mod))
        seen_lists.append(key)
        since += 1

    if free:
        for k in todo:
            take_list(k)
        todo = []

    def shipped_frontier(explore):
        chosen = {}
        for key in seen_lists:
            room = sim.PER_ITEM
            for f in sorted((f for f in members[key] if f not in done), key=lambda f: (-shared[f], tie(f))):
                if room <= 0:
                    break
                if f not in chosen:
                    chosen[f] = key; room -= 1
        units = [(f, chosen[f]) for f in sorted(chosen, key=lambda f: (-shared[f], tie(f)))]
        if not explore:
            return units
        pool = sorted((f for f in shared if f not in done and f not in chosen), key=scatter)
        mixed = []
        for i, u in enumerate(units):
            mixed.append(u)
            if i % 4 == 3 and pool:
                f = pool.pop(0); mixed.append((f, via.get(f)))
        return mixed

    def pick_page():
        nonlocal frontier, since
        c = [f for f in shared if f not in done]
        if policy in ("shipped", "pages-first"):
            while True:
                if not frontier or since >= sim.REBUILD_EVERY:
                    if not frontier and since == 0 and built[0]:
                        return None
                    frontier, since = shipped_frontier(policy == "shipped"), 0
                    built[0] = not frontier
                    if not frontier:
                        return None
                f, v = frontier.pop(0)
                if f not in done:
                    return f, v
        if not c:
            return None
        if policy == "lists150":
            if not frontier:
                frontier = sorted((f for f in c if shared[f] >= 2), key=lambda f: (-shared[f], tie(f)))
            while frontier and frontier[0] in done:
                frontier.pop(0)
            if not frontier:
                return None
            f = frontier.pop(0)
        elif policy == "uniform":
            f = rnd.choice(sorted(c))
        elif policy == "recency":
            f = min(c, key=lambda f: (best[f], -shared[f], tie(f)))
        elif policy == "bg-overlap":
            f = min(c, key=lambda f: (-shared[f], f))
        elif policy == "bg-lex":   # harness/bg_round0.py: 5+ shared by max(mod_date) as a string, descending
            f = min(c, key=lambda f: (shared[f] < 5, tuple(-ord(ch) for ch in newest[f]), f))
        return f, via.get(f)

    i = 0
    while calls < BUDGET:
        if not injected and calls >= INJECT:
            injected = True
            new = engage(log)
            for k, members_k in new:
                lists[k] = members_k; engaged_keys.add(k)
            todo = [k for k, _ in new] + todo
            if policy == "lists150":
                frontier = []
        if free:
            page_turn = not todo
        elif policy == "pages-first":
            page_turn = i % 4 != 0
        elif policy == "lists150":
            page_turn = not todo
        else:
            page_turn = i % 4 == 3
        i += 1
        if page_turn or not todo:
            p = pick_page()
            if p is None and not todo:
                break
            if p is None:
                continue
            f, v = p
            done.add(f); calls += 1
            log.append((calls, "page", f, "engaged" if v in engaged_keys else "seed"))
        else:
            key = todo.pop(0)
            calls += 1 if key in engaged_keys else RW.list_cost(key)
            take_list(key, key in engaged_keys)
            log.append((calls, "list", key, "engaged" if key in engaged_keys else "seed"))
            if policy == "lists150" and key in engaged_keys:
                frontier = []
    return log


def setup():
    B = replay_ek.build(100, "full")
    W, RW, pe = B["W"], B["RW"], B["pages_e"]
    alb = ek.unit_of(W, "album")
    pe = pe.assign(ent=pe.key.map(alb))
    out = {"W": W, "RW": RW, "pe": pe, "alb": alb}
    for T in ORIGINS:
        before = pe[pe.t < T]
        deg = before.drop_duplicates(["fan", "ent"]).groupby("ent").size()
        lst = {e: list(g.sort_values("t", ascending=False).drop_duplicates("fan").pipe(lambda d: zip(d.fan.astype(int), d.t))) for e, g in before.groupby("ent")}
        owned_ent = {alb(k) for k, t in W.owned.items() if t < T}
        end = min([o for o in ORIGINS + (10**14,) if o > T]) if T < ek.SHIP else 10**14
        tg = {alb(k) for k, t in W.owned.items() if T <= t < (ek.SHIP if T < ek.SHIP else 10**14)} - owned_ent
        pages_ents = {f: set(g.ent) for f, g in before.groupby("fan")}
        out[T] = dict(deg=deg, lists=lst, owned=owned_ent, targets=tg, pages=pages_ents)
    return out


def engage_fn(T, ranker, rng_seed):
    def engage(log):
        if ranker == "open":
            return []
        W, pe = C["W"], C["pe"]
        lists_ = [r[2] for r in log if r[1] == "list"]
        fans = [r[2] for r in log if r[1] == "page"]
        le = replay_ek.CTX["lists_e"] if "lists_e" in replay_ek.CTX else C["lists_e"]
        sub = pd.concat([pe[pe.fan.isin(fans)][["fan", "key", "t", "src"]], le[le.key.isin(lists_) & le.fan.isin(fans)]])
        G = ek.as_of(W, T, "album", sub)
        hist = sorted(C[T]["owned"])
        H = G.hist([hist])
        if ranker == "pop60":
            s = np.asarray(bl.popularity(G, H, [-1], 60))[0].copy()
        elif ranker == "rp3":
            s = bl.rp3beta(G, H, [-1], 0.5, 0.0)[0].copy()
        else:
            s = np.random.default_rng(rng_seed).random(len(G.ents)) + 1e-9
        own = {G.ent_index[e] for e in C[T]["owned"] if e in G.ent_index}
        s[list(own)] = -np.inf
        top = [G.ents[j] for j in np.argsort(-s, kind="stable")[:TOPK] if s[j] > 0]
        return [(f"E{e}", C[T]["lists"].get(e, [])) for e in top]
    return engage


def metrics(log, T):
    d = C[T]
    after = [r[2] for r in log if r[1] == "page" and r[0] > INJECT]
    via_e = [r[3] == "engaged" for r in log if r[1] == "page" and r[0] > INJECT]
    allp = [r[2] for r in log if r[1] == "page"]
    lp = [np.mean([math.log1p(d["deg"].get(e, 0)) for e in d["pages"].get(f, ())]) for f in after if d["pages"].get(f)]
    U = set().union(*[d["pages"].get(f, set()) for f in allp]) if allp else set()
    return dict(pages_after=len(after), share_engaged=float(np.mean(via_e)) if via_e else 0.0, logpop=float(np.mean(lp)) if lp else np.nan,
                ceiling=len(d["targets"] & U) / max(1, len(d["targets"])), reached=sorted(d["targets"] & U), fans=allp)


def job(a):
    pol, ranker, T, seed = a
    seeds = [k for k, t in C["RW"].owned if t < T]
    log = replay(C["RW"], pol, seeds, seed, T, engage_fn(T, ranker, seed))
    m = metrics(log, T)
    return dict(policy=pol, ranker=ranker, origin=T, seed=seed, **m)


def main(n_seeds):
    t0 = time.time()
    C.update(setup())
    replay_ek._init(100, "full")      # memoised admissibility, as replay_ek does
    C["lists_e"] = replay_ek.CTX["lists_e"]
    print("setup", round(time.time() - t0), "s; world fans", len(C["RW"].pages), {pd.Timestamp(T, unit='ms').date().isoformat(): len(C[T]["targets"]) for T in ORIGINS}, flush=True)
    from concurrent.futures import ProcessPoolExecutor
    import multiprocessing as mp
    args = [(p, r, T, s) for T in ORIGINS for p in POLS for r in RANKERS for s in range(n_seeds)]
    with ProcessPoolExecutor(10, mp_context=mp.get_context("fork")) as ex:
        res = list(ex.map(job, args))
    df = pd.DataFrame(res)
    df.to_pickle(f"/work/research/r1/loop/d2_runs_{INJECT}.pkl")
    print("done", round(time.time() - t0), "s", len(df), flush=True)


if __name__ == "__main__":
    main(int(sys.argv[1]) if len(sys.argv) > 1 else 8)
