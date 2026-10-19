"""S1 at track: the person's pre-ship track targets reached (strict: the key in G_track or a discography standalone track
in D_T; release-level: the track's album in G_album or D_T).  ml/bin/py research/r1/supply/track.py <disc_snapshot|export>"""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from lib import evalkit as ek
from supply import world, person_meta, discographies, Supply

W = world(); pband, plabel = person_meta(W)
S = Supply(W, discographies(sys.argv[1]), pband, plabel)
raw = {}   # D_T's raw keys (standalone tracks keep their t key)
for bid, (is_l, rel) in S.disc.items():
    for key, t, d, lb in rel:
        raw.setdefault(key, (d, set()))[1].add(bid)
out = []
for G, c in ek.person_cases(W, "track"):
    T = c.origin
    Ga = ek.as_of(W, T, "album")
    U = S.universe(T)
    _, bands, labels = S.owned_before(T)
    Dk = {k for k, (d, src) in raw.items() if d < T and src & (bands | labels)}
    tg = c.targets
    out.append(dict(origin=str(pd.Timestamp(T, unit="ms").date()), tag=c.tag, targets=len(tg),
                    strict_G=np.mean([t in G.ent_index for t in tg]), strict_Gx=np.mean([t in G.ent_index or t in Dk for t in tg]),
                    rel_G=np.mean([S.to_a(t) in Ga.ent_index for t in tg]), rel_Gx=np.mean([S.to_a(t) in Ga.ent_index or S.to_a(t) in U for t in tg])))
    print(out[-1], flush=True)
C = pd.DataFrame(out); p = C[C.tag == "pre"]
print(f"pre-ship track ceiling, strict: G {100*p.strict_G.mean():.1f} -> G' {100*p.strict_Gx.mean():.1f}; release-level: G {100*p.rel_G.mean():.1f} -> G' {100*p.rel_Gx.mean():.1f}")
C.to_csv((sys.argv[2] if len(sys.argv) > 2 else "/work/research/r1/supply/") + "track_ceiling.csv", index=False)
