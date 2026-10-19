"""The out-of-ego reference sample (requester r0-replay), two stages, run on the host (stdlib + sqlite3 only).

  python3 ml/research/r0/replay/ego_out.py lists   # ~300 random releases from round0-reference discover answers -> collectors, 1 page each
  python3 ml/research/r0/replay/ego_out.py pages   # ~500 random buyers of those lists -> collection_items first page (100 items)

Design (for the inclusion log): stage 1 draws releases uniformly without replacement from the pooled, de-duplicated discover
answers (pi_r = n_draw / N); stage 2 draws buyers uniformly without replacement from the pooled distinct buyers of the
drawn lists' first pages (pi_f|lists = m / M). Both written to out/ego-out-design.csv.
"""
import csv, glob, json, os, random, sqlite3, sys, urllib.request

ML = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
API = "http://127.0.0.1:8787/api/jobs"
R, N_REL, N_FANS, SEED = "r0-replay", 300, 500, 20261017


def db():
    # read-only on the live file; only our own job rows and their answers, never written
    return sqlite3.connect(f"file:{os.path.join(ML, 'data', 'crawl.db')}?mode=ro", uri=True)


def answers(endpoint, requester):
    q = "select r.params, r.body from jobs j join responses r on r.id = j.response_id where r.endpoint = ? and j.requester = ? and r.outcome = 'ok'"
    for p, b in db().execute(q, (endpoint, requester)):
        yield json.loads(p), json.loads(b)


def post(jobs):
    ids = []
    for i in range(0, len(jobs), 500):
        req = urllib.request.Request(API, data=json.dumps(jobs[i:i + 500]).encode(), headers={"Content-Type": "application/json"})
        ids += json.load(urllib.request.urlopen(req))["ids"]
    return ids


def lists():
    pool = {}
    for p, b in answers("discover", "round0-reference"):
        tag = p["tag_norm_names"][0]
        for r in b.get("results", []):
            if r.get("item_type") in ("a", "t") and r.get("item_id"):
                pool.setdefault(f"{r['item_type']}{r['item_id']}", tag)
    keys = sorted(pool)
    drawn = random.Random(SEED).sample(keys, min(N_REL, len(keys)))
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "ego-out-releases.csv"), "w", newline="") as fh:
        w = csv.writer(fh); w.writerow(["release", "tag", "pi_release"])
        for k in drawn:
            w.writerow([k, pool[k], len(drawn) / len(keys)])
    ids = post([{"endpoint": "collectors", "params": {"tralbum_type": k[0], "tralbum_id": int(k[1:])}, "pages": 1, "priority": 3, "requester": R} for k in drawn])
    print(f"pool {len(keys)} releases from {len({*pool.values()})} genres; enqueued {len(ids)} collectors")


def pages():
    rel = {r["release"]: r for r in csv.DictReader(open(os.path.join(OUT, "ego-out-releases.csv")))}
    buyers = {}
    for p, b in answers("collectors", R):
        k = f"{p['tralbum_type']}{p['tralbum_id']}"
        if k in rel and "token" not in p:
            for t in b.get("thumbs", []):
                buyers.setdefault(int(t["fan_id"]), k)
    fans = sorted(buyers)
    drawn = random.Random(SEED + 1).sample(fans, min(N_FANS, len(fans)))
    with open(os.path.join(OUT, "ego-out-design.csv"), "w", newline="") as fh:
        w = csv.writer(fh); w.writerow(["fan_id", "release", "tag", "pi"])
        for f in drawn:
            r = rel[buyers[f]]
            w.writerow([f, r["release"], r["tag"], float(r["pi_release"]) * len(drawn) / len(fans)])
    ids = post([{"endpoint": "collection_items", "params": {"fan_id": f}, "pages": 1, "priority": 3, "requester": R} for f in drawn])
    print(f"{len(buyers)} distinct buyers on {len({*buyers.values()})} lists; enqueued {len(ids)} pages")


if __name__ == "__main__":
    {"lists": lists, "pages": pages}[sys.argv[1]]()
