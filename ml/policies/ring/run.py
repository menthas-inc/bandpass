"""The background crawler, v0 (the lead's review, 2026-10-18): densify the graph around the person, ring by ring.

Reward, both from data already held:
- a release's buyer list is worth the number of graph fans who hold the release, times the share of the list one call
  sees (500 buyers of its supporters): complete, mid-sized lists in the neighbourhood first, not the popular centre,
  whose first page is mostly strangers;
- a new fan's page is worth the number of held buyer lists they appear on (a fan recurring across the neighbourhood);
- depth (the person's call, 2026-10-18): a held fan's next older page, up to MAX_DEPTH pages, holdout fans first (in
  the holdout's own order), then fans by how many other fans hold their albums. A probe of 500 second pages gave
  80 new edges a call, 85% of them before 2026 (first pages: 45%).
Picks interleave list, page, depth (A, A, B). It keeps at most QUEUE of its own jobs waiting, at priority -1 (everything else goes first), alternating the two by
reward, logs every pick's reason to data/policies/ring/log.csv, keeps a daily ceiling, and stops on data/policies/ring/STOP.
Round 3's density direction replays and improves it.

Run on the host (stdlib only, reads the live database read-only): python3 ml/policies/ring/run.py [--once] [--dry-run]
"""
import csv, json, os, sqlite3, sys, time, urllib.error, urllib.request
from collections import Counter, defaultdict

ML = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DIR = os.path.join(ML, "data", "policies", "ring")
SERVICE = "http://127.0.0.1:8787"
QUEUE = 1_000          # its own jobs waiting at most: more than a cycle (5 min sleep + 2 min scoring) drains at 1 call a second
DAILY = 60_000         # calls a day at most (about the service's ceiling)
MIN_FANS = 5           # a release needs this many graph fans to be worth a list
MIN_LISTS = 3          # a new fan needs this many list appearances to be worth a page
REQUESTER = "bg-ring"
MAX_DEPTH = 3          # pages per fan at most (300 items); shortcut: fixed, the density direction's v1 sets it
HOLDOUT = os.path.join(ML, "data", "holdout", "holdout-2026-10-18-5000.csv")


def scores(db):
    """The two rewards from what the database holds now."""
    fan_items = defaultdict(set); npages = Counter(); deepest = {}
    for params, body in db.execute("select params, body from responses where endpoint = 'collection_items' and outcome = 'ok'"):
        f = json.loads(params)["fan_id"]; b = json.loads(body); npages[f] += 1
        t = (b.get("items") or [{}])[-1].get("token")
        if t and (f not in deepest or int(t.split(":")[0]) < int(deepest[f][0].split(":")[0])):
            deepest[f] = (t, bool(b.get("more_available")))
        for it in b.get("items", []):
            fan_items[f].add((it["tralbum_type"], it["tralbum_id"], it.get("band_id"), it.get("also_collected_count") or 0))
    holders = Counter(); band = {}; supporters = Counter()
    for items in fan_items.values():
        for t, i, b, n in items:
            holders[(t, i)] += 1; band[(t, i)] = b; supporters[(t, i)] = max(supporters[(t, i)], n)
    listed = set(); appearances = Counter()
    for params, body in db.execute("select params, body from responses where endpoint = 'collectors' and outcome = 'ok'"):
        p = json.loads(params); b = json.loads(body); listed.add((p["tralbum_type"], p["tralbum_id"]))
        for t in (b.get("results") if p.get("token") else b.get("thumbs")) or []:
            if t.get("fan_id") and t["fan_id"] not in fan_items:
                appearances[t["fan_id"]] += 1
    lists = sorted(((round(n * min(1.0, 500 / max(1, supporters[k])), 2), k) for k, n in holders.items() if n >= MIN_FANS and k not in listed), reverse=True)
    pages = sorted(((n, f) for f, n in appearances.items() if n >= MIN_LISTS), reverse=True)
    # The next older page per fan: holdout fans first, then by how widely the fan's albums are held.
    order = [int(r["fan_id"]) for r in csv.DictReader(open(HOLDOUT))] if os.path.exists(HOLDOUT) else []
    first = {f: i for i, f in enumerate(order)}
    reach = {f: sum(holders[(t, i)] - 1 for t, i, _, _ in items) for f, items in fan_items.items()}
    depth = sorted(((len(order) - first[f] + 1e9 if f in first else reach[f], (f, tok)) for f, (tok, more) in deepest.items() if more and npages[f] < MAX_DEPTH), reverse=True)
    return lists, pages, depth


# One list in five calls (the person's call, 2026-10-18): lists mostly find fans to page, and r3-density found their
# memberships lower the ranker as training edges; about 4.7 page-worthy fans per list keeps the page backlog fed.
PATTERN = ("list", "page", "depth", "page", "depth")


