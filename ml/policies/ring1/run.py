# Frozen 2026-12-02 (spec 024): not run. The planner that runs is server/planner.mjs, ported from this file function for
# function; this one is kept as the reference the research's replays build on (ml/research/r3/synthesis/make_plan.py) and
# for parity.py, which proves the two make the same picks.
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
- **details** (the person, 2026-11-24; ARMS "D"): one release-details call (date, tags, tracks) for each album DETAILS_MIN paged fans
  hold, most held first, in turns with the pages: what a model that reads releases would learn from.
- **depth**: the next page of a paged fan whose last page said more; reward = how many of the person's items' buyer
  lists name the fan (most first), at most DEPTH_MAX pages a fan, DEPTH_SHARE of each cycle.
- **list**: only while the three page frontiers together have fewer than FRONTIER_MIN fans: v0's reward (graph fans
  holding the release x the share of its buyers one call sees). A list is a frontier source only: its memberships must
  not enter a training graph. shortcut: the person's own lists past their first two pages would extend ring 1 further;
  add them when ring 1 runs out.
- **refresh** (2026-11-20, ml/research/lead/slope/notes.md): right after the depth share and before any new fan, the
  first pages expected to miss REFRESH_MIN or more purchases (the fan's purchases a day on that page x days since it was
  read, at least REFRESH_DAYS), most first. Bandcamp shows a fan's newest 100, so a page drifts; deeper pages never change
  and are never refreshed; lists are only a frontier source and are never refreshed. Until then refresh came after the
  frontier and never ran: 44% of first pages were over 30 days old and none had been read again.

Contract (BRIEF.md): ml/bin/py policies/ring1/run.py [--dry-run | --self-check]. State in ml/data/policies/ring1/
(state.pkl, log.csv), STOP there stops it cleanly; at most QUEUE of its jobs waiting, priority PRIORITY, requester
bg-ring1; DAILY calls a day; it stops queueing while less than MIN_FREE_GB is free on the data disk. Every pick is logged
with its kind, reward, rank, hash and parent.

