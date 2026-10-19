"""Chance control for H22: EASE and RP3 on the world sample's 100-item and 20-item graphs with edges dealt to random
fans (shuffle_X, degrees kept). If the 100 - 20 gain survives the shuffle, it is a count effect, not co-purchase."""
import sys, dataclasses
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
from lib.bpdata import load_export
S = setup("album"); W = S["W"]; x = load_export()
ws = requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person}
p20a = pd.DataFrame({"fan": x.edges.fan_id.astype(int).values, "key": x.edges.key.values, "t": [ek._month_end(m) if m == m and m else 0 for m in x.edges.month], "src": "p20"})
le = S["lists_e"]; pre = [(i, c) for i, c in enumerate(S["cases"]) if c.tag == "pre"]
R = {}
for name, pg in (("100", S["pe"]), ("20", p20a)):
    e = pd.concat([pg[pg.fan.isin(ws)], le[le.fan.isin(ws)]])
    for i, c in pre:
        G = ek.as_of(W, c.origin, "album", e, strict=True); H = G.hist([c.history])
        Gs = dataclasses.replace(G, X=ek.shuffle_X(G, 0))
        for tag, g in (("real", G), ("shuf", Gs)):
            for k, s in (("ease", bl.EASE(g).scores(H, 1e4)), ("rp3", bl.rp3beta(g, H, [-1], 0.5, 0.0))):
                rr = ek.evaluate(G, [c], s, k); R.setdefault((name, tag, k), []).append(float((rr["rank"].astype(float) < 100).mean()))
L = []
for k in ("ease", "rp3"):
    for tag in ("real", "shuf"):
        a, b = np.array(R[("100", tag, k)]), np.array(R[("20", tag, k)])
        L.append(f"{k} {tag}: 100-item {a.mean()*100:.2f}, 20-item {b.mean()*100:.2f}, 100 - 20 {fmt(*origin_boot(a - b))}")
    L.append(f"{k} real - shuffled at 100-item: {fmt(*origin_boot(np.array(R[('100', 'real', k)]) - np.array(R[('100', 'shuf', k)])))}")
txt = "\n".join(L); print(txt); open(os.path.join(OUT, "chance-depth.md"), "w").write(txt + "\n")
