"""Prereg S9: band co-purchase carried to albums. Album score = log(1 + pop_w) + g log(1 + B(band)/m), B = RP3(0.75, 0)
at the band unit from the case's band history. Rows pair with run.py's album rows.

    ml/bin/py research/r1/structure/bridge.py T=2026-07-01 STRICT=1 <out_dir> fan|person
"""
import os, sys
sys.path.insert(0, "/work")
src = open("/work/research/r1/structure/run.py").read()
exec(src.split("def grid(")[0])
CFG = [(w, g) for w in (30, 60, 120, 365) for g in (0.5, 1, 2)]


def bridge_rows(Ga, Gb, cases_a, hist_b, selves_b):
    Hb = Gb.hist(hist_b)
    Ha = Ga.hist([c.history for c in cases_a])
    sa = [c.self_row for c in cases_a]
    band_of = Ga.attrs["band"].values
    col = np.array([Gb.ent_index.get(b, -1) for b in band_of])
    rows = {}
    for tag, X in (("bridge", None), ("shufbridge", ek.shuffle_X(Gb, 0))):
        B = bl.rp3beta(Gb, Hb, selves_b, 0.75, 0.0, X=X)
        BA = np.where(col >= 0, B[:, np.maximum(col, 0)], 0)
        pos = np.where(BA > 0, BA, np.nan)
        m = np.nanmedian(pos, 1, keepdims=True); m = np.where(np.isfinite(m) & (m > 0), m, 1)
        for w, g in CFG:
            pw = np.asarray(bl.popularity(Ga, Ha, sa, w))
            S = (np.log1p(pw) + g * np.log1p(BA / m)).astype(np.float32)
            rows[f"{tag}|w={w},g={g}"] = ek.evaluate(Ga, cases_a, S, f"{tag}|w={w},g={g}")
    return rows


tob = ek.unit_of(W, "band")
if task == "fan":
    Ga, Gb = ek.as_of(W, T, "album", strict=STRICT), ek.as_of(W, T, "band", strict=STRICT)
    cases = ek.fan_cases(W, Ga)
    hb = [[Gb.ents[j] for j in Gb.X[Gb.fan_index[c.fan]].indices] if c.fan in Gb.fan_index else [] for c in cases]
    sb = [Gb.fan_index.get(c.fan, -1) for c in cases]
    rows = bridge_rows(Ga, Gb, cases, hb, sb)
    pd.concat(rows.values()).assign(unit="album", task="fan").to_parquet(f"{out}/bridge_fan_album.parquet")
else:
    rows = []
    for Ga, c in ek.person_cases(W, "album", strict=STRICT):
        Gb = ek.as_of(W, c.origin, "band", strict=STRICT)
        hb = sorted({tob(k) for k, at in W.owned.items() if at < c.origin})
        rows += list(bridge_rows(Ga, Gb, [c], [hb], [-1]).values())
    pd.concat(rows).assign(unit="album", task="person").to_parquet(f"{out}/bridge_person_album.parquet")
log("bridge done", task)
