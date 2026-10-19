"""Background page crawler "census-random" (r1-crawl's proposal; not started: the synthesis decides).

What it does, and why (ml/research/r1/crawl/report.md):
- One full first page (100 items) per fan, never deeper: under all-time counting rankers (RP3 beta 0, EASE) the
  person's R@100 rises with distinct fans counted (1k -> 5k RP3 +1.86 [+0.36, +3.42]) and with page size at one call
  (100 vs 20 items, EASE +1.47 [+0.31, +2.98]); both are count effects (they survive an edge shuffle). A second page
  is untested. The next population's marginal value at 5k fans is not distinguishable from zero (H23).
- Census stratum: list buyers with current shared count >= 5, in bands (>= 20, 10-19, 5-9) highest first, hash order
  inside a band (critique-1 issue 4: a census ordered by current shared inside a band reintroduces the selection leak at
  a checkpoint; a band read only when complete, or a hash-uniform part of it, does not).
- Random stratum: one call in five goes to a Bernoulli(p) sample of the buyers with shared <= 4, p fixed per round and
  logged per fan (critique-1 issue 7: 1 / pool size per draw is not an inclusion probability and drifts with the pool).
- Checkpoints at each doubling of distinct fans paged (5,000 -> 10,000 -> 20,000): it stops and writes CHECKPOINT; the
  lookahead rule of prereg amendment 4 (strict, two-level interval over >= 20 subsets, best co-purchase ranker, read on
  completed census bands only) decides whether to delete CHECKPOINT and continue.
- Replay (research/r1/crawl/r2/replay_cr.py h24): against shipped at equal budget on the open population, +1.30
  [+0.28, +2.63] targets per 100 calls at 1,000 calls; against lists150 -1.23 [-2.18, -0.42] (the random fifth's cost).
- Refresh: a census fan's page after 30 days (popularity w=60 needs the last two months), random-stratum pages never.

Contract (BRIEF.md): ml/bin/py research/r1/crawl/policy/run.py [--dry-run]; state in ml/data/policies/census-random/,
STOP there stops it cleanly; at most MAX_WAITING jobs of its own queued, priority 1, requester bg-census-random.
"""
from __future__ import annotations
import glob, hashlib, json, os, random, sqlite3, sys, time, urllib.request

NAME = "census-random"
STATE = f"/work/data/policies/{NAME}"
API = os.environ.get("BANDPASS_API", "http://host.docker.internal:8787")
MAX_WAITING, DAILY_CEILING, RANDOM_EVERY, CENSUS_MIN, P_RANDOM = 300, 30_000, 5, 5, 0.01
BANDS = ((20, 10 ** 9), (10, 19), (5, 9), (0, 4))
REFRESH_MS = 30 * 86_400_000
hh = lambda f: hashlib.md5(f"{NAME}:{f}".encode()).hexdigest()
u = lambda r, f: int(hashlib.md5(f"{NAME}:bern{r}:{f}".encode()).hexdigest(), 16) / 2 ** 128


def plan_order(shared: dict, paged: set, n: int, rnd_round: int, p: float = P_RANDOM, every: int = RANDOM_EVERY):
    """The next n fans. Census: shared >= CENSUS_MIN in bands of current shared (BANDS, highest first), hash order inside
    a band, so a checkpoint read on completed bands is selection-consistent and a partial band is a uniform sample of it.
    Every `every`-th slot: the random stratum, a Bernoulli(p) design below CENSUS_MIN: fan f is in round r's sample iff
    u(r, f) < p, independent of who else is in the pool (new list buyers get the same test), so pi = p per fan per round.
    Rows: (fan, stratum, shared, pi, round)."""
    band = lambda s: next(j for j, (lo, hi) in enumerate(BANDS) if lo <= s <= hi)
    census = sorted((f for f, s in shared.items() if s >= CENSUS_MIN and f not in paged), key=lambda f: (band(shared[f]), hh(f)))
    pool = sorted((f for f, s in shared.items() if s < CENSUS_MIN and f not in paged and u(rnd_round, f) < p), key=lambda f: u(rnd_round, f))
    out = []
    while len(out) < n and (census or pool):
        if pool and ((len(out) + 1) % every == 0 or not census):
            f = pool.pop(0)
            out.append((f, "random", shared[f], p, rnd_round))
        else:
            f = census.pop(0)
            out.append((f, "census", shared[f], 1.0, rnd_round))
    return out


