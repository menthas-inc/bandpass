"""SUPERSEDED (2026-10-18): withdrawn by prereg amendment 1 K-tail; the policy to run is ml/policies/design-v3/run.py. Kept for E1 parity (rule v2-plan).
Background page crawler "census-v2" (r2-crawl-clean). Not started by research: the synthesis decides.

What it does (report: ml/research/r2/crawl-clean/report.md; replay: e1_replay.py, rule "v2-plan", which calls this
file's plan_order on as-of overlap):
- One first page (100 items) per fan.
- Census: buyers on the person's lists with current shared s >= 5, in bands of s highest first (>= 20 / 10-19 / 5-9;
  integer bands when INTEGER_BANDS), md5 hash order inside a band. Replay (E1, quarterly origins, hits per 100 calls):
  +3.58 [+1.26, +6.38] over shipped at 1,000 calls, +3.56 [+1.39, +6.00] at 2,000; over r1's run.py +0.70 [+0.25, +1.28]. A completed band is a census, a partial
  band a hash-uniform sample of it, so a checkpoint read with as-of s on completed bands is selection-consistent.
- Random stratum (off in v2: RANDOM_EVERY = 0; it cost hits at 1 in 5 and at 1 in 20), identification only: one slot in RANDOM_EVERY goes to a Bernoulli(p) sample of the fans with
  1 <= s <= 4. Round r's sample is {f : md5(salt_r:f) < p}; a round advances when its own sample is used up (r1's bug:
  it advanced only when the census was also empty, so the stratum silently stopped after ~5,000 pages). A fan's
  inclusion probability by round R is 1 - (1 - p)^(R + 1); p and the round are logged per fetch.
- Every fetch is logged with its reason: stratum, s, band, rank (position in the full plan at pick time), pi, round,
  hash, snapshot, time.
- Refresh: a census fan's page after 30 days (popularity windows read the last two months); a random-stratum page
  never (its value is the design, not freshness). r1 excluded every page it had ever enqueued, so refresh never ran.
- Checkpoints at each doubling of distinct fans paged: writes CHECKPOINT and stops; prereg amendment 4's lookahead
  rule, read on completed bands with as-of s, decides whether to delete it and continue.

Contract (BRIEF.md): ml/bin/py research/r2/crawl-clean/policy/run.py [--dry-run]; state in
ml/data/policies/census-v2/, STOP there stops it cleanly; at most MAX_WAITING of its jobs queued, priority 1,
requester bg-census-v2; DAILY_CEILING calls a day.
"""
from __future__ import annotations
import glob, hashlib, json, os, sqlite3, sys, time, urllib.request

NAME = "census-v2"
STATE = f"/work/data/policies/{NAME}"
API = os.environ.get("BANDPASS_API", "http://host.docker.internal:8787")
MAX_WAITING, DAILY_CEILING, CENSUS_MIN = 300, 25_000, 5
# From E1 by prereg E2's rules: runpy20 - census0 = -0.18 [-0.34, -0.03] hits/100 calls at 2,000 (quarterly origins), so no
# random stratum (0 turns it off; the fixed round logic stays for a synthesis that wants a known-pi slot); census0 -
# l150order = +0.28 [-0.03, +0.64] at 1,000 is not below zero, so the coarse bands stay.
RANDOM_EVERY, P_RANDOM, INTEGER_BANDS = 0, 0.01, False
COARSE = ((20, 10 ** 9), (10, 19), (5, 9))
REFRESH_MS = 30 * 86_400_000
md5u = lambda s: int(hashlib.md5(s.encode()).hexdigest(), 16) / 2 ** 128
census_hash = lambda f: md5u(f"census-random:{f}")            # r1's salt, so r1's and v2's orders agree inside a band
bern = lambda r, f: md5u(f"census-random:bern{r}:{f}")


def band_of(s: int):
    if s < CENSUS_MIN:
        return None
    if INTEGER_BANDS:
        return -s
    return next(j for j, (lo, hi) in enumerate(COARSE) if lo <= s <= hi)


