"""The crawl replay: a frozen world of cached answers, crawl policies replayed on it, baselines scored per budget.

    W = world_from_export()                        # or world_from_snapshot(path) once round 0 drains
    log, cps = replay(W, "shipped", seeds, rng_seed=0)  # every call with why and from where; checkpoints as prefix lengths
    rows = score(W, log, cps, cases, T)            # recall@20/100 and reach per budget, on a frozen universe

A fan whose page is not cached does not exist for a policy (see notes.md). Lists are newest first, so a buyer's
position in a list is a recency rank even when the list is undated.
"""
from __future__ import annotations
import hashlib, math, random, sys
from collections import defaultdict
from dataclasses import dataclass, field

sys.path.insert(0, "/work") if "/work" not in sys.path else None
from lib.evalkit import Case, Index, walk_baseline  # shared baseline, not forked

BUDGETS = (250, 500, 1000, 2000)
POLICIES = ("shipped", "overlap", "uniform", "recency", "proportional", "pages-first", "lists100", "null-pages", "lists150")
PER_ITEM, REBUILD_EVERY = 15, 12  # src/scheduler/config.ts "normal" level, src/recommend/pass.ts


def h(s: str) -> int:
    return int(hashlib.md5(s.encode()).hexdigest(), 16)


@dataclass
class World:
    pages: dict           # fan -> [(key, month)] newest first
    lists: dict           # key -> [(fan, mod_ms | None)] newest first (the person excluded)
    fold: object          # key -> entity
    person: int
    owned: list           # [(key, purchased_ms)]
    shared: dict = field(default_factory=dict)  # fan -> shared count as the crawl recorded it
    name: str = "export"

    def list_cost(self, key):
        return max(1, min(2, math.ceil(len(self.lists[key]) / 500)))

    def without(self, fans):
        drop = set(fans)
        return World({f: p for f, p in self.pages.items() if f not in drop}, self.lists, self.fold, self.person, self.owned, self.shared, self.name)

    def subsample(self, share, salt):
        return World({f: p for f, p in self.pages.items() if h(f"{salt}:{f}") % 1000 < share * 1000}, self.lists, self.fold, self.person, self.owned, self.shared, f"{self.name}-sub{salt}")

    def shuffled(self, seed):
        """Chance control: page keys permuted across all page slots (fan and item degree kept, structure gone)."""
        rnd = random.Random(seed)
        slots = [(f, i) for f, p in self.pages.items() for i in range(len(p))]
        keys = [self.pages[f][i] for f, i in slots]
        rnd.shuffle(keys)
        pages = defaultdict(list)
        for (f, _), k in zip(slots, keys):
            pages[f].append(k)
        return World(dict(pages), self.lists, self.fold, self.person, self.owned, self.shared, f"{self.name}-shuffled{seed}")


def world_from_export(path=None) -> World:
    from lib.bpdata import load_export, album_of
    x = load_export(path)
    pages = defaultdict(list)
    for r in x.edges.sort_values(["fan_id", "pos"]).itertuples():
        pages[int(r.fan_id)].append((r.key, int(r.month) if r.month == r.month and r.month else 0))
    st = x.raw["storage"]
    lists = {k[len("collectors:"):]: [(int(f), None) for f in v.get("fanIds", []) if int(f) != x.fan_id] for k, v in st.items() if k.startswith("collectors:")}
    owned = [(r.key, int(r.purchased_at)) for r in x.owned.itertuples() if r.purchased_at == r.purchased_at and r.purchased_at]
    shared = {int(r.fan_id): int(r.shared or 0) for r in x.fans.itertuples()}
    pages.pop(x.fan_id, None)
    return World(dict(pages), lists, album_of(x.items), x.fan_id, owned, shared)


def month_of(ms: int) -> int:
    import datetime as dt
    d = dt.datetime.fromtimestamp(ms / 1000, dt.timezone.utc)
    return d.year * 100 + d.month


# ---------------------------------------------------------------- policies

