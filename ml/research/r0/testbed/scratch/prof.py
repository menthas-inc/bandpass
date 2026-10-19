import sys, time; sys.path.insert(0, "/work")
from lib import evalkit as ek, baselines as bl
from lib.port012 import Port012
t0=time.time(); lg=lambda *a: print(f"{time.time()-t0:6.1f}", *a, flush=True)
W = ek.load_world(sys.argv[1]); lg("world")
pcs = ek.person_cases(W, "album", origins=[ek.ms("2026-07-01")], post_ship=False); lg("cases")
G, c = pcs[0]; H = G.hist([c.history]); s=[-1]
bl.popularity(G,H,s,90); lg("pop")
bl.rp3beta(G,H,s,1,0.5); lg("rp3")
e=bl.EASE(G,[]); lg("ease fit", len(e.core)); e.scores(H,100); lg("ease score")
bl.own_items(G,H,s); lg("own")
m=Port012(W,G,W.follows); lg("012 init", len(m.train_rows)); m.fit(); lg("fit"); m.scores([c]); lg("012 score")
ek.evaluate(G,[c],bl.popularity(G,H,s)); lg("eval")