def frontier(snap: str):
    """Current shared count of every buyer on the person's lists, and fans with a page (fetched_at)."""
    sys.path.insert(0, "/work")
    from lib.bpdata import load_export
    x = load_export()
    mine = {int(k[1:]) for k in list(x.owned.key) + list(x.wished)}
    db = sqlite3.connect(f"file:{snap}?mode=ro", uri=True)
    pairs = set()   # (fan, item): a list answered twice (several requesters, later pages) must count once
    for p, b in db.execute("select params, body from responses where endpoint='collectors' and outcome='ok'"):
        q = json.loads(p)
        if q["tralbum_id"] in mine:
            for t in (json.loads(b).get("thumbs") or json.loads(b).get("results") or []):
                if t.get("fan_id") and t["fan_id"] != x.fan_id:
                    pairs.add((int(t["fan_id"]), q["tralbum_type"], q["tralbum_id"]))
    shared = {}
    for f, *_ in pairs:
        shared[f] = shared.get(f, 0) + 1
    paged = {}
    for p, at in db.execute("select params, fetched_at from responses where endpoint='collection_items'"):   # any outcome: a private page is not retried
        q = json.loads(p)
        if "older_than_token" not in q:
            paged[int(q["fan_id"])] = max(at, paged.get(int(q["fan_id"]), 0))
    return shared, paged


def api(path, body=None):
    req = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req))


def main(dry: bool):
    os.makedirs(STATE, exist_ok=True) if not dry else None
    st_path = os.path.join(STATE, "state.json")
    st = json.load(open(st_path)) if os.path.exists(st_path) else {"day": "", "today": 0, "paged": [], "checkpoint": 5000, "round": 0}
    while True:
        if os.path.exists(os.path.join(STATE, "STOP")) or os.path.exists(os.path.join(STATE, "CHECKPOINT")):
            print("STOP or CHECKPOINT present: exiting"); return
        snap = max(glob.glob("/work/data/snapshots/crawl-*.db"), key=os.path.getmtime)
        shared, paged = frontier(snap)
        now = int(time.time() * 1000)
        fresh = {f for f, at in paged.items() if now - at < REFRESH_MS or shared.get(f, 0) < CENSUS_MIN}
        distinct = len(set(paged) | set(st["paged"]))
        if distinct >= st["checkpoint"] and not dry:
            open(os.path.join(STATE, "CHECKPOINT"), "w").write(f"{distinct} fans paged; read the lookahead rule (prereg amendment 4) on completed census bands only, with s_T\n")
            st["checkpoint"] *= 2; json.dump(st, open(st_path, "w")); continue
        day = time.strftime("%Y-%m-%d")
        if st["day"] != day:
            st.update(day=day, today=0)
        waiting = 0 if dry else sum(1 for j in api(f"/api/jobs?requester=bg-{NAME}") if j["state"] == "queued")
        room = max(0, min(MAX_WAITING - waiting, DAILY_CEILING - st["today"]))
        picks = plan_order(shared, fresh | set(st["paged"]), room, st.get("round", 0))
        if room and not any(w == "random" for _, w, *_ in picks) and len(picks) < room:   # this round's sample is used up
            st["round"] = st.get("round", 0) + 1
        if dry:
            print(f"snapshot {os.path.basename(snap)}: {len(shared)} list buyers, {len(paged)} paged, next {len(picks)}: "
                  f"{sum(p[1] == 'census' for p in picks)} census, {sum(p[1] == 'random' for p in picks)} random; first census shared {picks[0][2] if picks else None}; round {st.get('round', 0)} p {P_RANDOM}")
            return
        if picks:
            api("/api/jobs", [{"endpoint": "collection_items", "params": {"fan_id": f}, "priority": 1, "requester": f"bg-{NAME}"} for f, *_ in picks])
            with open(os.path.join(STATE, "inclusion.csv"), "a") as log:   # fan, stratum, shared, pi (p of the round's Bernoulli, 1 for census), round, snapshot, ms
                for f, why, s, pi, rr in picks:
                    log.write(f"{f},{why},{s},{pi:.6g},{rr},{os.path.basename(snap)},{now}\n")
            st["paged"] += [f for f, *_ in picks]; st["today"] += len(picks)
            json.dump(st, open(st_path, "w"))
        time.sleep(600)


if __name__ == "__main__":
    # self-check: one slot in five is random, census in band order with hash order inside a band, nothing repeats,
    # random pi = p, and the Bernoulli sample of a fan does not depend on who else is in the pool
    sh = {i: (25 - i % 25) for i in range(2000)}
    o = plan_order(sh, set(), 60, 0, p=0.5)
    assert len({f for f, *_ in o}) == 60 and [w for _, w, *_ in o][4::5] == ["random"] * 12
    bands = [next(j for j, (lo, hi) in enumerate(BANDS) if lo <= s <= hi) for _, w, s, *_ in o if w == "census"]
    assert bands == sorted(bands) and all(s >= CENSUS_MIN for _, w, s, *_ in o if w == "census")
    assert all(pi == 0.5 for _, w, _, pi, _ in o if w == "random")
    small = {f: s for f, s in sh.items() if f < 1000}
    a = {f for f, w, *_ in plan_order(sh, set(), 2000, 0, p=0.5) if w == "random" and f < 1000}
    b = {f for f, w, *_ in plan_order(small, set(), 2000, 0, p=0.5) if w == "random"}
    assert a == b, "Bernoulli sample must not depend on the pool"
    main("--dry-run" in sys.argv)