def replay(W: World, policy: str, seeds: list, rng_seed: int = 0, budget: int = max(BUDGETS), as_of_ms: int | None = None):
    """Runs one policy to `budget` calls. Returns the call log and, per budget, the prefix (lists, pages) fetched by then.
    Log rows: (calls_after, kind, target, reason, via, shared_at_pick)."""
    rnd = random.Random(f"{policy}:{rng_seed}")
    todo = [s for s in seeds if s in W.lists]
    if policy == "lists100":
        todo = todo[:100]
    if policy == "lists150":  # amendment 3: 150 seed lists in random order, then pages at partial overlap >= 2
        todo = random.Random(f"l150:{rng_seed}").sample(todo, min(150, len(todo)))
    shared, best, via, seen_lists = defaultdict(int), {}, {}, []
    members = {}   # list key -> its world fans (as of), the only ones a page call can fetch
    done, frontier, since = set(), [], 0
    log, calls, cps = [], 0, {}
    n_lists = n_pages = 0
    if policy == "null-pages":  # the volume null: random world pages, no lists, as if the fan ids were free
        todo = []
        for f in W.pages:
            shared[f] = 0
    tie = lambda f: h(f"{rng_seed}:{f}")  # seed-dependent tie-break
    scatter = lambda f: h(f"scatter:{f}")   # the shipped exploration order is fixed per fan

    def take_list(key):
        nonlocal since
        members[key] = []
        for pos, (f, mod) in enumerate(W.lists[key]):
            if as_of_ms is not None and mod is not None and mod >= as_of_ms:
                continue
            if f in W.pages:
                members[key].append(f)
                shared[f] += 1
                if f not in best or pos < best[f]:
                    best[f] = pos
                via.setdefault(f, key)
        seen_lists.append(key)
        since += 1

    def candidates():
        return [f for f in shared if f not in done]

    def shipped_frontier(explore: bool):
        chosen = {}
        for key in seen_lists:
            room = PER_ITEM
            ranked = sorted((f for f in members[key] if f not in done), key=lambda f: (-shared[f], tie(f)))
            for f in ranked:
                if room <= 0:
                    break
                if f not in chosen:
                    chosen[f] = key
                    room -= 1
        units = [(f, "overlap", chosen[f]) for f in sorted(chosen, key=lambda f: (-shared[f], tie(f)))]
        if not explore:
            return units
        pool = sorted((f for f in candidates() if f not in chosen), key=scatter)
        mixed = []
        for i, u in enumerate(units):
            mixed.append(u)
            if i % 4 == 3 and pool:
                f = pool.pop(0)
                mixed.append((f, "explore", via.get(f)))
        return mixed

    built = [False]

    def pick_page():
        nonlocal frontier, since
        if policy in ("shipped", "overlap", "pages-first", "lists100"):
            while True:
                if not frontier or since >= REBUILD_EVERY:
                    if not frontier and since == 0 and built[0]:
                        return None   # the last rebuild was empty and no list arrived since
                    frontier, since = shipped_frontier(policy == "shipped"), 0
                    built[0] = not frontier
                    if not frontier:
                        return None
                f, why, v = frontier.pop(0)
                if f not in done:
                    return f, why, v
        c = candidates() if not (policy == "lists150" and frontier) else []
        if not c and not frontier:
            return None
        if policy == "lists150":  # pages start only once every list is read, so the order is fixed then
            if not frontier:
                frontier = sorted((f for f in c if shared[f] >= 2), key=lambda f: (-shared[f], tie(f)))
            while frontier and frontier[0] in done:
                frontier.pop(0)
            if not frontier:
                return None
            f = frontier.pop(0)
        elif policy in ("uniform", "null-pages"):
            f = rnd.choice(sorted(c))
        elif policy == "recency":
            f = min(c, key=lambda f: (best[f], -shared[f], tie(f)))
        elif policy == "proportional":
            c = sorted(c)
            f = rnd.choices(c, weights=[shared[x] for x in c])[0]
        else:
            raise ValueError(policy)
        return f, policy, via.get(f)

    i = 0
    while calls < budget:
        page_turn = (i % 4 != 0) if policy == "pages-first" else not todo if policy == "lists150" else (i % 4 == 3)
        i += 1
        if (page_turn or not todo):
            p = pick_page()
            if p is None and not todo:
                break
            if p is not None:
                f, why, v = p
                done.add(f)
                calls += 1
                n_pages += 1
                log.append((calls, "page", f, why, v, shared[f]))
            else:
                continue
        else:
            key = todo.pop(0)
            calls += W.list_cost(key)
            take_list(key)
            n_lists += 1
            log.append((calls, "list", key, "seed", None, None))
        for b in BUDGETS:
            if b not in cps and calls >= b:
                # a two-call list that jumps past b does not count toward b
                cps[b] = (n_lists, n_pages) if calls == b else (n_lists - (log[-1][1] == "list"), n_pages - (log[-1][1] == "page"))
    for b in BUDGETS:
        cps.setdefault(b, (n_lists, n_pages))  # the world ran out before the budget
    return log, cps


# ---------------------------------------------------------------- scoring