def plan_order(shared: dict, exclude: set, n: int, rnd_round: int, p: float = P_RANDOM, every: int = RANDOM_EVERY):
    """The next n fans and the round to use next time. Rows: (fan, stratum, s, band, rank, pi, round, hash).
    rank is the fan's position in the full census order (census) or in its round's sample (random) at pick time."""
    census = sorted((f for f, s in shared.items() if s >= CENSUS_MIN and f not in exclude), key=lambda f: (band_of(shared[f]), census_hash(f)))
    below = [f for f, s in shared.items() if 1 <= s < CENSUS_MIN and f not in exclude]
    pool, r = [], rnd_round
    while every and below and not pool and r < rnd_round + 1000:   # a used-up round advances (the r1 bug)
        pool = sorted((f for f in below if bern(r, f) < p), key=lambda f: bern(r, f))
        if not pool:
            r += 1
    out, ci, pj = [], 0, 0
    while len(out) < n and (ci < len(census) or pj < len(pool)):
        if pj < len(pool) and every and ((len(out) + 1) % every == 0 or ci >= len(census)):
            f = pool[pj]
            pi = 1 - (1 - p) ** (r + 1)
            out.append((f, "random", shared[f], None, pj, pi, r, bern(r, f))); pj += 1
        else:
            f = census[ci]
            out.append((f, "census", shared[f], band_of(shared[f]), ci, 1.0, r, census_hash(f))); ci += 1
    return out, r


def frontier(snap: str):
    """Current shared of every buyer on the person's lists (a (fan, item) pair counts once), and fans with a first page
    (newest fetched_at, any outcome: a private page is not retried)."""
    sys.path.insert(0, "/work")
    from lib.bpdata import load_export
    x = load_export()
    mine = {int(k[1:]) for k in list(x.owned.key) + list(x.wished)}
    db = sqlite3.connect(f"file:{snap}?mode=ro", uri=True)
    pairs = set()
    for p, b in db.execute("select params, body from responses where endpoint='collectors' and outcome='ok'"):
        q = json.loads(p)
        if q["tralbum_id"] in mine:
            body = json.loads(b)
            for t in (body.get("thumbs") or body.get("results") or []):
                if t.get("fan_id") and t["fan_id"] != x.fan_id:
                    pairs.add((int(t["fan_id"]), q["tralbum_type"], q["tralbum_id"]))
    shared = {}
    for f, *_ in pairs:
        shared[f] = shared.get(f, 0) + 1
    paged = {}
    for p, at in db.execute("select params, fetched_at from responses where endpoint='collection_items'"):
        q = json.loads(p)
        if "older_than_token" not in q:
            paged[int(q["fan_id"])] = max(at, paged.get(int(q["fan_id"]), 0))
    return shared, paged


def api(path, body=None):
    req = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req))


def exclusions(shared, paged, mine, now):
    """Fans not to fetch now: a page younger than the refresh window, any page of a non-census fan, and anything this
    policy enqueued within the window (in flight or answered after the snapshot)."""
    ex = {f for f, at in paged.items() if now - at < REFRESH_MS or shared.get(f, 0) < CENSUS_MIN}
    ex |= {int(f) for f, at in mine.items() if now - at < REFRESH_MS or shared.get(int(f), 0) < CENSUS_MIN}
    return ex