def plan(queues, room, taken, pattern=PATTERN):
    """Interleave the queues in the pattern's order, each by reward, skipping what this policy already asked for."""
    out, at = [], {k: 0 for k in queues}
    while len(out) < room and any(at[k] < len(q) for k, q in queues.items()):
        for kind in pattern:
            q = queues[kind]
            if len(out) >= room:
                break
            while at[kind] < len(q) and (kind, q[at[kind]][1]) in taken: at[kind] += 1
            if at[kind] < len(q): out.append((kind, q[at[kind]][1], q[at[kind]][0])); at[kind] += 1
    return out


def api(path, body=None):
    req = urllib.request.Request(SERVICE + path, data=json.dumps(body).encode() if body is not None else None, headers={"Content-Type": "application/json"})
    try:
        return json.load(urllib.request.urlopen(req, timeout=30))
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"{path}: {e.code} {e.read()[:300]!r}") from None


def main():
    os.makedirs(DIR, exist_ok=True)
    taken_path = os.path.join(DIR, "taken.json")
    taken = {(x[0], x[1] if x[0] == "page" else tuple(x[1])) for x in json.load(open(taken_path))} if os.path.exists(taken_path) else set()
    once, dry = "--once" in sys.argv, "--dry-run" in sys.argv
    while not os.path.exists(os.path.join(DIR, "STOP")):
        mine = [j for j in api(f"/api/jobs?requester={REQUESTER}&state=queued&limit=5000")]
        today = [j for j in api(f"/api/jobs?requester={REQUESTER}&limit=5000") if (j.get("done_at") or 0) > time.time() * 1000 - 86_400_000]
        room = min(QUEUE - len(mine), DAILY - len(today))
        if room > 50 or dry:
            db = sqlite3.connect(f"file:{os.path.join(ML, 'data', 'crawl.db')}?mode=ro", uri=True)
            lists, pages, depth = scores(db); db.close()
            picks = plan({"list": lists, "page": pages, "depth": depth}, max(room, 0) if not dry else 21, taken)
            print(f"{time.strftime('%H:%M')} lists worth asking {len(lists):,}, recurring new fans {len(pages):,}, older pages {len(depth):,}; queueing {len(picks)}", flush=True)
            if dry:
                for p in picks: print("  ", p[0], p[2])
                return
            job = {"list": lambda k: {"endpoint": "collectors", "params": {"tralbum_type": k[0], "tralbum_id": k[1]}, "pages": 1},
                   "page": lambda k: {"endpoint": "collection_items", "params": {"fan_id": k}},
                   "depth": lambda k: {"endpoint": "collection_items", "params": {"fan_id": k[0], "older_than_token": k[1]}}}
            jobs = [job[kind](k) | {"priority": -1, "requester": REQUESTER} for kind, k, _ in picks]
            if jobs:
                ok = []
                for i in range(0, len(jobs), 100):  # the service refuses a whole batch for one bad job: retry that chunk one by one
                    try: api("/api/jobs", jobs[i:i + 100]); ok += picks[i:i + 100]
                    except RuntimeError:
                        for j, p in zip(jobs[i:i + 100], picks[i:i + 100]):
                            try: api("/api/jobs", [j]); ok.append(p)
                            except RuntimeError as e: print("skipped", p[0], p[1], e, flush=True)
                picks = ok
                new = not os.path.exists(os.path.join(DIR, "log.csv"))
                with open(os.path.join(DIR, "log.csv"), "a", newline="") as fh:
                    w = csv.writer(fh)
                    if new: w.writerow(["at", "kind", "key", "reward", "rank"])
                    for rank, (kind, k, reward) in enumerate(picks):
                        w.writerow([int(time.time()), kind, k if kind == "page" else f"{k[0]}:{k[1]}" if kind == "depth" else f"{k[0]}{k[1]}", reward, rank])
                taken |= {(kind, k) for kind, k, _ in picks}
                json.dump([[kind, k if kind == "page" else list(k)] for kind, k in taken], open(taken_path, "w"))
        if once:
            return
        time.sleep(300)


def selfcheck():
    """The interleave goes list, page, depth, keeps reward order within each kind and never repeats a pick."""
    lists = [(9, ("a", 1)), (7, ("a", 2)), (5, ("a", 3))]; pages = [(8, 10), (4, 11)]; depth = [(3, (12, "1:2:a::"))]
    out = plan({"list": lists, "page": pages, "depth": depth}, 5, {("list", ("a", 1))}, pattern=("list", "page", "depth"))
    assert out == [("list", ("a", 2), 7), ("page", 10, 8), ("depth", (12, "1:2:a::"), 3), ("list", ("a", 3), 5), ("page", 11, 4)], out
    many = [(9 - i, i) for i in range(9)]; deep = [(9 - i, (i, "1:2:a::")) for i in range(9)]
    kinds = [k for k, _, _ in plan({"list": lists, "page": many, "depth": deep}, 10, set())]
    assert kinds == ["list", "page", "depth", "page", "depth"] * 2, kinds
    t = {(x[0], x[1] if x[0] == "page" else tuple(x[1])) for x in json.loads(json.dumps([[k, v if k == "page" else list(v)] for k, v, _ in out]))}
    assert t == {(k, v) for k, v, _ in out}, t
    print("self-check ok")


if __name__ == "__main__":
    selfcheck() if "--self-check" in sys.argv else main()
