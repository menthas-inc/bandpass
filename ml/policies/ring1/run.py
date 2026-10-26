"""The background crawler, v1 "ring1" (r3-density, 2026-10-18, revised after critique 1). Replaces ring v0 (ml/policies/ring/run.py).

What the replay showed (ml/research/r3/density/report.md):
- Graph rankers' gain over popularity grows by about 1.5 points of R@100 per doubling of paged fans (RP3*, uniform
  holdout, random holdout), with no sign of saturation between 3,300 and 39,000 fans. Pages are what pays.
- Buyer-list calls add k-core edges (v0's lists tripled the 10-core) but not ranking, and their memberships lower RP3*
  even at its tuned popularity penalty (H7). v1 asks for a list only to refill the page frontier.
- Which page frontier pays most is NOT settled offline. At the late base (26,500 paged fans, 1,500 calls, draw variance
  included) ring-1 uniform pages beat overlap-first by +0.39 [+0.16, +0.66] under the random holdout (RH), but under the
  time cutoff (TC) they fall below v0 at 5 of 6 cutoffs, and the two protocols order the five policies oppositely
  (Kendall tau -0.40). The preregistered K8 fired, and its consequence is what runs by default: **overlap-first pages**
  (ARMS = ("R1O",)): buyers of the person's items with no page, most lists of the person's items naming them first.
- The decisive test (prereg addendum 2, K9) is ARMS = ("R1U", "R1O", "R2"): page calls in equal turns, logged in
  `parent`; at the first pin after five days each arm's pages are scored from a common base at equal calls:
    R1U  ring-1 fans of one hash half, in hash order: any prefix is a uniform sample of that half of the frame held at
         the time (pi = the largest hash asked so far);
    R1O  ring-1 fans of the other half, most lists of the person's items naming them first;
    R2   fans on at least MIN_LISTS held buyer lists who are not ring-1 (v0's page reward: lists naming them, then a hash).
  Switching it on is the lead's call: it spends two thirds of the calls off the K8 default for about five days.
- Second pages get no share (DEPTH_SHARE 0): depth tied fan-out (H3), lowered a fan's own ranking (H3b), and the true-
  depth replay added +0.05 [-0.18, +0.29]. They only fill a thin frontier.

Picks, each cycle, up to the room in the queue:
- **page**: one turn per arm in ARMS while it has a frontier (an arm that runs out drops out of the turns); when
  ARMS has no R2 and ring 1 is used up, ring-2 pages follow before any list.
- **depth**: the next page of a paged fan whose last page said more; reward = how many of the person's items' buyer
  lists name the fan (most first), at most DEPTH_MAX pages a fan, DEPTH_SHARE of each cycle.
- **list**: only while the three page frontiers together have fewer than FRONTIER_MIN fans: v0's reward (graph fans
  holding the release x the share of its buyers one call sees). A list is a frontier source only: its memberships must
  not enter a training graph. shortcut: the person's own lists past their first two pages would extend ring 1 further;
  add them when ring 1 runs out.
- **refresh**: a first page older than REFRESH_DAYS, after the frontier: Bandcamp shows a fan's newest 100, so a page
  drifts by roughly a quarter a quarter (the median page spans about a year); deeper pages never change and are never
  refreshed; lists are only a frontier source and are never refreshed.

Contract (BRIEF.md): ml/bin/py policies/ring1/run.py [--dry-run | --self-check]. State in ml/data/policies/ring1/
(state.pkl, log.csv), STOP there stops it cleanly; at most QUEUE of its jobs waiting, priority PRIORITY, requester
bg-ring1; DAILY calls a day; it stops queueing while less than MIN_FREE_GB is free on the data disk. It bootstraps from the newest snapshot with SQLite's JSON functions (about a minute), then
ingests only its own answers through the service; a newer snapshot rebuilds the state. Every pick is logged with its
kind, reward, rank, hash and parent.
"""
from __future__ import annotations
import csv, glob, hashlib, json, os, pickle, shutil, sqlite3, sys, time, urllib.request
from collections import Counter
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
from lib.body import connect as body_connect   # bodies are stored deflated (ml/AFTER-R3.md)

