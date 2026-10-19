"""H7 (prereg amendment 2): 012.1 stand-in Builds. lib/port012.py (served=True) on the ext graph as of T - d days, with
pop60m and rp3 as of the same time, written as lists_b<d>.pkl for nullsim.py lists=... The port at d = 0 is compared
with the served list first: H7 is readable only if they share at least half of the top 60. Descriptive otherwise.

    ml/bin/py research/r2/trial/builds.py"""
import sys, pickle
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import lib.evalkit as ek
from lib.port012 import Port012
from lib.bpdata import load_export
D = "/work/research/r2/trial/"
X = pickle.load(open(D + "lists.pkl", "rb")); T = X["T"]
W = pickle.load(open(D + "world.pkl", "rb")); alb = ek.unit_of(W, "album")
# the ext world, as lists.py builds it
import lists as _  # noqa: F401  (lists.py rebuilds lists.pkl deterministically and leaves O_ext's world in W2)
W2, arms = _.W2, _.arms

for d in (0, 7, 14, 28):
    Td = T - d * ek.DAY
    O, G = arms(W2, Td)
    hist = sorted({alb(k) for k, t in W2.owned.items() if t < Td})
    m = Port012(W2, G, W2.follows, served=True).fit(0.01, 120)
    s = m.scores([ek.Case(W2.person, hist, [], -1, Td)])[0]
    own = {G.ent_index[e] for e in hist if e in G.ent_index}
    order = [i for i in np.argsort(-s, kind="stable") if s[i] > 0 and i not in own][:200]
    served = [G.ents[i] for i in order]
    print(f"T-{d}d: port list {len(served)}, top-60 shared with served(T) {len(set(served[:60]) & set(X['served'][:60]))},"
          f" top-200 {len(set(served) & set(X['served'][:200]))}; with pop60m(T-{d}d) top-200 {len(set(served) & set(O['pop60m']))};"
          f" pop60m(T-{d}d) vs pop60m(T) top-60 {len(set(O['pop60m'][:60]) & set(X['ext']['pop60m'][:60]))}", flush=True)
    pickle.dump(dict(X, served=served, ext=O, pin=X["pin"], T=Td), open(D + f"lists_b{d}.pkl", "wb"))
