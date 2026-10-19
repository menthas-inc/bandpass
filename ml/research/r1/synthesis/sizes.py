"""Sizing for synthesis-r1's crawl plan, on the round-2 pin (read-only)."""
import json, pickle, sqlite3, sys
SNAP = "/work/data/snapshots/crawl-20261017T222218.db"
c = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
ok = {}
for p, b in c.execute("select params, body from responses where endpoint='collection_items' and outcome='ok'"):
    pr = json.loads(p)
    if "older_than_token" in pr: continue
    j = json.loads(b); ok[int(pr["fan_id"])] = (len(j.get("items") or []), bool(j.get("more_available")))
bgq = [int(json.loads(p)["fan_id"]) for (p,) in c.execute("select params from jobs where requester='bg-round0' and state='queued' order by priority desc, id")]
pos = {f: i for i, f in enumerate(bgq)}
res = pickle.load(open("/work/research/r0/replay/out/designval-album-replays.pkl", "rb"))
miss = set()
for r, s, i, by in res:
    if s == 0 and i in (7, 8, 9):
        miss |= {f for f in by[1000][1] if f not in ok}
q = sorted(pos[f] for f in miss if f in pos)
print("H14 distinct missing picks", len(miss), "still in bg queue", len(q), "queue positions min/median/max", q[:1], q[len(q)//2:len(q)//2+1], q[-1:], "bg queued", len(bgq))
print("not in queue and not held", len([f for f in miss if f not in pos]))
R0 = {int(f) for (f,) in c.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok'")}
more = [f for f in R0 if ok.get(f, (0, False))[1]]
print("R0 fans", len(R0), "with more_available", len(more), "full pages", sum(ok.get(f, (0,))[0] >= 100 for f in R0))
print("pages held (first pages)", len(ok), "nonempty", sum(v[0] > 0 for v in ok.values()))
for (n,) in c.execute("select count(*) from responses where endpoint='following_bands'"): print("following_bands answers", n)
fb = [json.loads(p) for (p,) in c.execute("select params from responses where endpoint='following_bands'")]
print("following_bands param samples", fb[:3])
for row in c.execute("select endpoint, count(*) from responses group by endpoint"): print(row)