NAME = "ring1"
STATE = os.environ.get("BP_POLICY_STATE", f"/work/data/policies/{NAME}")
API = os.environ.get("BANDPASS_API", "http://host.docker.internal:8787")
REQUESTER = f"bg-{NAME}"
PRIORITY = -1          # below every research, synthesis and person job (the lead's choice for v0, kept)
QUEUE = 1_000          # its own jobs waiting at most: more than a five-minute cycle drains (the lead, 2026-10-19)
DAILY = 10_000         # calls a day at most (the person's call, 2026-10-19): a page is ~236 KB raw, so ~2.4 GB a day before the trim on save; see MIN_FREE_GB
MIN_FREE_GB = 40       # stop queueing below this much free disk under data/ (crawl.db and its snapshots share it)
MIN_LISTS = 3          # a new fan needs this many held lists naming them
# Depth, the person's call (2026-10-19): a quarter of each cycle goes to reading fans' whole collections, the fans most
# named on the person's items' buyer lists first. Their first page hides the older purchases the person shares (minim:
# one page read, on 108 held buyer lists). Offline it tied fan-out (H3, true depth +0.05 [-0.18, +0.29]); this is for the
# person's graph and the Local model, not the ring-1 ranking test.
DEPTH_SHARE = 0.25
ARMS = ("R1U", "R1O", "R2")   # K9 switched on (the person's call, 2026-10-19), from K8's default ("R1O",). K9's test is ("R1U", "R1O", "R2"): equal turns, arm logged as `parent`
DEPTH_MAX = 50         # pages a fan at most (5,000 purchases: a whole collection for all but a few)
FRONTIER_MIN = 2_000   # below this many eligible new fans, lists refill the frontier
LIST_MIN_FANS = 5      # a release needs this many graph fans before its list is worth a call
REFRESH_DAYS = 90
# The defaults above; the dashboard's levers (GET /api/policy, 2026-10-26) override them each cycle. An arm's weight is its
# share of page turns (equal weights are K9's test), 0 drops it; refresh_days 0 turns refresh off.
LEVERS = {"arms": dict.fromkeys(ARMS, 1), "depth_share": DEPTH_SHARE, "depth_max": DEPTH_MAX, "frontier_min": FRONTIER_MIN,
          "refresh_days": REFRESH_DAYS, "queue": QUEUE}
DAY_MS = 86_400_000
hv = lambda *a: int(hashlib.md5(":".join(map(str, (NAME,) + a)).encode()).hexdigest()[:12], 16) / 16 ** 12


def empty():
    return {"snapshot": "", "since": 0, "paged": {}, "appear": Counter(), "ring1": Counter(), "own": set(), "listed": set(), "holders": Counter(), "supporters": {},
            "taken": set(), "ingested": set(), "day": "", "today": 0}