The state file is all it knows (spec 006 slice E, the person's call, 2026-11-19): the Mac lets go of answer bodies the server
holds, so nothing here reads one after the seed. A state file from before this (no "members") is seeded once, from the newest
snapshot, by the full scan below (about 30 minutes, while the bodies exist); from then on every stored answer, whoever asked
for it, is taken in through the crawl service in id order (GET /api/answers after `last_id`). A snapshot whose bodies are gone
cannot seed it: yesterday's state is kept beside it as state.prev.pkl, and nothing else holds what it has learned.
"""
from __future__ import annotations
import csv, glob, hashlib, json, os, pickle, shutil, sqlite3, sys, time, urllib.error, urllib.request
from array import array
from collections import Counter
from email.utils import parsedate_to_datetime
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
from lib.body import connect as body_connect   # bodies are stored deflated (ml/AFTER-R3.md)

NAME = "ring1"
STATE = os.environ.get("BP_POLICY_STATE", f"/work/data/policies/{NAME}")
API = os.environ.get("BANDPASS_API", "http://host.docker.internal:8787")
REQUESTER = f"bg-{NAME}"
PRIORITY = -1          # below every research, synthesis and person job (the lead's choice for v0, kept)
BATCH = 200            # answers a request when taking in what the service stored
QUEUE = 1_000          # its own jobs waiting at most: more than a five-minute cycle drains (the lead, 2026-10-19)
DAILY = 10 ** 9         # no daily cap (the person's call, 2026-10-19): the crawl service's rate is the only brake
MIN_FREE_GB = 40       # stop queueing below this much free disk under data/ (crawl.db and its snapshots share it)
MIN_LISTS = 1          # a new fan needs this many held lists naming them, most named first (the person, 2026-11-24; was 3: that frontier ran out)
DETAILS_MIN = 10       # an album this many paged fans hold gets one details call (release date, tags): 5% of albums had a date, 0.14% tags (the person, 2026-11-24)
# Depth, the person's call (2026-10-19): a quarter of each cycle goes to reading fans' whole collections, the fans most
# named on the person's items' buyer lists first. Their first page hides the older purchases the person shares (minim:
# one page read, on 108 held buyer lists). Offline it tied fan-out (H3, true depth +0.05 [-0.18, +0.29]); this is for the
# person's graph and the Local model, not the ring-1 ranking test.
DEPTH_SHARE = 0.25
ARMS = ("R1U", "R1O", "R2", "D")   # D: the details arm (2026-11-24). The fans' arms: K9 switched on (the person's call, 2026-10-19), from K8's default ("R1O",). K9's test is ("R1U", "R1O", "R2"): equal turns, arm logged as `parent`
DEPTH_MAX = 10         # pages a fan at most (1,000 purchases; the person set it on the dashboard and made it the default, 2026-11-20)
FRONTIER_MIN = 2_000   # below this many eligible new fans, lists refill the frontier
LIST_MIN_FANS = 5      # a release needs this many graph fans before its list is worth a call
REFRESH_DAYS = 30      # the person, 2026-11-20, from the dashboard (was 90): a first page is not refreshed younger than this
# A first page is refreshed, ahead of new fans, once it is expected to miss this many purchases. Not a yield comparison with
# new fans (a ring-2 page brings 55, 2.4 of them recent): a floor on what a call is worth (ml/research/lead/slope/notes.md, Live). shortcut: a fan with no purchase in the year
# before their page has rate 0 and is never refreshed, so a returning one is missed; give rate-0 fans a yearly turn if
# forward evals show returners matter.
REFRESH_MIN = 4
# The depth sample (D4a, the person, 2026-12-01; ml/research/v2-models/d4a-depth-sample.md): whole histories for a uniform 3%
# of read fans, to test whether a model that reads order wants old purchases. A fan is in it by a hash of the id alone,
# whatever they hold; lowest hash first, a page a cycle, to SAMPLE_PAGES pages (3,000 purchases: the person's cap). In a full
# cycle its picks take the place of the last ones, so the day's total does not change; with an empty frontier they are added.
SAMPLE_FRAC = 0.03
SAMPLE_PAGES = 30
SAMPLE_CYCLE = 8       # picks a cycle, so a day's 1,000 are asked whatever the cycles' length
SAMPLE_DAY = 1_000     # picks a day; the lever `sample_day`, 0 turns the sample off
# The defaults above; the dashboard's levers (GET /api/policy, 2026-10-26) override them each cycle. An arm's weight is its
# share of page turns (equal weights are K9's test), 0 drops it; refresh_days 0 turns refresh off.
LEVERS = {"arms": dict.fromkeys(ARMS, 1), "depth_share": DEPTH_SHARE, "depth_max": DEPTH_MAX, "frontier_min": FRONTIER_MIN,
          "refresh_days": REFRESH_DAYS, "queue": QUEUE, "sample_day": SAMPLE_DAY}
DAY_MS = 86_400_000
hv = lambda *a: int(hashlib.md5(":".join(map(str, (NAME,) + a)).encode()).hexdigest()[:12], 16) / 16 ** 12


def empty():
    return {"snapshot": "", "since": 0, "paged": {}, "appear": Counter(), "ring1": Counter(), "own": set(), "listed": set(), "holders": Counter(), "supporters": {},
            "taken": set(), "ingested": set(), "day": "", "today": 0, "members": {}, "last_id": 0,
            "bands": {}, "detailed": set()}     # albums waiting for their details call -> the band it needs; items whose details were answered


def bootstrap(snap: str, old: dict | None, own: set | None = None, upto: int | None = None) -> dict:
    """The state from a snapshot's bodies, once (the seed): paged fans and their last page, who is on which buyer list,
    list appearances of unpaged fans, list holders. `upto` stops at an answer id (the self-check and the rehearsal)."""
    st = empty()
    if old:
        st.update(taken=old["taken"], ingested=old["ingested"], day=old["day"], today=old["today"])
    # shortcut: four SQL passes over the snapshot take about 30 minutes on the Docker bind mount, during which the queue
    # drains; it runs once.
    db = body_connect(snap)
    if db.execute("select 1 from responses where length(body) = 0 limit 1").fetchone():
        raise SystemExit(f"{os.path.basename(snap)} has answers whose bodies are gone: the state cannot be seeded from it")
    upto = db.execute("select coalesce(max(id), 0) from responses").fetchone()[0] if upto is None else upto
    q = f"""select json_extract(params,'$.fan_id'), json_extract(params,'$.older_than_token') is not null, json_extract(unz(body),'$.more_available'),
                  json_extract(unz(body),'$.items[#-1].token'), json_array_length(unz(body),'$.items'), fetched_at
           from responses where endpoint='collection_items' and outcome='ok' and id <= {upto:d} order by id"""
    for fan, deep, more, tok, n, at in db.execute(q):
        p = st["paged"].setdefault(int(fan), {"pages": 0, "token": None, "more": False, "first_at": 0, "deep_tokens": set()})
        ingest_page(p, bool(deep), bool(more), tok, n or 0, at)
    rows = db.execute(f"""select json_extract(j.value,'$.tralbum_type')||json_extract(j.value,'$.tralbum_id'), count(distinct json_extract(r.params,'$.fan_id')),
                                max(json_extract(j.value,'$.also_collected_count'))
                         from responses r, json_each(unz(r.body),'$.items') j where r.endpoint='collection_items' and r.outcome='ok' and r.id <= {upto:d} group by 1""").fetchall()
    st["holders"] = Counter({k: n for k, n, _ in rows}); st["supporters"] = {k: a for k, _, a in rows}
    st["own"] = own_keys() if own is None else own
    members = {}                                         # list key -> the fans it names, each once however often it was read
    for path in ("$.thumbs", "$.results"):
        for key, fan in db.execute(f"""select json_extract(r.params,'$.tralbum_type')||json_extract(r.params,'$.tralbum_id'), json_extract(t.value,'$.fan_id')
                                       from responses r, json_each(unz(r.body),'{path}') t where r.endpoint='collectors' and r.outcome='ok' and r.id <= {upto:d} order by r.id"""):
            members.setdefault(key, {})[int(fan)] = None   # a dict keeps the order they were read in
    st["members"] = {k: array("q", m) for k, m in members.items()}
    st["listed"] = set(members)
    st["appear"] = Counter(f for m in members.values() for f in m if f not in st["paged"])
    st["ring1"] = ring1_of(st)
    st["since"] = db.execute(f"select max(fetched_at) from responses where id <= {upto:d}").fetchone()[0] or 0
    st["last_id"] = upto
    st["snapshot"] = os.path.basename(snap)
    return st


def ring1_of(st: dict) -> Counter:
    """fan -> how many buyer lists of the person's items name them."""
    return Counter(f for k in st["own"] for f in st["members"].get(k, ()))


def new_own(st: dict, own: set):
    """The person's items as their newest export has them, with what their own pages added since (the export is made by
    hand; the pages arrive daily); ring 1 again from the held lists when they changed."""
    own = own | st.get("mine", set())
    if own != st["own"]:
        st["own"] = own; st["ring1"] = ring1_of(st)


def own_keys() -> set:
    """The person's owned and wishlisted keys, from their newest export."""
    return own_of(export())


def export():
    sys.path.insert(0, "/work")
    from lib.bpdata import load_export
    return load_export()


def own_of(x) -> set:
    return set(x.owned.key) | set(x.wished)


def ingest_page(p: dict, deep: bool, more: bool, tok, n: int, at: int) -> bool:
    """Whether the page was new to the fan's depth."""
    if deep:
        if tok in p["deep_tokens"]:
            return False
        p["deep_tokens"].add(tok)
    else:
        p["first_at"] = max(p["first_at"], at)
        if p["pages"]:              # a refreshed first page does not reset the depth already read
            return False
    p["pages"] += 1
    p["token"], p["more"] = (tok, more and n > 0)
    return True


def rate_of(items: list, at: int, more: bool) -> float | None:
    """Purchases a day on a first page: over the year before it was read, or over the span a full page covers (a page shows
    the newest 100). Tested against the next 30 days on 215,629 pages: calibrated within 20%, the top 40% of fans by rate
    made 83% of the purchases (ml/research/lead/slope/notes.md)."""
    ages = []
    for it in items:
        try:
            ages.append((at - parsedate_to_datetime(it["purchased"]).timestamp() * 1000) / DAY_MS)
        except (KeyError, TypeError, ValueError):
            pass
    if not ages:
        return None
    w = max(1.0, min(365.0, max(ages))) if more else 365.0
    return sum(a <= w for a in ages) / w


def seed_rates(st: dict, read):
    """Once: fans read before rates were kept (2026-11-20), off their stored first pages, read again through `read`
    (answers after an id, oldest first). Release v18 gave the fans it held theirs; the Mac builds no release since."""
    after = 0
    need = {f for f, p in st["paged"].items() if "rate" not in p}
    while need and (rows := read(after)):
        after = rows[-1]["id"]
        for a in rows:
            f = a["params"].get("fan_id")
            if f in need and a["endpoint"] == "collection_items" and "older_than_token" not in a["params"] and isinstance(a.get("body"), dict) \
                    and (r := rate_of(a["body"].get("items") or [], a["fetched_at"], bool(a["body"].get("more_available")))) is not None:
                st["paged"][f]["rate"] = r; need.discard(f)


def seed_details(st: dict, detailed, bands):
    """Once (2026-11-24): the items whose details are held, and the albums' bands as release v18 knew them; the rest come off
    the pages as they land."""
    st["detailed"] = set(detailed)
    st["bands"] = {k: b for k, b in bands if st["holders"][k] >= DETAILS_MIN and k not in st["detailed"]}


def unask(st: dict, waiting: set):
    """Page, refresh, details and deeper-page picks whose job failed (neither waiting nor answered) may be asked again: once a day, at the rollover.
    The Mac's sleep fails a few jobs a night (121 lost by 2026-11-23)."""
    P = st["paged"]
    st["taken"] -= {(k, f, x) for k, f, x in st["taken"]
                    if f not in waiting and (k == "page" and f not in P or k == "refresh" and f in P and P[f]["first_at"] == x or k == "details" and f not in st["detailed"]
                                             or k == "depth" and f in P and P[f]["pages"] == x)}


def ingest(st: dict, a: dict) -> bool:
    """One stored answer (GET /api/answers: id, endpoint, params, fetched_at, outcome, body), whoever asked for it, into the
    state; in id order. False when it was a page or a list whose body is gone or unreadable: nothing was learned from it."""
    st["last_id"] = a["id"]
    body, prm = a.get("body"), a["params"]
    # The person's own collection and wishlist pages (the crawl reads them daily, spec 006 AC-21) add to their items as they
    # land, so ring 1 follows what they bought or wishlisted since their last export (the person, 2026-11-20).
    if a.get("outcome") == "ok" and a["endpoint"] in ("collection_items", "wishlist_items") and isinstance(body, dict) and st.get("person") and str(prm.get("fan_id")) == str(st["person"]):
        keys = {f"{it.get('tralbum_type')}{it.get('tralbum_id')}" for it in body.get("items") or [] if it.get("tralbum_id")}
        st.setdefault("mine", set()).update(keys)
        for k in keys - st["own"]:
            st["own"].add(k)
            for f in st["members"].get(k, ()):
                st["ring1"][f] += 1
    if a["endpoint"] == "tralbum_details" and a.get("outcome") in ("ok", "client"):   # a 404 is an answer too
        k = f"{prm['tralbum_type']}{prm['tralbum_id']}"
        st["detailed"].add(k); st["bands"].pop(k, None)
    if a.get("outcome") != "ok" or a["endpoint"] not in ("collection_items", "collectors"):
        return True
    if not isinstance(body, dict):
        return False
    if a["endpoint"] == "collection_items":
        f = int(prm["fan_id"]); items = body.get("items") or []
        p = st["paged"].setdefault(f, {"pages": 0, "token": None, "more": False, "first_at": 0, "deep_tokens": set()})
        counted = ingest_page(p, "older_than_token" in prm, bool(body.get("more_available")), items[-1].get("token") if items else None, len(items), a.get("fetched_at", 0))
        if "older_than_token" not in prm and (r := rate_of(items, a.get("fetched_at", 0), bool(body.get("more_available")))) is not None:
            p["rate"] = r
        st["appear"].pop(f, None)
        for it in items:
            k = f"{it.get('tralbum_type')}{it.get('tralbum_id')}"
            # shortcut: a holder is counted once a page that was new, so items a refreshed first page adds are missed (the
            # scan counted distinct fans); holders only rank the lists that refill a thin frontier.
            if counted:
                st["holders"][k] += 1
            if it.get("tralbum_type") == "a" and it.get("band_id") and st["holders"][k] >= DETAILS_MIN and k not in st["detailed"]:
                st["bands"][k] = int(it["band_id"])
            st["supporters"][k] = max(st["supporters"].get(k) or 0, it.get("also_collected_count") or 0)
    else:
        k = f"{prm['tralbum_type']}{prm['tralbum_id']}"
        st["listed"].add(k)
        for t in (body.get("thumbs") or []) + (body.get("results") or []):
            f = t.get("fan_id")
            if not f or f in st["members"].get(k, ()):
                continue
            st["members"].setdefault(k, array("q")).append(f)
            if f not in st["paged"]:
                st["appear"][f] += 1
            if k in st["own"]:
                st["ring1"][f] += 1
    return True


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
    fans = sum(map(len, arm.values()))
    arm["D"] = sorted((-st["holders"][k], k, st["holders"][k], 0.0, k) for k in st["bands"] if ("details", k, 0) not in tk)
    # (sort key, reward, fan, next page): most of the person's items' buyer lists naming the fan first, then a hash.
    depth = sorted(((-st["ring1"].get(f, 0), hv("depth", f, p["pages"])), st["ring1"].get(f, 0), f, p["pages"]) for f, p in st["paged"].items()
                   if p["more"] and p["token"] and p["pages"] < lv["depth_max"] and ("depth", f, p["pages"]) not in tk)
    n_depth = min(len(depth), round(lv["depth_share"] * room))
    out = [("depth", f, k, r, f, round(key[1], 6)) for key, r, f, k in depth[:n_depth]]
    if lv["refresh_days"]:                   # refresh by expected new purchases (rate x days since read, a page holds 100), most first
        due = sorted((-min(100, (p.get("rate") or 0) * (now - p["first_at"]) / DAY_MS), f, p["first_at"]) for f, p in st["paged"].items()
                     if now - p["first_at"] > lv["refresh_days"] * DAY_MS and ("refresh", f, p["first_at"]) not in tk)
        out += [("refresh", f, at, round(-e), "due", 0.0) for e, f, at in due[:room - len(out)] if -e >= REFRESH_MIN]
    its, live, sent = {a: iter(arm[a]) for a in arms}, set(arms), Counter()
    while len(out) < room and live:          # weighted turns: the arm furthest below its share goes next, while it has a frontier
        a = min(live, key=lambda a: ((sent[a] + 1) / arms[a], a))
        x = next(its[a], None)
        if x is None:
            live.discard(a)
        else:
            sent[a] += 1; out.append(("details" if a == "D" else "page", x[-1], 0, round(x[-3], 8), a, round(x[-2], 8)))
    if "R2" not in arms:                     # ring 1 used up: ring-2 pages before any list
        out += [("page", x[-1], 0, round(x[-3], 8), "R2", round(x[-2], 8)) for x in arm["R2"][:room - len(out)]]
    if fans < lv["frontier_min"] and len(out) < room:
        lists = sorted(((round(n * min(1.0, 500 / max(1, st["supporters"].get(k) or 1)), 2), k) for k, n in st["holders"].items()
                        if n >= LIST_MIN_FANS and k not in st["listed"] and ("list", k, 0) not in tk), reverse=True)
        out += [("list", k, 0, r, "holders", 0.0) for r, k in lists[:room - len(out)]]
    if len(out) < room and lv["depth_share"]:  # the frontier is thin: depth takes the rest, unless it is off
        out += [("depth", f, k, r, f, round(key[1], 6)) for key, r, f, k in depth[n_depth:n_depth + room - len(out)]]
    out = out[:room]
    asked = tk | {o[:3] for o in out}        # a page the old depth already asks for this cycle is not asked twice
    smp = sorted((h, f, p["pages"]) for f, p in st["paged"].items() if p["more"] and p["token"] and p["pages"] < SAMPLE_PAGES
                 and (h := hv("sample", f)) < SAMPLE_FRAC and ("depth", f, p["pages"]) not in asked)
    n = max(0, min(len(smp), SAMPLE_CYCLE, room, lv["sample_day"] - st.get("sampled", 0)))
    return [("depth", f, k, 0, "S", round(h, 6)) for h, f, k in smp[:n]] + out[:room - n]


def job_of(st: dict, kind, key, page, lv=LEVERS) -> dict:
    j = {"priority": PRIORITY, "requester": REQUESTER}
    if kind == "list":
        return j | {"endpoint": "collectors", "params": {"tralbum_type": key[0], "tralbum_id": int(key[1:])}, "pages": 1}
    if kind == "details":                     # one already held, whatever its age, is reused without a call
        return j | {"endpoint": "tralbum_details", "params": {"band_id": st["bands"][key], "tralbum_type": key[0], "tralbum_id": int(key[1:])}, "max_age_s": 10 * 365 * 86_400}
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
    save = lambda: (pickle.dump(st, open(sp + ".tmp", "wb")), os.replace(sp + ".tmp", sp))
    if st is None or "members" not in st:      # once: the seed, from the newest snapshot while its bodies exist
        snap = max(glob.glob("/work/data/snapshots/crawl-*.db"), key=os.path.getmtime)
        print(time.strftime("%H:%M"), "seeding the state from", os.path.basename(snap), flush=True)
        st = bootstrap(snap, st)
        if not dry:
            save()
    if not st.get("person"):                   # a state from before 2026-11-20: whose own pages add to their items
        x = export(); st["person"] = x.fan_id; new_own(st, own_of(x))
    if not st.get("rates_seeded"):            # 436,657: the last answer release v18 held
        seed_rates(st, lambda after: api(f"/api/answers?after={max(after, 436_657)}&limit={BATCH}")); st["rates_seeded"] = True
    if "bands" not in st:                      # a state from before the details arm
        import pandas as pd
        db = sqlite3.connect(f"file:{max(glob.glob('/work/data/snapshots/crawl-*.db'), key=os.path.getmtime)}?mode=ro", uri=True)
        held = [json.loads(p) for p, in db.execute("select params from responses where endpoint = 'tralbum_details' and outcome in ('ok', 'client')")]
        rel = pd.read_parquet("/work/data/dataset/v18/tables/releases.parquet", columns=["item_type", "item_id", "band_id"], filters=[("item_type", "==", "a")]).dropna()
        seed_details(st, (f"{p['tralbum_type']}{p['tralbum_id']}" for p in held), ((f"a{i}", int(b)) for i, b in zip(rel.item_id, rel.band_id)))
        print(f"{len(st['detailed']):,} items have their details; {len(st['bands']):,} albums wait for theirs", flush=True)
    while not os.path.exists(os.path.join(STATE, "STOP")):
        try:
            lv = LEVERS | (api("/api/policy") or {})
        except Exception as e:                 # an older service without levers: the defaults
            print("levers:", e, flush=True); lv = LEVERS
        took = lost = 0
        try:
            while True:                        # every answer stored since the last one taken in, whoever asked for it
                rows = api(f"/api/answers?after={st['last_id']}&limit={BATCH}")
                took += len(rows); lost += sum(not ingest(st, a) for a in rows)
                if len(rows) < BATCH:
                    break
                if not dry and took % (50 * BATCH) == 0:   # a long catch-up (after the seed) keeps what it has taken in
                    save()
        except urllib.error.HTTPError as e:    # a crawl service from before the route: plan from what is known until it restarts
            if e.code != 404:
                raise
            print("the crawl service has no /api/answers: restart it (ml/crawler/server.mjs); nothing new was taken in", flush=True)
        if lost:
            print(f"{lost} answers had no body here: nothing was learned from them", flush=True)
        mine = api(f"/api/jobs?requester={REQUESTER}&limit=20000")
        waiting = sum(j["state"] in ("queued", "running") for j in mine)
        day = time.strftime("%Y-%m-%d")
        if st["day"] != day:
            if not dry and os.path.exists(sp):
                shutil.copyfile(sp, os.path.join(STATE, "state.prev.pkl"))   # nothing else holds what the planner has learned
            x = export(); st["person"] = x.fan_id
            new_own(st, own_of(x))
            prms = [json.loads(j["params"]) for j in mine if j["state"] in ("queued", "running")]
            unask(st, {q.get("fan_id") or f"{q.get('tralbum_type')}{q.get('tralbum_id')}" for q in prms})
            st.update(day=day, today=0, sampled=0)
        room = max(0, min(lv["queue"] - waiting, DAILY - st["today"]))
        free_gb = shutil.disk_usage("/work/data").free / 2 ** 30
        if free_gb < MIN_FREE_GB:
            print(f"{time.strftime('%H:%M')} only {free_gb:.0f} GB free under data/: not queueing", flush=True); room = 0
        now = int(time.time() * 1000)
        picks = plan(st, 20 if dry else room, now, lv) if (room > 50 or dry) else []
        frontier = sum(n >= MIN_LISTS for n in st["appear"].values())
        r1 = sum(f not in st["paged"] for f in st["ring1"])
        print(f"{time.strftime('%H:%M')} took in {took:,}, paged {len(st['paged']):,}, ring 1 unpaged {r1:,}, ring 2 frontier {frontier:,}, albums without details {len(st['bands']):,}, waiting {waiting}, today {st['today']:,}; queueing {len(picks)}", flush=True)
        mix = Counter(k if k != "page" else par for k, _, _, _, par, _ in picks)
        if not dry:
            api("/api/policy/status", {"at": now, "paged": len(st["paged"]), "ring1Unpaged": r1, "frontier": frontier, "details": len(st["bands"]), "waiting": waiting, "queued": len(picks), "mix": mix, "levers": lv})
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
            st["sampled"] = st.get("sampled", 0) + sum(par == "S" for *_, par, _ in picks)
        save()
        time.sleep(300)
    print("STOP present: exiting")


def selfcheck():
    st = empty()
    st["paged"] = {4: {"pages": 1, "token": "t4", "more": True, "first_at": 10 ** 13, "deep_tokens": set()},
                   1: {"pages": 1, "token": "t1", "more": True, "first_at": 0, "deep_tokens": set(), "rate": 0.1},
                   2: {"pages": 3, "token": "t2", "more": True, "first_at": 10 ** 13, "deep_tokens": set()},
                   3: {"pages": 1, "token": "t3", "more": False, "first_at": 10 ** 13, "deep_tokens": set()}}
    st["appear"] = Counter({10: 5, 11: 3, 12: 2, 13: 9, 22: 4}); st["ring1"] = Counter({20: 1, 21: 2, 22: 3, 23: 1, 24: 5, 25: 1, 1: 1, 4: 7})
    st["holders"] = Counter({"a1": 9, "a2": 2}); st["supporters"] = {"a1": 100}
    r1o = [o for o in plan(st, 14, 10 ** 13, LEVERS | {"arms": {"R1O": 1}}) if o[0] == "page"]
    assert [o[1] for o in r1o][:1] == [24] and [o[4] for o in r1o] == ["R1O"] * 6 + ["R2"] * 4 and [o[3] for o in r1o[:6]] == sorted([o[3] for o in r1o[:6]], reverse=True), r1o  # K8 default: whole ring-1 frame, most lists first
    out = plan(st, 16, 10 ** 13)
    kinds = [o[0] for o in out]
    pg = [(o[1], o[4], o[3]) for o in out if o[0] == "page"]
    by = {a: [f for f, arm, _ in pg if arm == a] for a in ("R1U", "R1O", "R2")}
    assert sorted(by["R1U"] + by["R1O"]) == [20, 21, 22, 23, 24, 25] and by["R1U"] and by["R1O"], pg   # 1 is paged; ring-1 arms disjoint
    assert by["R2"] == [13, 10, 11, 12], pg                                      # reward order, down to MIN_LISTS; 22 is ring 1
    assert [r for f, arm, r in pg if arm == "R1O"] == sorted([r for f, arm, r in pg if arm == "R1O"], reverse=True), pg
    assert [r for f, arm, r in pg if arm == "R1U"] == sorted([r for f, arm, r in pg if arm == "R1U"]), pg
    assert sorted(arm for _, arm, _ in pg[:3]) == ["R1O", "R1U", "R2"], pg                # one turn each
    assert ("list", "a1", 0) in [o[:3] for o in out] and "a2" not in [o[1] for o in out], out   # thin frontier: lists refill
    assert ("refresh", 1, 0) in [o[:3] for o in out], out                       # stale first page
    # Depth (the person's call, 2026-10-19): a share of each cycle, fans most named on the person's items' buyer lists
    # first, read to DEPTH_MAX pages; 3 has no more pages.
    dp = [o for o in out if o[0] == "depth"]
    assert [o[1] for o in dp[:3]] == [4, 1, 2] and dp[0][3] == 7 and out[0][0] == "depth", out
    assert kinds.count("depth") == min(3, round(DEPTH_SHARE * 16)), out   # all three eligible fans, inside the share
    st["taken"] |= {o[:3] for o in out}
    assert not [o for o in plan(st, 10, 10 ** 13) if o[:3] in st["taken"]]      # never asks twice
    # Levers (the dashboard, 2026-10-26): arm weights set the share of page turns, 0 drops an arm; refresh 0 is off.
    st2 = empty(); st2["ring1"] = Counter({f: 1 for f in range(100, 160)}); st2["appear"] = Counter({f: 5 for f in range(200, 260)})
    mix = Counter(o[4] for o in plan(st2, 40, 0, LEVERS | {"arms": {"R1U": 0, "R1O": 3, "R2": 1}, "depth_share": 0}))
    assert mix == Counter({"R1O": 30, "R2": 10}), mix
    assert not [o for o in plan(st, 14, 10 ** 13, LEVERS | {"refresh_days": 0}) if o[0] == "refresh"]
    # Refresh by expected yield (2026-11-20): a fan buying `rate` a day whose first page is `age` days old has about
    # rate x age purchases it does not show. At REFRESH_MIN or more it is refreshed before any new fan, most first; a fan
    # with no rate (never measured) or read within refresh_days is not.
    st4 = empty(); st4["appear"] = Counter({f: 5 for f in range(200, 210)})
    pg4 = lambda at, r: {"pages": 1, "token": "t", "more": False, "first_at": at, "deep_tokens": set()} | ({} if r is None else {"rate": r})
    st4["paged"] = {1: pg4(0, 0.2), 2: pg4(0, 0.5), 3: pg4(0, 0.01), 4: pg4(0, None), 5: pg4(90 * DAY_MS, 5.0)}
    out4 = plan(st4, 8, 100 * DAY_MS, LEVERS | {"depth_share": 0})
    assert [o[:2] for o in out4[:2]] == [("refresh", 2), ("refresh", 1)] and out4[0][3] == 50, out4
    assert [o[0] for o in out4[2:]] == ["page"] * 6, out4
    # The rate is read off each first page: purchases in the year before it was read, or over the span a full page covers.
    gmt = lambda days: time.strftime("%d %b %Y %H:%M:%S GMT", time.gmtime(10 ** 9 - days * 86_400))
    st5 = empty()
    ingest(st5, {"id": 1, "endpoint": "collection_items", "params": {"fan_id": 8}, "fetched_at": 10 ** 12, "outcome": "ok",
                 "body": {"items": [{"tralbum_type": "a", "tralbum_id": i, "purchased": gmt(d)} for i, d in ((1, 10), (2, 100), (3, 400))], "more_available": False}})
    ingest(st5, {"id": 2, "endpoint": "collection_items", "params": {"fan_id": 9}, "fetched_at": 10 ** 12, "outcome": "ok",
                 "body": {"items": [{"tralbum_type": "a", "tralbum_id": i, "purchased": gmt(i)} for i in range(1, 51)], "more_available": True}})
    assert abs(st5["paged"][8]["rate"] - 2 / 365) < 1e-9 and abs(st5["paged"][9]["rate"] - 1.0) < 1e-9, st5["paged"]
    # Fans read before rates were kept (2026-11-20): theirs off their stored first pages, read again; nothing else changes.
    old5 = [{"id": i, "endpoint": "collection_items", "params": {"fan_id": f} | extra, "fetched_at": 10 ** 12, "outcome": "ok", "body": body} for i, f, extra, body in (
        (1, 5, {}, {"items": [{"purchased": gmt(10)}, {"purchased": gmt(400)}], "more_available": False}), (2, 6, {"older_than_token": "t"}, {"items": [{"purchased": gmt(1)}]}),
        (3, 8, {}, {"items": [{"purchased": gmt(1)}]}), (4, 7, {}, None), (5, 99, {}, {"items": [{"purchased": gmt(1)}]}))]
    st6 = empty(); st6["paged"] = {5: pg4(10 ** 12, None), 6: pg4(10 ** 12, None), 7: pg4(10 ** 12, None), 8: pg4(10 ** 12, 0.3)}
    seed_rates(st6, lambda after: [a for a in old5 if a["id"] > after][:2])
    assert {f: q.get("rate") for f, q in st6["paged"].items()} == {5: 1 / 365, 6: None, 7: None, 8: 0.3}, st6["paged"]
    assert st6["last_id"] == 0, st6
    # A job that failed (the Mac asleep, 2026-11-22) is asked again the next day; one still waiting, or answered, is not.
    st7 = empty(); st7["paged"] = {1: pg4(50, 0.2), 2: pg4(60, 0.2), 3: pg4(70, 0.2)}
    st7["taken"] = {("page", 10, 0), ("page", 11, 0), ("page", 1, 0), ("refresh", 1, 50), ("refresh", 2, 50), ("refresh", 3, 70), ("list", "a1", 0)}
    unask(st7, {11, 3})
    assert st7["taken"] == {("page", 11, 0), ("page", 1, 0), ("refresh", 2, 50), ("refresh", 3, 70), ("list", "a1", 0)}, st7["taken"]
    # Depth at 0 is off: an empty frontier leaves room unused, it does not read deeper pages.
    st8 = empty(); st8["paged"] = {1: {"pages": 1, "token": "t", "more": True, "first_at": 10 ** 13, "deep_tokens": set()}}
    assert plan(st8, 5, 10 ** 13, LEVERS | {"depth_share": 0}) == [] and len(plan(st8, 5, 10 ** 13)) == 1
    # The depth sample (D4a, the person, 2026-12-01): 3% of read fans by a hash of the id alone, lowest hash first, a page a
    # cycle up to 30 pages (3,000 purchases), eight picks a cycle and 1,000 a day. In a full cycle they take the place of
    # the last picks (the day's total does not change); with an empty frontier they are added.
    sf = [f for f in range(1, 4_000) if hv("sample", f) < 0.03][:12]; out_of = next(f for f in range(1, 4_000) if hv("sample", f) >= 0.03)
    deep = lambda pages, more=True: {"pages": pages, "token": "t", "more": more, "first_at": 10 ** 13, "deep_tokens": set()}
    stS = empty(); stS["appear"] = Counter({f: 5 for f in range(5_000, 5_100)})
    stS["paged"] = {sf[0]: deep(1), sf[1]: deep(29), sf[2]: deep(30), sf[3]: deep(1, more=False), out_of: deep(1)} | {f: deep(2) for f in sf[4:]}
    lvS = LEVERS | {"depth_share": 0, "frontier_min": 0}
    want = sorted((hv("sample", f), f) for f in [sf[0], sf[1]] + sf[4:])[:8]
    outS = plan(stS, 60, 10 ** 13, lvS); smp = [o for o in outS if o[4] == "S"]
    assert [(o[0], o[1], o[2]) for o in smp] == [("depth", f, stS["paged"][f]["pages"]) for _, f in want], smp   # not the fan at 30 pages, the one with no more, or one outside the sample
    assert len(outS) == 60 and outS[:8] == smp and [o[0] for o in outS[8:]] == ["page"] * 52, outS          # a full cycle stays its size
    assert [o[4] for o in plan(stS | {"appear": Counter()}, 60, 10 ** 13, lvS)] == ["S"] * 8                  # an empty frontier: the sample alone
    assert len([o for o in plan(stS | {"sampled": 997}, 60, 10 ** 13, lvS) if o[4] == "S"]) == 3             # 1,000 a day
    assert not [o for o in plan(stS, 60, 10 ** 13, lvS | {"sample_day": 0}) if o[4] == "S"]                  # the lever at 0 turns it off
    stS["taken"] |= {o[:3] for o in smp}
    again = [o[1] for o in plan(stS, 60, 10 ** 13, lvS) if o[4] == "S"]
    assert again and not set(again) & {o[1] for o in smp}, again                                             # a page asked is not asked twice
    # A sample page whose job failed is asked again the next day; one answered (the fan has moved a page on) or waiting is not.
    a, b, c = want[0][1], want[1][1], want[2][1]
    stS["paged"][b]["pages"] += 1
    unask(stS, {c})
    assert ("depth", a, stS["paged"][a]["pages"]) not in stS["taken"] and {o[:3] for o in smp if o[1] in (b, c)} <= stS["taken"], stS["taken"]
    # The way to a million answers (the person, 2026-11-24): fans on one or two lists too, the most named first, taking turns
    # with the details (release date, tags) of albums DETAILS_MIN fans hold, the most held first; 0 turns the details off.
    st9 = empty(); st9["appear"] = Counter({10: 1, 11: 3, 12: 2}); st9["holders"] = Counter({"a1": 12, "a2": 30}); st9["bands"] = {"a1": 7, "a2": 8}
    lv9 = LEVERS | {"depth_share": 0, "frontier_min": 0, "arms": {"R1U": 0, "R1O": 1, "R2": 1, "D": 1}}
    out9 = plan(st9, 10, 0, lv9)
    assert [o[:3] for o in out9] == [("details", "a2", 0), ("page", 11, 0), ("details", "a1", 0), ("page", 12, 0), ("page", 10, 0)], out9
    assert job_of(st9, *out9[0][:3]) == {"priority": PRIORITY, "requester": REQUESTER, "endpoint": "tralbum_details", "params": {"band_id": 8, "tralbum_type": "a", "tralbum_id": 2}, "max_age_s": 10 * 365 * 86_400}
    assert [o[0] for o in plan(st9, 10, 0, lv9 | {"arms": {"R2": 1}})] == ["page"] * 3
    assert "list" in [o[0] for o in plan(st9, 10, 0, lv9 | {"frontier_min": 4})] and "list" not in [o[0] for o in plan(st9, 10, 0, lv9 | {"frontier_min": 3})]   # three fans left: albums are not fans
    st9["taken"] = {o[:3] for o in out9}
    assert plan(st9, 10, 0, lv9) == []
    # An album's band comes off the pages that list it; its answer, a 404 included, settles it for good.
    held = lambda i, f, at=0: {"id": i, "endpoint": "collection_items", "params": {"fan_id": f}, "fetched_at": at, "outcome": "ok", "body": {"items": [{"tralbum_type": "a", "tralbum_id": 5, "band_id": 70}, {"tralbum_type": "t", "tralbum_id": 6, "band_id": 70}]}}
    det = lambda i, oc, tid=5: {"id": i, "endpoint": "tralbum_details", "params": {"band_id": 70, "tralbum_type": "a", "tralbum_id": tid}, "fetched_at": 0, "outcome": oc, "body": None}
    sta = empty()
    for f in range(DETAILS_MIN - 1):
        ingest(sta, held(f, f))
    assert sta["bands"] == {}, sta["bands"]
    ingest(sta, held(90, 90)); assert sta["bands"] == {"a5": 70}, sta["bands"]
    assert ingest(sta, det(91, "server")) and sta["bands"] == {"a5": 70} and not sta["detailed"]
    assert ingest(sta, det(92, "client")) and sta["bands"] == {} and sta["detailed"] == {"a5"}
    ingest(sta, held(93, 93)); assert sta["bands"] == {}, sta["bands"]
    # Once: what is already held, and the bands of the albums release v18 knew.
    stb = empty(); stb["holders"] = Counter({"a1": DETAILS_MIN, "a2": DETAILS_MIN - 1, "a3": 40})
    seed_details(stb, ["a3"], [("a1", 7), ("a2", 8), ("a3", 9)])
    assert stb["bands"] == {"a1": 7} and stb["detailed"] == {"a3"}, stb
    stb["taken"] = {("details", "a1", 0), ("details", "a3", 0), ("details", "a4", 0)}
    unask(stb, {"a4"}); assert stb["taken"] == {("details", "a3", 0), ("details", "a4", 0)}, stb["taken"]
    p = {"pages": 0, "token": None, "more": False, "first_at": 0, "deep_tokens": set()}
    ingest_page(p, False, True, "x", 100, 5); ingest_page(p, True, True, "y", 100, 6); ingest_page(p, True, True, "y", 100, 7); ingest_page(p, False, True, "z", 100, 8)
    assert p["pages"] == 2 and p["token"] == "y" and p["first_at"] == 8, p      # a repeat deep page and a refresh do not count
    # 006 slice E: the state file alone carries the frontier. A scan of the first answers, then every later answer taken in
    # one at a time as the service hands it over (whoever asked), is the scan of them all.
    import tempfile, zlib
    page = lambda fan, toks, more, tok=None: ("collection_items", {"fan_id": fan} | ({"older_than_token": tok} if tok else {}),
                                              {"items": [{"tralbum_type": "a", "tralbum_id": int(t), "also_collected_count": int(t) * 2, "token": f"tok{t}"} for t in toks], "more_available": more})
    lst = lambda tid, fans, tok=None: ("collectors", {"tralbum_type": "a", "tralbum_id": tid} | ({"token": tok} if tok else {}), {"results" if tok else "thumbs": [{"fan_id": f, "token": f"l{f}"} for f in fans]})
    answers = [lst(1, [5, 6, 7]), page(5, [1, 2], True), lst(2, [6, 7, 8]), page(5, [3], False, "tok2"),
               lst(1, [5, 6, 9]),                 # the same list asked again: 5 and 6 are not counted twice, 9 is new
               page(6, [1, 3], True), page(5, [4, 1, 2], True),   # a refreshed first page does not reset fan 5's depth
               lst(3, [7, 8], "l0"), page(6, [2], False, "tok3"), page(6, [2], False, "tok3"), lst(4, [])]
    with tempfile.TemporaryDirectory() as d:
        con = sqlite3.connect(os.path.join(d, "s.db"))
        con.execute("create table responses(id integer primary key, endpoint text, params text, fetched_at integer, outcome text, body blob)")
        con.executemany("insert into responses values (?,?,?,?,'ok',?)", [(i + 1, e, json.dumps(prm), 100 + i, zlib.compress(json.dumps(b).encode())) for i, (e, prm, b) in enumerate(answers)])
        con.commit(); con.close()
        own = {"a1", "a3"}
        full = bootstrap(os.path.join(d, "s.db"), None, own=own)
        for cut in range(len(answers) + 1):
            part = pickle.loads(pickle.dumps(bootstrap(os.path.join(d, "s.db"), None, own=own, upto=cut)))   # through the file's format
            assert part["last_id"] == cut, part["last_id"]
            for i, (e, prm, b) in enumerate(answers[cut:], cut):
                assert ingest(part, {"id": i + 1, "endpoint": e, "params": prm, "fetched_at": 100 + i, "outcome": "ok", "body": b})
            for k in ("paged", "appear", "ring1", "members", "supporters", "last_id"):
                assert +part[k] == +full[k] if isinstance(full[k], Counter) else part[k] == full[k], (cut, k, part[k], full[k])
            assert plan(part, 20, 10 ** 13) == plan(full, 20, 10 ** 13), cut
        assert full["appear"] == Counter({7: 3, 8: 2, 9: 1}) and full["ring1"] == Counter({5: 1, 6: 1, 7: 2, 8: 1, 9: 1}) and full["last_id"] == 11, full
        assert full["paged"][5]["pages"] == 2 and full["paged"][6]["pages"] == 2 and full["holders"]["a1"] == 2, full
        st3 = bootstrap(os.path.join(d, "s.db"), None, own=own)
        assert not ingest(st3, {"id": 12, "endpoint": "collectors", "params": {"tralbum_type": "a", "tralbum_id": 9}, "outcome": "ok", "body": None}) and st3["last_id"] == 12   # a body gone: nothing learned, and said
        st3["own"] = set(); new_own(st3, {"a2"})
        assert st3["ring1"] == Counter({6: 1, 7: 1, 8: 1}), st3["ring1"]      # the person's items changed: ring 1 from the held lists
        # The person, 2026-11-20: the person's own collection and wishlist pages (read daily as a listed fan) add to their items
        # as they land, so ring 1 follows what they bought or wishlisted since their last export; the daily export keeps them.
        st3["person"] = 77
        ingest(st3, {"id": 13, "endpoint": "wishlist_items", "params": {"fan_id": 77}, "outcome": "ok", "body": {"items": [{"tralbum_type": "a", "tralbum_id": 3}]}})
        assert "a3" in st3["own"] and st3["ring1"] == Counter({6: 1, 7: 2, 8: 2}), st3["ring1"]       # list a3 names 7 and 8
        ingest(st3, {"id": 14, "endpoint": "wishlist_items", "params": {"fan_id": 78}, "outcome": "ok", "body": {"items": [{"tralbum_type": "a", "tralbum_id": 1}]}})
        assert "a1" not in st3["own"], st3["own"]                                   # another fan's wishlist is not the person's
        new_own(st3, {"a2"})                                                        # the next day's export, older than the page
        assert st3["own"] == {"a2", "a3"} and st3["ring1"] == ring1_of(st3), st3["own"]
        con = sqlite3.connect(os.path.join(d, "s.db")); con.execute("update responses set body = '' where id = 3"); con.commit(); con.close()
        try:
            bootstrap(os.path.join(d, "s.db"), None, own=own); raise AssertionError("a snapshot without bodies was scanned")
        except SystemExit:
            pass
    print("self-check ok", kinds)


if __name__ == "__main__":
    selfcheck()
    if "--self-check" not in sys.argv:
        main("--dry-run" in sys.argv)
