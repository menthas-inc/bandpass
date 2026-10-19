"""H0 parity: lib/port012.py (served=True) against the real src/recommend/learned.ts on one fixture snapshot.

    node parity/build.mjs                          # bundles learned.ts with its trace hooks
    ml/bin/py research/r3/fix-012/parity/check.py make      # writes fixture.json
    node parity/run_ts.mjs parity/fixture.json parity/ts.json
    ml/bin/py research/r3/fix-012/parity/check.py check     # compares split, pools, features, weights, order

The fixture is built so both sides see one graph: album keys only (no fold), every fan on a buyer list of an owned item
(evalkit's admissibility), entity order = key order, popularity handed from TS (an input, not the thing under test)."""
import json, math, random, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.port012 import Port012, scatter
D = "/work/research/r3/fix-012/parity/"
NOW, DAY = 1_792_000_000_000, 86_400_000
PERSON = 1
SERVED = "unserved" not in sys.argv


FX = "big" if "big" in sys.argv else ""
FXN, TSN = f"fixture{'-' + FX if FX else ''}.json", f"ts{'-' + FX if FX else ''}.json"


def make(seed=7):
    # big (r3-fix-012): pools wider than the 400-row training cut, and orphan targets no walk or band reaches, so the
    # appended-target bug and the no-positive cases (mu/sd/omega over every case) are exercised; the small one never was
    big = FX == "big"
    NK, NF, GS, NMAX = (1500, 220, 500, 46) if big else (220, 70, 70, 22)
    r = random.Random(seed)
    keys = [f"a{1000 + i}" for i in range(NK)]
    band = {k: 1 + (i // 6) for i, k in enumerate(keys)}                     # 6 albums a band, 37 bands
    label = {k: (500 + (i // 30)) if i % 5 else 0 for i, k in enumerate(keys)}  # 4 in 5 labelled
    genre = {k: 1 + (label[k] % 4) if label[k] else 1 + (i % 3) for i, k in enumerate(keys)}
    items = {k: {"key": k, "type": "a", "id": int(k[1:]), "bandId": band[k], "artId": 0, "supporters": r.randrange(1, 200),
                 **({"labelId": label[k]} if label[k] else {}), "genreId": genre[k]} for k in keys}
    owned = keys[:24:2] + keys[60:70:3]
    pa = {k: NOW - r.randrange(100, 900) * DAY for k in owned}
    for k in owned[:6]:
        pa[k] = NOW - r.randrange(3, 85) * DAY                                 # the person's last-90-day targets
    wished = ["a1031", "a1047", "a1100"]
    fans = []
    for j in range(NF):
        g = j % 3
        pool = keys[g * GS:(g + 1) * GS + 10]
        n = r.randrange(6, NMAX)
        ks = r.sample(pool, n) + ([r.choice(owned)] if r.random() < 0.6 else [])
        ks = list(dict.fromkeys(ks))
        ts = sorted((NOW - r.randrange(1, 700) * DAY - r.randrange(DAY) for _ in ks), reverse=True)
        fans.append({"fanId": 101 + j, "items": [{"key": k, "month": int(pd.Timestamp(t, unit="ms").strftime("%Y%m")), "_t": t} for k, t in zip(ks, ts)]})
    seen = {i["key"] for f in fans for i in f["items"]}
    for k in keys:                       # every item on some page: a key on no page is an entity in TS only (no edge in evalkit)
        if k not in seen and k not in wished:
            f = fans[r.randrange(len(fans))]; t = f["items"][-1]["_t"] - DAY
            f["items"].append({"key": k, "month": int(pd.Timestamp(t, unit="ms").strftime("%Y%m")), "_t": t})
    if big:
        for j, f in enumerate(fans[:60]):    # an orphan as the fan's newest item: one holder, its own band, never in a pool
            k = f"a{5000 + j}"; t = f["items"][0]["_t"] + DAY
            items[k] = {"key": k, "type": "a", "id": 5000 + j, "bandId": 9000 + j, "artId": 0, "supporters": 3, "genreId": 1}
            f["items"].insert(0, {"key": k, "month": int(pd.Timestamp(t, unit="ms").strftime("%Y%m")), "_t": t})
    buyers = {}
    for f in fans:
        mine = [i["key"] for i in f["items"] if i["key"] in owned or i["key"] in wished]
        for k in mine or [r.choice(owned)]:
            buyers.setdefault(k, []).append(f["fanId"])
    bands = {str(b): {"id": b, "name": "", "kind": "artist", "releases": [{"key": f"a{(8000 if big else 1300) + 3 * n + m}", "releasedAt": NOW - (50 + m) * DAY} for m in range(3)]}
             for n, b in enumerate(sorted({band[k] for k in owned})[:2])}
    s = {"fanId": PERSON, "owned": owned, "purchasedAt": pa, "wished": wished, "followed": [101, 105, 110, 133],
         "negatives": {"items": [], "fans": []}, "buyers": buyers, "fans": [{"fanId": f["fanId"], "items": [{"key": i["key"], "month": i["month"]} for i in f["items"]]} for f in fans],
         "items": items, "bands": bands}
    times = {(f["fanId"], i["key"]): i["_t"] for f in fans for i in f["items"]}
    json.dump({"snapshot": s, "now": NOW, "times": [[a, b, t] for (a, b), t in times.items()]}, open(D + FXN, "w"))
    print("fixture:", len(fans), "fans,", len(keys), "albums,", len(owned), "owned; split test fans", sum(scatter(f["fanId"]) % 1000 < 200 for f in fans))


def world(fx):
    s = fx["snapshot"]
    rows = [(f, k, t, "p100") for f, k, t in fx["times"]]
    rows += [(f, k, NOW - 1000 * DAY, "list") for k, ids in s["buyers"].items() for f in ids]
    edges = pd.DataFrame(rows, columns=["fan", "key", "t", "src"])
    meta = []
    disc = {r["key"]: b["id"] for b in s["bands"].values() for r in b["releases"]}
    for k in list(s["items"]) + list(disc):
        it = s["items"].get(k, {"bandId": disc.get(k), "labelId": 0, "genreId": 0})
        meta.append((k, k, f"b{it['bandId']}", f"l{it['labelId']}" if it.get("labelId") else f"b{it['bandId']}", str(it.get("genreId") or "")))
    meta = pd.DataFrame(meta, columns=["key", "album", "band", "label", "genre"]).set_index("key")
    W = ek.World(PERSON, {k: s["purchasedAt"][k] for k in s["owned"]}, {k: NOW - 5 * DAY for k in s["wished"]}, edges, meta,
                 set(edges.fan), {f: NOW - 400 * DAY for f in s["followed"]}, "fixture")
    return W, s, disc


def check():
    from supply import extend
    fx = json.load(open(D + FXN)); ts = json.load(open(D + TSN))
    W, s, disc = world(fx)
    bad = []
    for kind, unit in (("albums", "album"), ("labels", "label")):
        T_ = ts[kind]
        G = ek.as_of(W, NOW, unit)
        if unit == "album":
            G, _ = extend(G, {k: (f"b{b}", None, NOW - 50 * DAY) for k, b in disc.items()})
        name = lambda e: G.ents[e]
        pop = dict(zip(T_["ents"], T_["pop"]))
        missing = [e for e in G.ents if e not in pop and (unit == "album" or e.startswith("l"))]
        assert not missing, (kind, "entities TS lacks", missing[:5])
        G.pop = np.array([pop.get(e, 1.0) for e in G.ents])
        m = Port012(W, G, W.follows, served=SERVED)
        # split
        py_tr = [(G.fans[f] if f >= 0 else PERSON, [name(e) for e in h], [name(e) for e in t]) for f, h, _, t, _ in m.cases]
        ts_tr = [(c["fan"], c["history"], c["targets"]) for c in T_["train"]]
        if [(a, sorted(b), sorted(c)) for a, b, c in py_tr] != [(a, sorted(b), sorted(c)) for a, b, c in ts_tr]:
            bad.append(f"{kind}: train split differs ({len(py_tr)} vs {len(ts_tr)} cases)")
        # training rows (TS traces training rows first, in case order, size 400)
        ts_rows = [r for r in T_["rows"] if r["size"] == 400]
        worst = 0.0
        for (E, R), r in zip([tr[0] for tr in m.train_rows], ts_rows):
            pe = [name(e) for e in E]
            if sorted(pe) != sorted(r["ents"]):
                bad.append(f"{kind}: pool differs for fan {r['fan']}: py-only {sorted(set(pe) - set(r['ents']))[:4]} ts-only {sorted(set(r['ents']) - set(pe))[:4]}"); continue
            Xt = np.array(r["x"]).reshape(len(r["ents"]), -1); at = {k: i for i, k in enumerate(r["ents"])}
            worst = max(worst, float(np.abs(R - Xt[[at[k] for k in pe]]).max()) if len(pe) else 0)
        if worst > 1e-9:
            bad.append(f"{kind}: training features differ, max |d| {worst:.3g}")
        m.fit(0.01, 120)
        for nm, a, b in (("mu", m.mu, T_["mu"]), ("sd", m.sd, T_["sd"]), ("w", m.w, T_["w"])):
            dd = float(np.abs(np.asarray(a) - np.asarray(b)).max())
            if dd > 1e-6:
                bad.append(f"{kind}: {nm} differs by {dd:.3g}")
        # serving
        hist = [e for e, at in W.owned.items() if at < NOW]
        c = ek.Case(PERSON, sorted({ek.unit_of(W, unit)(k) for k in hist}), [], -1, NOW)
        m.scores([c])
        E, R, v = m.last
        py = sorted(zip([name(e) for e in E], v), key=lambda x: (-x[1], G.ent_index[x[0]]))
        tsr = T_["ranked"]
        if [k for k, _ in py] != [k for k, _ in tsr]:
            bad.append(f"{kind}: serving order differs: py {[k for k, _ in py][:6]} ts {[k for k, _ in tsr][:6]} (n {len(py)} vs {len(tsr)})")
        else:
            dv = max(abs(a[1] - b[1]) for a, b in zip(py, tsr)) if py else 0
            if dv > 1e-6:
                bad.append(f"{kind}: serving scores differ by {dv:.3g}")
        print(f"{kind}: {len(ts_tr)} train cases, {len(ts_rows)} traced rows, serving {len(tsr)} ranked, top {[k for k, _ in tsr][:5]}")
    print("\n".join(bad) if bad else "PARITY OK: split, pools, features (1e-9), mu/sd/w (1e-6), serving order and scores")
    return not bad


if __name__ == "__main__":
    make() if sys.argv[1] == "make" else sys.exit(0 if check() else 1)