def bootstrap(snap: str, old: dict | None) -> dict:
    """The frontier from a snapshot: paged fans and their last page, list appearances of unpaged fans, list holders."""
    st = empty()
    if old:
        st.update(taken=old["taken"], ingested=old["ingested"], day=old["day"], today=old["today"])
    # shortcut: four SQL passes over the snapshot take about 30 minutes on the Docker bind mount, during which the queue
    # drains; fine once per snapshot, shard it in Python (as research/r3/density/extract.py does) if snapshots get frequent.
    db = body_connect(snap)
    q = """select json_extract(params,'$.fan_id'), json_extract(params,'$.older_than_token') is not null, json_extract(unz(body),'$.more_available'),
                  json_extract(unz(body),'$.items[#-1].token'), json_array_length(unz(body),'$.items'), fetched_at
           from responses where endpoint='collection_items' and outcome='ok' order by id"""
    for fan, deep, more, tok, n, at in db.execute(q):
        p = st["paged"].setdefault(int(fan), {"pages": 0, "token": None, "more": False, "first_at": 0, "deep_tokens": set()})
        ingest_page(p, bool(deep), bool(more), tok, n or 0, at)
    rows = db.execute("""select json_extract(j.value,'$.tralbum_type')||json_extract(j.value,'$.tralbum_id'), count(distinct json_extract(r.params,'$.fan_id')),
                                max(json_extract(j.value,'$.also_collected_count'))
                         from responses r, json_each(unz(r.body),'$.items') j where r.endpoint='collection_items' and r.outcome='ok' group by 1""").fetchall()
    st["holders"] = Counter({k: n for k, n, _ in rows}); st["supporters"] = {k: a for k, _, a in rows}
    st["own"] = own_keys()
    pairs = set()
    for path in ("$.thumbs", "$.results"):
        for key, fan in db.execute(f"""select json_extract(r.params,'$.tralbum_type')||json_extract(r.params,'$.tralbum_id'), json_extract(t.value,'$.fan_id')
                                       from responses r, json_each(unz(r.body),'{path}') t where r.endpoint='collectors' and r.outcome='ok'"""):
            pairs.add((key, int(fan)))
    st["listed"] = {k for k, _ in pairs}
    st["appear"] = Counter(f for _, f in pairs if f not in st["paged"])
    st["ring1"] = Counter(f for k, f in pairs if k in st["own"])   # fan -> lists of the person's items naming them
    st["since"] = db.execute("select max(fetched_at) from responses").fetchone()[0] or 0
    st["snapshot"] = os.path.basename(snap)
    return st


def own_keys() -> set:
    """The person's owned and wishlisted keys, from their newest export."""
    sys.path.insert(0, "/work")
    from lib.bpdata import load_export
    x = load_export()
    return set(x.owned.key) | set(x.wished)


def ingest_page(p: dict, deep: bool, more: bool, tok, n: int, at: int):
    if deep:
        if tok in p["deep_tokens"]:
            return
        p["deep_tokens"].add(tok)
    else:
        p["first_at"] = max(p["first_at"], at)
        if p["pages"]:              # a refreshed first page does not reset the depth already read
            return
    p["pages"] += 1
    p["token"], p["more"] = (tok, more and n > 0)


def ingest_job(st: dict, job: dict):
    """One of our own answers (GET /api/jobs/<id>) into the state."""
    r, prm = job.get("response") or {}, job["params"]   # the service sends params parsed (crawler/queue.mjs job())
    prm = json.loads(prm) if isinstance(prm, str) else prm
    body = r.get("body") or {}
    if r.get("outcome") != "ok":
        return
    if job["endpoint"] == "collection_items":
        f = int(prm["fan_id"]); items = body.get("items", [])
        new = f not in st["paged"]
        p = st["paged"].setdefault(f, {"pages": 0, "token": None, "more": False, "first_at": 0, "deep_tokens": set()})
        ingest_page(p, "older_than_token" in prm, bool(body.get("more_available")), items[-1].get("token") if items else None, len(items), r.get("fetched_at", 0))
        st["appear"].pop(f, None)
        if new or "older_than_token" in prm:
            for it in items:
                k = f"{it['tralbum_type']}{it['tralbum_id']}"
                st["holders"][k] += 1
                st["supporters"][k] = max(st["supporters"].get(k) or 0, it.get("also_collected_count") or 0)
    else:
        k = f"{prm['tralbum_type']}{prm['tralbum_id']}"
        st["listed"].add(k)
        for t in (body.get("results") if prm.get("token") else body.get("thumbs")) or []:
            f = t.get("fan_id")
            if f and f not in st["paged"]:
                st["appear"][f] += 1
            if f and k in st["own"]:
                st["ring1"][f] += 1