def main(dry: bool):
    if not dry:
        os.makedirs(STATE, exist_ok=True)
    st_path = os.path.join(STATE, "state.json")
    st = json.load(open(st_path)) if os.path.exists(st_path) else {"day": "", "today": 0, "mine": {}, "checkpoint": 10_000, "round": 0}
    while True:
        if os.path.exists(os.path.join(STATE, "STOP")) or os.path.exists(os.path.join(STATE, "CHECKPOINT")):
            print("STOP or CHECKPOINT present: exiting"); return
        snap = max(glob.glob("/work/data/snapshots/crawl-*.db"), key=os.path.getmtime)
        shared, paged = frontier(snap)
        now = int(time.time() * 1000)
        distinct = len(set(paged) | {int(f) for f in st["mine"]})
        if distinct >= st["checkpoint"] and not dry:
            open(os.path.join(STATE, "CHECKPOINT"), "w").write(f"{distinct} fans paged; read the lookahead rule (r1 prereg amendment 4) on completed bands with as-of s\n")
            st["checkpoint"] *= 2; json.dump(st, open(st_path, "w")); continue
        day = time.strftime("%Y-%m-%d")
        if st["day"] != day:
            st.update(day=day, today=0)
        waiting = 0 if dry else sum(1 for j in api(f"/api/jobs?requester=bg-{NAME}&limit=5000") if j["state"] in ("queued", "running"))
        room = max(0, min(MAX_WAITING - waiting, DAILY_CEILING - st["today"]))
        picks, st["round"] = plan_order(shared, exclusions(shared, paged, st["mine"], now), room, st.get("round", 0))
        if dry:
            print(f"snapshot {os.path.basename(snap)}: {len(shared)} list buyers, {len(paged)} paged, next {len(picks)}: "
                  f"{sum(p[1] == 'census' for p in picks)} census, {sum(p[1] == 'random' for p in picks)} random; first s {picks[0][2] if picks else None}; round {st['round']}")
            return
        if picks:
            api("/api/jobs", [{"endpoint": "collection_items", "params": {"fan_id": f}, "priority": 1, "requester": f"bg-{NAME}"} for f, *_ in picks])
            new = not os.path.exists(os.path.join(STATE, "inclusion.csv"))
            with open(os.path.join(STATE, "inclusion.csv"), "a") as log:
                if new:
                    log.write("fan,stratum,shared,band,rank,pi,round,hash,refresh,snapshot,ms\n")
                for f, why, s, b, rk, pi, rr, hv in picks:
                    log.write(f"{f},{why},{s},{'' if b is None else b},{rk},{pi:.6g},{rr},{hv:.10f},{int(f in paged)},{os.path.basename(snap)},{now}\n")
            for f, *_ in picks:
                st["mine"][str(f)] = now
            st["today"] += len(picks)
            json.dump(st, open(st_path, "w"))
        time.sleep(600)


def selfcheck():
    sh = {i: (25 - i % 25) for i in range(4000)}
    o, r = plan_order(sh, set(), 100, 0, p=0.5, every=20)
    assert len({f for f, *_ in o}) == 100 and [w for _, w, *_ in o][19::20] == ["random"] * 5
    assert [s for _, w, s, *_ in o if w == "census"] == sorted((s for _, w, s, *_ in o if w == "census"), reverse=True) or not INTEGER_BANDS
    assert all(pi == 0.5 for _, w, _, _, _, pi, *_ in o if w == "random")
    assert all(rk == j for j, (_, w, _, _, rk, *_) in enumerate(x for x in o if x[1] == "census"))
    # the round bug: with the round's sample excluded (fetched), the next call moves to round 1 and keeps drawing
    used = {f for f in sh if 1 <= sh[f] < 5 and bern(0, f) < 0.5}
    o2, r2 = plan_order(sh, used, 100, 0, p=0.5, every=20)
    assert r2 == 1 and sum(w == "random" for _, w, *_ in o2) == 5, r2
    assert all(abs(pi - 0.75) < 1e-9 for _, w, _, _, _, pi, *_ in o2 if w == "random")
    # census exhausted: random keeps going (and vice versa)
    o3, _ = plan_order({1: 7, 2: 2, 3: 2, 4: 1}, set(), 10, 0, p=1.0, every=20)
    assert [w for _, w, *_ in o3] == ["census", "random", "random", "random"]
    print("selfcheck ok")


if __name__ == "__main__":
    selfcheck()
    if "--check" not in sys.argv:
        main("--dry-run" in sys.argv)