def graph_at(W: World, log, cp, month_T: int, as_of_ms):
    """The bipartite graph a crawl prefix gives: fetched pages as of T, plus the seeds' list memberships of fetched fans."""
    n_lists, n_pages = cp
    lists = [r[2] for r in log if r[1] == "list"][:n_lists]
    fans = [r[2] for r in log if r[1] == "page"][:n_pages]
    fetched = set(fans)
    idx = Index(edges=_Empty())
    for f in fans:
        for k, m in W.pages[f]:
            if m < month_T:
                idx.add(f, W.fold(k))
    for key in lists:
        e = W.fold(key)
        for f, mod in W.lists[key]:
            if f in fetched and (mod is None or as_of_ms is None or mod < as_of_ms):
                idx.add(f, e)
    return idx


class _Empty:
    def itertuples(self):
        return iter(())


def universe(W: World, month_T: int) -> set:
    return {W.fold(k) for p in W.pages.values() for k, m in p if m < month_T}


def score_cases(idx: Index, cases: list, U: set, beta: float = 0.5, ks=(20, 100)) -> list:
    """Per case: walk and popularity recall@k and the reach (targets in the fetched graph and in U)."""
    pop = sorted((e for e in idx.ent_fans if e in U), key=lambda e: (-len(idx.ent_fans[e]), e))
    out = []
    for c in cases:
        hist = set(c.history)
        tg = set(c.targets)
        reach = sum(1 for t in tg if t in idx.ent_fans and t in U) / len(tg)
        walk = [e for e in walk_baseline(idx, c, beta) if e in U]
        popr, n = [], 0
        for e in pop:
            if e in hist:
                continue
            popr.append(e)
            if len(popr) >= max(ks):
                break
        row = {"case": c.fan, "n_targets": len(tg), "reach": reach}
        for name, r in (("walk", walk), ("pop", popr)):
            for k in ks:
                row[f"{name}_r{k}"] = len(tg & set(r[:k])) / len(tg)
        out.append(row)
    return out


# ---------------------------------------------------------------- reference populations

def person_cases(W: World, origins_ms: list, horizon_days: int = 90, ship_ms: int | None = None, min_targets: int = 5):
    """Rolling-origin holdout: at each origin, seeds are purchases before it (newest first), targets the next 90 days, folded."""
    out = []
    for T in origins_ms:
        before = sorted((x for x in W.owned if x[1] < T), key=lambda x: -x[1])
        end = T + horizon_days * 86_400_000
        if ship_ms is not None and T < ship_ms:
            end = min(end, ship_ms)
        hist = []
        for k, _ in before:
            e = W.fold(k)
            if e not in hist:
                hist.append(e)
        tg = sorted({W.fold(k) for k, t in W.owned if T <= t < end} - set(hist))
        if len(tg) >= min_targets:
            out.append((T, [k for k, _ in before], Case(W.person, hist, tg)))
    return out


def fan_cases(W: World, fans, month_T: int, min_hist: int = 3, max_targets: int = 10):
    out = []
    for f in fans:
        p = W.pages.get(f, [])
        hist, tg = [], []
        for k, m in p:
            e = W.fold(k)
            (tg if m >= month_T else hist).append(e)
        hist = list(dict.fromkeys(hist))
        tg = [e for e in dict.fromkeys(tg) if e not in set(hist)][:max_targets]
        if len(hist) >= min_hist and tg:
            out.append(Case(int(f), hist, tg))
    return out


if __name__ == "__main__":
    # Self-check on a toy world: budgets are prefixes, a policy never fetches a removed fan, chance on a shuffled world.
    rnd = random.Random(3)
    pages = {f: [(f"a{(f % 5) * 20 + rnd.randrange(20)}", 202601 + (i < 3)) for i in range(10)] for f in range(1, 400)}
    lists = {f"a{i}": [(f, None) for f in range(1, 400) if any(k == f"a{i}" for k, _ in pages[f])] for i in range(0, 100, 7)}
    W = World(pages, lists, lambda k: k, 0, [(k, 1_700_000_000_000 + i) for i, k in enumerate(lists)])
    Wr = W.without([1, 2, 3])
    for pol in POLICIES:
        log, cps = replay(Wr, pol, list(lists), budget=60)
        fetched = [r[2] for r in log if r[1] == "page"]
        assert not {1, 2, 3} & set(fetched), pol
        assert len(set(fetched)) == len(fetched), pol
        assert all(cps[a][1] <= cps[b][1] for a, b in zip(BUDGETS, BUDGETS[1:])), pol
    print("self-check ok")
