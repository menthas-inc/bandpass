"""Background page crawler "design-v3" (r2-crawl-clean, after critique 1). Not started by research: the synthesis decides.

Why not a census: prereg amendment 1's K-tail fired. On the fan holdout, from today's paged set, the 5-9 census tail
adds no measurable R@100 per page (E8, uniform val: pop60 -0.08 [-0.28, +0.10], pop30 +0.01 [-0.13, +0.14] points per
1,000 calls), and it does not separate from pages below overlap 5 (E8/E9). It does hold more targets per page (E10, a
reach proxy: v2's order +1.16 [+0.24, +2.28] incidences per 100 calls over shipped-held at 2,000). So this policy buys
the data that decides the question next round, at known pi, instead of 8,000 census pages.

What it fetches (one first page, 100 items, per fan), over list buyers of the person's items that have no page and no
job of any requester (bg-round0's queue is left to bg-round0):
- HEAD: current shared s >= 10, every fan (pi 1). About 700 after bg-round0 drains.
- S59 / S24 / S1: s 5-9, 2-4 and 1, a Bernoulli sample {f : md5("design-v3:" + stratum + f) < p} with p set so each
  stratum gives about TARGET pages. The frame and the p values are frozen at the first run (state.json) so pi is exact.
- Order: the strata interleaved by hash rank, so any prefix is a stratified sample with the logged pi.
Every fetch is logged with stratum, s, p (= pi), hash, rank, snapshot, time (inclusion.csv).
Refresh: HEAD pages after 30 days (the popularity windows read the last one to four months); sample pages never (their
value is the design). When the design is complete it writes DONE and exits; extending it is a new decision under
prereg amendment 1's K-check (fan holdout, lower bound per 1,000 calls above 0 under every co-named ranker).

Contract (BRIEF.md): ml/bin/py policies/design-v3/run.py [--dry-run | --check]; state in ml/data/policies/design-v3/,
STOP there stops it cleanly; at most MAX_WAITING of its jobs queued, priority 1, requester bg-design-v3; DAILY_CEILING
calls a day. Replay: ml/research/r2/crawl-clean/out/e10.md (additive, from today's state) and e8.md (R@100 by stratum).
"""
from __future__ import annotations
import glob, hashlib, json, os, sqlite3, sys, time, urllib.request

NAME = "design-v3"
STATE = f"/work/data/policies/{NAME}"
API = os.environ.get("BANDPASS_API", "http://host.docker.internal:8787")
MAX_WAITING, DAILY_CEILING, TARGET = 300, 25_000, 1_000
STRATA = (("HEAD", 10, 10 ** 9), ("S59", 5, 9), ("S24", 2, 4), ("S1", 1, 1))
REFRESH_MS = 30 * 86_400_000
md5u = lambda s: int(hashlib.md5(s.encode()).hexdigest(), 16) / 2 ** 128
hv = lambda st, f: md5u(f"{NAME}:{st}:{f}")


def stratum_of(s: int):
    return next((n for n, lo, hi in STRATA if lo <= s <= hi), None)


def freeze(shared: dict, blocked: set) -> dict:
    """The frame at first run: stratum sizes over unpaged, unjobbed buyers, and each stratum's p."""
    size = {n: 0 for n, *_ in STRATA}
    for f, s in shared.items():
        if f not in blocked and stratum_of(s):
            size[stratum_of(s)] += 1
    p = {n: 1.0 if n == "HEAD" else min(1.0, TARGET / max(size[n], 1)) for n in size}
    return {"size": size, "p": p, "frame": sorted(f for f, s in shared.items() if f not in blocked and stratum_of(s))}


def plan_order(shared: dict, frame: dict, exclude: set, n: int):
    """Next n fans: each stratum's sample in hash order, strata interleaved by within-stratum rank (HEAD first on ties).
    Rows: (fan, stratum, s, pi, rank, hash). Membership uses the frozen stratum (s at freeze), so pi does not drift."""
    fs = frame["frame"]; sf = frame["s"]
    by = {n_: [] for n_, *_ in STRATA}
    for f in fs:
        st = stratum_of(sf[str(f)])
        h = hv(st, f)
        if h < frame["p"][st]:
            by[st].append((h, f))
    rows = []
    for k, (st, *_) in enumerate(STRATA):
        for r, (h, f) in enumerate(sorted(by[st])):
            rows.append((r / max(len(by[st]), 1), k, f, st, h))
    rows.sort()
    return [(f, st, sf[str(f)], frame["p"][st], int(rk * 10 ** 6), h) for rk, _, f, st, h in rows if f not in exclude][:n]


def frontier(snap: str):
    """Current shared per list buyer (a (fan, item) pair once), fans with a first page, fans with any page job."""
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
    jobbed = {int(json.loads(p)["fan_id"]) for p, r in db.execute("select params, requester from jobs where endpoint='collection_items'") if r != f"bg-{NAME}"}
    return shared, paged, jobbed