def plan(st: dict, room: int, now: int, lv=LEVERS) -> list:
    """(kind, key, page, reward, parent, hash) in the order to ask."""
    tk = st["taken"]
    arms = {a: w for a, w in lv["arms"].items() if w > 0}
    r1 = [(f, n) for f, n in st["ring1"].items() if f not in st["paged"] and ("page", f, 0) not in tk]
    # each arm: (sort key, reward, hash, fan); a ring-1 fan belongs to one ring-1 arm by its hash, so the arms are disjoint
    arm = {"R1U": sorted((hv("ring1", f), hv("ring1", f), hv("ring1", f), f) for f, n in r1 if hv("arm", f) < 0.5),
           "R1O": sorted((-n, hv("ring1", f), n, hv("ring1", f), f) for f, n in r1 if "R1U" not in arms or hv("arm", f) >= 0.5),
           "R2": sorted((-n, hv("page", f), n, hv("page", f), f) for f, n in st["appear"].items()
                        if n >= MIN_LISTS and f not in st["ring1"] and ("page", f, 0) not in tk)}
    # (sort key, reward, fan, next page): most of the person's items' buyer lists naming the fan first, then a hash.
    depth = sorted(((-st["ring1"].get(f, 0), hv("depth", f, p["pages"])), st["ring1"].get(f, 0), f, p["pages"]) for f, p in st["paged"].items()
                   if p["more"] and p["token"] and p["pages"] < lv["depth_max"] and ("depth", f, p["pages"]) not in tk)
    n_depth = min(len(depth), round(lv["depth_share"] * room))
    out = [("depth", f, k, r, f, round(key[1], 6)) for key, r, f, k in depth[:n_depth]]
    its, live, sent = {a: iter(arm[a]) for a in arms}, set(arms), Counter()
    while len(out) < room and live:          # weighted turns: the arm furthest below its share goes next, while it has a frontier
        a = min(live, key=lambda a: ((sent[a] + 1) / arms[a], a))
        x = next(its[a], None)
        if x is None:
            live.discard(a)
        else:
            sent[a] += 1; out.append(("page", x[-1], 0, round(x[-3], 8), a, round(x[-2], 8)))
    if "R2" not in arms:                     # ring 1 used up: ring-2 pages before any list
        out += [("page", x[-1], 0, round(x[-3], 8), "R2", round(x[-2], 8)) for x in arm["R2"][:room - len(out)]]
    if sum(map(len, arm.values())) < lv["frontier_min"] and len(out) < room:
        lists = sorted(((round(n * min(1.0, 500 / max(1, st["supporters"].get(k) or 1)), 2), k) for k, n in st["holders"].items()
                        if n >= LIST_MIN_FANS and k not in st["listed"] and ("list", k, 0) not in tk), reverse=True)
        out += [("list", k, 0, r, "holders", 0.0) for r, k in lists[:room - len(out)]]
    if len(out) < room and lv["refresh_days"]:
        stale = sorted((p["first_at"], f) for f, p in st["paged"].items() if now - p["first_at"] > lv["refresh_days"] * DAY_MS and ("refresh", f, p["first_at"]) not in tk)
        out += [("refresh", f, at, round((now - at) / DAY_MS), "stale", 0.0) for at, f in stale[:room - len(out)]]
    if len(out) < room:  # the frontier is thin: depth takes the rest
        out += [("depth", f, k, r, f, round(key[1], 6)) for key, r, f, k in depth[n_depth:n_depth + room - len(out)]]
    return out[:room]


