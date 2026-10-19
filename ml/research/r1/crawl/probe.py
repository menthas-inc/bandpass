"""H17 (b) and the follows: per call, the person's pre-ship targets found by a wishlist page or a followed-bands page,
against the same fans' 100-item collection page. My 300-call probe (out/probe-answers.json). Also (d), zero calls:
buyer lists' fav_track_title / featured_track_id against the person's track targets.

    ml/bin/py research/r1/crawl/probe.py
"""
import sys, datetime as dt, json, sqlite3
sys.path.insert(0, "/work/research/r1/crawl")
from common import *

W = ek.load_world(SNAP)
P = json.load(open(os.path.join(OUT, "probe-answers.json")))
FMT = "%d %b %Y %H:%M:%S GMT"
tms = lambda s: int(dt.datetime.strptime(s, FMT).replace(tzinfo=dt.timezone.utc).timestamp() * 1000) if s else None
toA = ek.unit_of(W, "album")
toB = ek.unit_of(W, "band")
ca = [c for _, c in ek.person_cases(W, "album", edges=W.edges[W.edges.src == "list"].head(1)) if c.tag == "pre"]
cb = [c for _, c in ek.person_cases(W, "band", edges=W.edges[W.edges.src == "list"].head(1)) if c.tag == "pre"]
pe = W.edges[W.edges.src == "p100"]


def alb(it):
    k = f"{it['tralbum_type']}{it['tralbum_id']}"
    if k in W.meta.index:
        return toA(k)
    return f"a{it['album_id']}" if it["tralbum_type"] == "t" and it.get("album_id") else k


def boot(v, B=10000):
    v = np.asarray(v, float); m = v[np.random.default_rng(0).integers(0, len(v), (B, len(v)))].mean(1)
    return f"{v.mean():+.2f} [{np.quantile(m, .025):+.2f}, {np.quantile(m, .975):+.2f}]"


L = []
wish = {x["fan_id"]: x["body"].get("items", []) for x in P if x["endpoint"] == "wishlist_items" and x["outcome"] == "ok"}
fol = {x["fan_id"]: x["body"].get("followeers", []) for x in P if x["endpoint"] == "following_bands" and x["outcome"] == "ok"}
L.append(f"## Probe: {len(wish)} wishlist pages, {len(fol)} followed-bands pages (one call each), round0-pages100 fans\n")
L.append(f"- wishlist items per call: mean {np.mean([len(v) for v in wish.values()]):.1f}, median {np.median([len(v) for v in wish.values()]):.0f}, empty or private {sum(len(v) == 0 for v in wish.values())}, full (100) {sum(len(v) >= 100 for v in wish.values())}")
L.append(f"- followed bands per call: mean {np.mean([len(v) for v in fol.values()]):.1f}, at the 100 cap {sum(len(v) >= 100 for v in fol.values())}\n")
L.append("Targets per 100 calls, summed over the probe fans, per pre-ship origin, then the mean over origins (origin-level 95%).\n")
L.append("| source | unit | targets per 100 calls | of which not on the fan's page | page, same fans |\n|---|---|---|---|---|")
rows = {"wish": [], "wish_new": [], "page_w": [], "fol": [], "fol_new": [], "page_f": []}
for c_a, c_b in zip(ca, cb):
    T = c_a.origin
    ta, tb = set(c_a.targets), set(c_b.targets)
    hw = hp = hn = 0
    for f, its in wish.items():
        w = {alb(it) for it in its if it.get("added") and tms(it["added"]) < T} & ta
        p = set(pe[(pe.fan == f) & (pe.t < T)].key.map(toA)) & ta
        hw += len(w); hp += len(p); hn += len(w - p)
    rows["wish"].append(hw / len(wish) * 100); rows["wish_new"].append(hn / len(wish) * 100); rows["page_w"].append(hp / len(wish) * 100)
    hf = hp = hn = 0
    for f, its in fol.items():
        b = {f"b{it['band_id']}" for it in its if it.get("date_followed") and tms(it["date_followed"]) < T} & tb
        p = set(pe[(pe.fan == f) & (pe.t < T)].key.map(toB)) & tb
        hf += len(b); hp += len(p); hn += len(b - p)
    rows["fol"].append(hf / len(fol) * 100); rows["fol_new"].append(hn / len(fol) * 100); rows["page_f"].append(hp / len(fol) * 100)
L.append(f"| wishlist page | album | {boot(rows['wish'])} | {boot(rows['wish_new'])} | {boot(rows['page_w'])} |")
L.append(f"| followed bands | band | {boot(rows['fol'])} | {boot(rows['fol_new'])} | {boot(rows['page_f'])} |")
L.append(f"\nwishlist - page per call (album): {boot(np.array(rows['wish']) - np.array(rows['page_w']))}; follows - page per call (band): {boot(np.array(rows['fol']) - np.array(rows['page_f']))}")

# (d) fav_track_title on the lists we hold: how often is it set, and does it name the person's later track targets?
conn = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
n = fav = feat = 0
for (b,) in conn.execute("select body from responses where endpoint='collectors' and outcome='ok'"):
    for t in (json.loads(b).get("thumbs") or json.loads(b).get("results") or []):
        n += 1; fav += bool(t.get("fav_track_title")); feat += bool(t.get("featured_track_id"))
L.append(f"\n(d) buyer-list memberships: {n:,}; fav_track_title set on {fav / n:.1%}, featured_track_id on {feat / n:.1%}.")
txt = "\n".join(L); print(txt); open(os.path.join(OUT, "probe.md"), "w").write(txt + "\n")
