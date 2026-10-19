"""The default (served=False) path of the edited lib/port012.py gives the same weights and scores as the pre-edit copy
(port012.orig.py) on the parity fixture, at albums and labels: stored round-1 numbers are untouched by the edit."""
import importlib.util, json, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship/parity"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np
from lib import evalkit as ek
from lib.port012 import Port012
spec = importlib.util.spec_from_file_location("orig", "/work/research/r2/pop-ship/port012.orig.py"); orig = importlib.util.module_from_spec(spec); spec.loader.exec_module(orig)
import check
fx = json.load(open(check.D + "fixture.json")); W, s, disc = check.world(fx)
for unit in ("album", "label"):
    G = ek.as_of(W, check.NOW, unit)
    c = ek.Case(1, sorted({ek.unit_of(W, unit)(k) for k in W.owned}), [], -1, check.NOW)
    a = Port012(W, G, W.follows).fit(0.01, 120); b = orig.Port012(W, G, W.follows).fit(0.01, 120)
    assert np.allclose(a.w, b.w, atol=1e-12) and np.allclose(a.scores([c]), b.scores([c]), atol=1e-6), unit
print("default path identical to the pre-edit port: albums, labels")