def job_of(st: dict, kind, key, page, lv=LEVERS) -> dict:
    j = {"priority": PRIORITY, "requester": REQUESTER}
    if kind == "list":
        return j | {"endpoint": "collectors", "params": {"tralbum_type": key[0], "tralbum_id": int(key[1:])}, "pages": 1}
    if kind == "depth":
        return j | {"endpoint": "collection_items", "params": {"fan_id": key, "older_than_token": st["paged"][key]["token"]}}
    if kind == "refresh":
        return j | {"endpoint": "collection_items", "params": {"fan_id": key}, "max_age_s": lv["refresh_days"] * 86_400 // 2}
    return j | {"endpoint": "collection_items", "params": {"fan_id": key}}


def api(path, body=None):
    req = urllib.request.Request(API + path, data=None if body is None else json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(req, timeout=60))


def main(dry: bool):
    os.makedirs(STATE, exist_ok=True)
    sp = os.path.join(STATE, "state.pkl")
    st = pickle.load(open(sp, "rb")) if os.path.exists(sp) else None
    while not os.path.exists(os.path.join(STATE, "STOP")):
        snap = max(glob.glob("/work/data/snapshots/crawl-*.db"), key=os.path.getmtime)
        if st is None or os.path.basename(snap) != st["snapshot"]:
            print(time.strftime("%H:%M"), "bootstrapping from", os.path.basename(snap), flush=True)
            st = bootstrap(snap, st)
        try:
            lv = LEVERS | (api("/api/policy") or {})
        except Exception as e:                 # an older service without levers: the defaults
            print("levers:", e, flush=True); lv = LEVERS
        mine = api(f"/api/jobs?requester={REQUESTER}&limit=20000")
        for j in mine:
            if j["state"] == "done" and j["id"] not in st["ingested"] and (j.get("done_at") or 0) > st["since"]:
                ingest_job(st, api(f"/api/jobs/{j['id']}")); st["ingested"].add(j["id"])
        waiting = sum(j["state"] in ("queued", "running") for j in mine)
        day = time.strftime("%Y-%m-%d")
        if st["day"] != day:
            st.update(day=day, today=0)
        room = max(0, min(lv["queue"] - waiting, DAILY - st["today"]))
        free_gb = shutil.disk_usage("/work/data").free / 2 ** 30
        if free_gb < MIN_FREE_GB:
            print(f"{time.strftime('%H:%M')} only {free_gb:.0f} GB free under data/: not queueing", flush=True); room = 0
        now = int(time.time() * 1000)
        picks = plan(st, 20 if dry else room, now, lv) if (room > 50 or dry) else []
        frontier = sum(n >= MIN_LISTS for n in st["appear"].values())
        r1 = sum(f not in st["paged"] for f in st["ring1"])
        print(f"{time.strftime('%H:%M')} paged {len(st['paged']):,}, ring 1 unpaged {r1:,}, ring 2 frontier {frontier:,}, waiting {waiting}, today {st['today']:,}; queueing {len(picks)}", flush=True)
        mix = Counter(k if k != "page" else par for k, _, _, _, par, _ in picks)
        if not dry:
            api("/api/policy/status", {"at": now, "paged": len(st["paged"]), "ring1Unpaged": r1, "frontier": frontier, "waiting": waiting, "queued": len(picks), "mix": mix, "levers": lv})
        if dry:
            for p in picks:
                print("  ", p)
            return
        if picks:
            api("/api/jobs", [job_of(st, k, key, pg, lv) for k, key, pg, *_ in picks])
            new = not os.path.exists(os.path.join(STATE, "log.csv"))
            with open(os.path.join(STATE, "log.csv"), "a", newline="") as fh:
                w = csv.writer(fh)
                if new:
                    w.writerow(["at", "kind", "key", "page", "reward", "rank", "parent", "hash", "snapshot", "frontier"])
                for rank, (k, key, pg, rew, parent, h) in enumerate(picks):
                    w.writerow([now, k, key, pg, rew, rank, parent, h, st["snapshot"], frontier])
            st["taken"] |= {(k, key, pg) for k, key, pg, *_ in picks}
            st["today"] += len(picks)
        pickle.dump(st, open(sp + ".tmp", "wb")); os.replace(sp + ".tmp", sp)
        time.sleep(300)
    print("STOP present: exiting")


def selfcheck():
    st = empty()
    st["paged"] = {4: {"pages": 1, "token": "t4", "more": True, "first_at": 10 ** 13, "deep_tokens": set()},
                   1: {"pages": 1, "token": "t1", "more": True, "first_at": 0, "deep_tokens": set()},
                   2: {"pages": 3, "token": "t2", "more": True, "first_at": 10 ** 13, "deep_tokens": set()},
                   3: {"pages": 1, "token": "t3", "more": False, "first_at": 10 ** 13, "deep_tokens": set()}}
    st["appear"] = Counter({10: 5, 11: 3, 12: 2, 13: 9, 22: 4}); st["ring1"] = Counter({20: 1, 21: 2, 22: 3, 23: 1, 24: 5, 25: 1, 1: 1, 4: 7})
    st["holders"] = Counter({"a1": 9, "a2": 2}); st["supporters"] = {"a1": 100}
    r1o = [o for o in plan(st, 14, 10 ** 13, LEVERS | {"arms": {"R1O": 1}}) if o[0] == "page"]
    assert [o[1] for o in r1o][:1] == [24] and [o[4] for o in r1o] == ["R1O"] * 6 + ["R2"] * 3 and [o[3] for o in r1o[:6]] == sorted([o[3] for o in r1o[:6]], reverse=True), r1o  # K8 default: whole ring-1 frame, most lists first
    out = plan(st, 14, 10 ** 13)
    kinds = [o[0] for o in out]
    pg = [(o[1], o[4], o[3]) for o in out if o[0] == "page"]
    by = {a: [f for f, arm, _ in pg if arm == a] for a in ("R1U", "R1O", "R2")}
    assert sorted(by["R1U"] + by["R1O"]) == [20, 21, 22, 23, 24, 25] and by["R1U"] and by["R1O"], pg   # 1 is paged; ring-1 arms disjoint
    assert by["R2"] == [13, 10, 11], pg                                          # reward order, 12 below MIN_LISTS, 22 is ring 1
    assert [r for f, arm, r in pg if arm == "R1O"] == sorted([r for f, arm, r in pg if arm == "R1O"], reverse=True), pg
    assert [r for f, arm, r in pg if arm == "R1U"] == sorted([r for f, arm, r in pg if arm == "R1U"]), pg
    assert sorted(arm for _, arm, _ in pg[:3]) == ["R1O", "R1U", "R2"], pg                # one turn each
    assert ("list", "a1", 0) in [o[:3] for o in out] and "a2" not in [o[1] for o in out], out   # thin frontier: lists refill
    assert ("refresh", 1, 0) in [o[:3] for o in out], out                       # stale first page
    # Depth (the person's call, 2026-10-19): a share of each cycle, fans most named on the person's items' buyer lists
    # first, read to DEPTH_MAX pages; 3 has no more pages.
    dp = [o for o in out if o[0] == "depth"]
    assert [o[1] for o in dp[:3]] == [4, 1, 2] and dp[0][3] == 7 and out[0][0] == "depth", out
    assert kinds.count("depth") == min(3, round(DEPTH_SHARE * 14)), out   # all three eligible fans, inside the share
    st["taken"] |= {o[:3] for o in out}
    assert not [o for o in plan(st, 10, 10 ** 13) if o[:3] in st["taken"]]      # never asks twice
    # Levers (the dashboard, 2026-10-26): arm weights set the share of page turns, 0 drops an arm; refresh 0 is off.
    st2 = empty(); st2["ring1"] = Counter({f: 1 for f in range(100, 160)}); st2["appear"] = Counter({f: 5 for f in range(200, 260)})
    mix = Counter(o[4] for o in plan(st2, 40, 0, LEVERS | {"arms": {"R1U": 0, "R1O": 3, "R2": 1}, "depth_share": 0}))
    assert mix == Counter({"R1O": 30, "R2": 10}), mix
    assert not [o for o in plan(st, 14, 10 ** 13, LEVERS | {"refresh_days": 0}) if o[0] == "refresh"]
    p = {"pages": 0, "token": None, "more": False, "first_at": 0, "deep_tokens": set()}
    ingest_page(p, False, True, "x", 100, 5); ingest_page(p, True, True, "y", 100, 6); ingest_page(p, True, True, "y", 100, 7); ingest_page(p, False, True, "z", 100, 8)
    assert p["pages"] == 2 and p["token"] == "y" and p["first_at"] == 8, p      # a repeat deep page and a refresh do not count
    print("self-check ok", kinds)


if __name__ == "__main__":
    selfcheck()
    if "--self-check" not in sys.argv:
        main("--dry-run" in sys.argv)
