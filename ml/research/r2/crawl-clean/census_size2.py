"""Census size on crawl-20261018T010212, net of bg-round0's queue (amendment 1): what a census would add after bg-round0 drains."""
import importlib.util, json, sqlite3
spec = importlib.util.spec_from_file_location("v2", "/work/research/r2/crawl-clean/policy/run.py"); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
snap = "/work/data/snapshots/crawl-20261018T010212.db"
shared, paged = m.frontier(snap)
db = sqlite3.connect(f"file:{snap}?mode=ro", uri=True)
bgq = {int(json.loads(p)["fan_id"]) for p, st in db.execute("select params, state from jobs where requester='bg-round0' and endpoint='collection_items'") if st != "done"}
for lo, hi in ((20, 10**9), (10, 19), (5, 9), (2, 4), (1, 1)):
    n = [f for f, s in shared.items() if lo <= s <= hi]
    up = [f for f in n if f not in paged]
    print(f"s {lo}-{hi}: {len(n)} buyers, {len(n) - len(up)} paged, {len(up)} unpaged, {sum(f in bgq for f in up)} in bg-round0's queue, {sum(f not in bgq for f in up)} left after it")