def api(path, body=None):
    req = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req))


def main(dry: bool):
    if not dry:
        os.makedirs(STATE, exist_ok=True)
    st_path = os.path.join(STATE, "state.json")
    st = json.load(open(st_path)) if os.path.exists(st_path) else {"day": "", "today": 0, "mine": {}, "frame": None}
    while True:
        for flag in ("STOP", "DONE"):
            if os.path.exists(os.path.join(STATE, flag)):
                print(f"{flag} present: exiting"); return
        snap = max(glob.glob("/work/data/snapshots/crawl-*.db"), key=os.path.getmtime)
        shared, paged, jobbed = frontier(snap)
        if st["frame"] is None:
            fr = freeze(shared, set(paged) | jobbed)
            fr["s"] = {str(f): shared[f] for f in fr["frame"]}
            fr["snapshot"] = os.path.basename(snap)
            st["frame"] = fr
        now = int(time.time() * 1000)
        # HEAD pages come back for refresh after 30 days; nothing else is fetched twice
        ex = {int(f) for f, at in st["mine"].items() if now - at < REFRESH_MS or stratum_of(st["frame"]["s"].get(str(f), 0)) != "HEAD"}
        ex |= {f for f in jobbed}
        picks = plan_order(shared, st["frame"], ex, 10 ** 9)
        day = time.strftime("%Y-%m-%d")
        if st["day"] != day:
            st.update(day=day, today=0)
        if dry:
            fr = st["frame"]
            print(f"snapshot {os.path.basename(snap)}: frame {fr['size']} p {({k: round(v, 4) for k, v in fr['p'].items()})}; "
                  f"plan {len(picks)}: " + ", ".join(f"{n} {sum(p[1] == n for p in picks)}" for n, *_ in STRATA))
            return
        unsampled_left = [p for p in picks if str(p[0]) not in st["mine"]]
        if not unsampled_left and all(stratum_of(st["frame"]["s"].get(f, 0)) != "HEAD" or now - at < REFRESH_MS for f, at in st["mine"].items()):
            open(os.path.join(STATE, "DONE"), "w").write(f"design complete: {len(st['mine'])} fans paged; extending it is a K-check decision\n")
            json.dump(st, open(st_path, "w")); continue
        waiting = sum(1 for j in api(f"/api/jobs?requester=bg-{NAME}&limit=5000") if j["state"] in ("queued", "running"))
        room = max(0, min(MAX_WAITING - waiting, DAILY_CEILING - st["today"]))
        batch = picks[:room]
        if batch:
            api("/api/jobs", [{"endpoint": "collection_items", "params": {"fan_id": f}, "priority": 1, "requester": f"bg-{NAME}"} for f, *_ in batch])
            new = not os.path.exists(os.path.join(STATE, "inclusion.csv"))
            with open(os.path.join(STATE, "inclusion.csv"), "a") as log:
                if new:
                    log.write("fan,stratum,shared_at_freeze,pi,rank,hash,refresh,snapshot,ms\n")
                for f, stt, s, pi, rk, h in batch:
                    log.write(f"{f},{stt},{s},{pi:.6g},{rk},{h:.10f},{int(str(f) in st['mine'])},{os.path.basename(snap)},{now}\n")
            for f, *_ in batch:
                st["mine"][str(f)] = now
            st["today"] += len(batch)
            json.dump(st, open(st_path, "w"))
        time.sleep(600)


def selfcheck():
    sh = {i: 1 + i % 25 for i in range(20000)}
    fr = freeze(sh, set()); fr["s"] = {str(f): sh[f] for f in fr["frame"]}
    assert fr["p"]["HEAD"] == 1.0 and all(0 < fr["p"][n] <= 1 for n in fr["p"])
    o = plan_order(sh, fr, set(), 10 ** 9)
    from collections import Counter
    c = Counter(r[1] for r in o)
    assert c["HEAD"] == fr["size"]["HEAD"], c                      # the head is a census
    for n in ("S59", "S24"):
        assert abs(c[n] - min(TARGET, fr["size"][n])) < 4 * min(TARGET, fr["size"][n]) ** 0.5 + 5, (n, c[n])
    pre = Counter(r[1] for r in o[:400])                           # a prefix is stratified: every stratum present
    assert all(pre[n] > 0 for n, *_ in STRATA), pre
    assert all(r[3] == fr["p"][r[1]] for r in o)                    # pi logged = the frozen p
    o2 = plan_order(sh, fr, {o[0][0]}, 10)
    assert o2[0][0] != o[0][0] and len(o2) == 10
    print("selfcheck ok", dict(c))


if __name__ == "__main__":
    selfcheck()
    if "--check" not in sys.argv:
        main("--dry-run" in sys.argv)
