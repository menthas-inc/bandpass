"""Chance control for H21 under RP3 (critic 1: pop60's control cannot fail): RP3 on the as-of graph with edges dealt
to random fans (evalkit.shuffle_X, degrees kept), all 5,001 graph fans and 5 of breadth2's 1,000-fan subsets, strict."""
import sys, hashlib
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
from lib.bpdata import load_export
S = setup("album"); W = S["W"]
x = load_export()
graph_fans = sorted(set(x.edges.fan_id.astype(int)) - {W.person})
ws = requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person}
p20a = pd.DataFrame({"fan": x.edges.fan_id.astype(int).values, "key": x.edges.key.values, "t": [ek._month_end(m) if m == m and m else 0 for m in x.edges.month], "src": "p20"})
pages = pd.concat([S["pe"][S["pe"].fan.isin(ws)], p20a[~p20a.fan.isin(ws)]]); le = S["lists_e"]
pre = [(i, c) for i, c in enumerate(S["cases"]) if c.tag == "pre"]
def run(fans):
    e = pd.concat([pages[pages.fan.isin(fans)], le[le.fan.isin(fans)]]); r, rs = [], []
    for i, c in pre:
        G = ek.as_of(W, c.origin, "album", e, strict=True); H = G.hist([c.history])
        for out, X in ((r, None), (rs, ek.shuffle_X(G, 0))):
            rr = ek.evaluate(G, [c], bl.rp3beta(G, H, [-1], 0.5, 0.0, X=X), "rp3"); out.append(float((rr["rank"].astype(float) < 100).mean()))
    return np.array(r), np.array(rs)
full, fulls = run(set(graph_fans))
subs = [run(set(sorted(graph_fans, key=lambda f: hashlib.md5(f"r1-breadth{s}:{f}".encode()).hexdigest())[:1000])) for s in range(5)]
a = np.mean([s[0] for s in subs], 0); as_ = np.mean([s[1] for s in subs], 0)
txt = (f"RP3 strict R@100: 5,001 real {full.mean()*100:.2f} shuffled {fulls.mean()*100:.2f}; real - shuffled {fmt(*origin_boot(full - fulls))}\n"
       f"1,000 (5 subsets): real {a.mean()*100:.2f} shuffled {as_.mean()*100:.2f}\n"
       f"gain 1k->5k real {fmt(*origin_boot(full - a))}, shuffled {fmt(*origin_boot(fulls - as_))}\n")
print(txt); open(os.path.join(OUT, "chance-rp3.md"), "w").write(txt)
