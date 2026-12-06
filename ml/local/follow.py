"""Fans to follow (spec 030): for each listed fan, the fans whose purchases they would most often go on to buy, written beside the
night's list as `fans` in recs/<fan>.json.

A pair (user p, fan F) is scored by a model of F's precision for p: of F's purchases p did not own yet, the share p bought or
wishlisted after F. The model is trained each night on stand-in users as of a year before the release (labels: the next nine
months, with three more for the user to act) and applied as of the release. Measured 2026-12-05 on release v23 (spec 030).

  python ml/local/follow.py --fans 1,2        BANDPASS_DATA: the night's folder (dataset/v*, archive.db, recs/)

What it prints goes to the night's log: counts and times, never a fan's name or id (BP-6)."""
import argparse, json, os, re, sqlite3, sys, time, zlib
import duckdb, numpy as np, pandas as pd, scipy.sparse as sp
from sklearn.ensemble import HistGradientBoostingRegressor

DAY, YEAR = 86_400_000, 365 * 86_400_000
TOP = 200            # entries a night writes; the phone leaves out what was removed (spec 030 out of scope)
STANDINS = 200       # stand-in users the scorer is trained on
MIN_YEAR = 12        # a candidate buys at least once a month
WORDS = 100
SPACE, UNSEEN = re.compile(r"[\s  -     　]+"), re.compile(r"[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁠-⁯﻿]")
FEATURES = ["shared", "idf_shared", "shared1", "h3", "h1", "hq", "rev3", "h3_idf", "h_decay", "n3", "n1", "nq", "size_f", "tot3", "tot1", "yr", "q90",
            "mainstream", "early", "band1", "size_p", "yr_p", "r3", "r1", "rq", "cos", "sf", "sp", "bandr", "revr", "idfr",
            "rp_mean", "rp_1k", "rp_10k", "rp_mass", "rp_1kr", "rp_10kr", "rp_massr"]


def words(s) -> str: return UNSEEN.sub("", SPACE.sub(" ", s)).strip()[:WORDS] if isinstance(s, str) else ""


def load(c, tables):
    """The release's tables as the scorer reads them: one row per fan and album (a track with no album is its own), its first time."""
    t = lambda name: f"'{os.path.join(tables, name + '.parquet')}'"
    c.sql(f"create table fb as select fan_id, coalesce(album, -item_id)::bigint k, min(band_id) band, min(coalesce(purchased, added))::bigint t from {t('collection')} where coalesce(purchased, added) is not null group by all")
    # Spec 030: how many purchases the phone will download for a fan: Bandcamp lists albums and tracks that are neither private nor hidden.
    c.sql(f"create table bought as select fan_id, count(*) n from {t('collection')} where item_type in ('a', 't') group by fan_id")
    c.sql(f"create table wl as select fan_id, coalesce(album, -item_id)::bigint k, min(added)::bigint t from {t('wishlist')} where added is not null group by all")
    c.sql(f"create table fans as select fan_id, complete, last_fetched, is_person, bucket from {t('fans')}")
    c.sql(f"create table follows as select fan_id, other_id from {t('follows')} where relation = 'following_fans'")
    c.sql(f"create table seen as select fan_id, max(last_rid) rid from {t('memberships')} group by 1")
    c.sql("create table prior as select fan_id, k, t, row_number() over (partition by k order by t, fan_id) - 1 prior from fb")


def pairs(c, users, C, E, H, min_year=MIN_YEAR):
    """Features of (p, F) as of C for every F with an album in common with p by C; labels from F's buys in (C, E], p's up to H."""
    c.sql(f"create or replace temp table P as select unnest({list(map(int, users))}::bigint[]) p")
    c.sql(f"create or replace temp table popc as select k, count(*) df from fb where t <= {C} group by k")
    c.sql(f"""create or replace temp table me as select p, k, min(t) tp from (select fan_id p, k, t from fb join P on fan_id = p
        union all select fan_id, k, t from wl join P on fan_id = p) where t <= {H} group by p, k""")
    c.sql(f"""create or replace temp table F as select fan_id F,
        count(*) filter (where t <= {C}) size_f, count(*) filter (where t > {C - 3 * YEAR} and t <= {C - 30 * DAY}) tot3,
        count(*) filter (where t > {C - YEAR} and t <= {C - 30 * DAY}) tot1, count(*) filter (where t > {C - YEAR} and t <= {C}) yr,
        count(*) filter (where t > {C - 90 * DAY} and t <= {C}) q90, count(*) filter (where t > {C} and t <= {E}) totE,
        count(*) filter (where t > {C - 91 * DAY} and t <= {C - 14 * DAY}) totq,
        avg(ln(coalesce(df, 1))) filter (where t > {C - YEAR} and t <= {C}) mainstream, avg(ln(1 + prior)) filter (where t > {C - YEAR} and t <= {C}) early
        from prior left join popc using (k) group by 1 having yr >= {min_year}""")
    c.sql(f"""create or replace temp table J as select me.p, fb.fan_id F, fb.k, fb.t tf, me.tp, coalesce(popc.df, 1) df
        from me join fb using (k) left join popc using (k) join F on F.F = fb.fan_id where fb.fan_id <> me.p""")
    n = c.sql("select count(*) from fans").fetchall()[0][0] or 1
    c.sql(f"""create or replace temp table pf as select p, F,
        count(*) filter (where tf <= {C} and tp <= {C}) shared, sum(ln({n}.0 / df)) filter (where tf <= {C} and tp <= {C}) idf_shared,
        count(*) filter (where tf <= {C} and tp <= {C} and tf > {C - YEAR}) shared1,
        count(*) filter (where tf > {C - 3 * YEAR} and tf <= {C - 30 * DAY} and tp > tf and tp <= {C}) h3,
        count(*) filter (where tf > {C - YEAR} and tf <= {C - 30 * DAY} and tp > tf and tp <= {C}) h1,
        count(*) filter (where tf > {C - 3 * YEAR} and tf <= {C - 30 * DAY} and tp <= tf) al3,
        count(*) filter (where tf > {C - YEAR} and tf <= {C - 30 * DAY} and tp <= tf) al1,
        count(*) filter (where tf > {C - 3 * YEAR} and tf <= {C} and tp < tf) rev3,
        sum(ln({n}.0 / df)) filter (where tf > {C - 3 * YEAR} and tf <= {C - 30 * DAY} and tp > tf and tp <= {C}) h3_idf,
        sum(exp(-({C} - tf) / {YEAR}::double)) filter (where tf <= {C - 30 * DAY} and tp > tf and tp <= {C}) h_decay,
        count(*) filter (where tf > {C - 91 * DAY} and tf <= {C - 14 * DAY} and tp > tf and tp <= {C}) hq,
        count(*) filter (where tf > {C - 91 * DAY} and tf <= {C - 14 * DAY} and tp <= tf) alq,
        count(*) filter (where tf > {C} and tf <= {E} and tp > tf) hE, count(*) filter (where tf > {C} and tf <= {E} and tp <= tf) alE
        from J group by p, F""")
    c.sql(f"create or replace temp table pb as select distinct P.p, fb.band from fb join P on fb.fan_id = P.p where fb.t <= {C} and fb.band is not null")
    c.sql(f"""create or replace temp table bf as select pb.p, fb.fan_id F, count(*) band1 from fb join F on F.F = fb.fan_id join pb on pb.band = fb.band
        where fb.t > {C - YEAR} and fb.t <= {C} and fb.fan_id <> pb.p group by 1, 2""")
    c.sql(f"create or replace temp table ps as select p, count(*) filter (where tp <= {C}) size_p, count(*) filter (where tp > {C - YEAR} and tp <= {C}) yr_p from me group by p")
    return c.sql("""select pf.*, F.size_f, F.tot3, F.tot1, F.yr, F.q90, F.mainstream, F.early, coalesce(bf.band1, 0) band1, ps.size_p, ps.yr_p,
        F.tot3 - pf.al3 n3, F.tot1 - pf.al1 n1, F.totq - pf.alq nq, F.totE - pf.alE nE
        from pf join F using (F) left join bf using (p, F) join ps using (p) where pf.shared >= 1 order by p, F""").df()


def walk(c, C, users, frame, beta=0.5):
    """How each user's RP3beta as of C (the user's own row left out) ranks each F's last-year buys: mean percentile, count in the top
    1,000 and 10,000, and the score mass in the top 100,000."""
    r = c.sql(f"select fan_id, k, t from fb where t <= {C}").fetchnumpy()
    ks, ki = np.unique(r["k"], return_inverse=True); deg = np.bincount(ki); keep = deg >= 2
    remap = np.full(len(ks), -1); remap[keep] = np.arange(keep.sum()); ii = remap[ki]; ok = ii >= 0
    fs, fi = np.unique(r["fan_id"], return_inverse=True)
    def matrix(mask):
        m = sp.csr_matrix((np.ones(mask.sum(), np.float32), (fi[mask], ii[mask])), shape=(len(fs), keep.sum())); m.sum_duplicates(); m.data[:] = 1; return m
    X, Yl = matrix(ok), matrix(ok & (r["t"] > C - YEAR))
    degi, degf = np.maximum(np.asarray(X.sum(0)).ravel(), 1), np.maximum(np.asarray(X.sum(1)).ravel(), 1)
    XT, cnt = X.T.tocsr(), np.maximum(np.asarray(Yl.sum(1)).ravel(), 1)
    fpos, kpos = pd.Series(np.arange(len(fs)), index=fs), pd.Series(remap, index=ks)
    hist = c.sql(f"select fan_id p, k from (select fan_id, k, t from fb union all select fan_id, k, t from wl) where t <= {C} and fan_id in (select p from P)").df()
    hist["i"] = kpos.reindex(hist.k).values; hist = hist[hist.i >= 0].astype({"i": int})
    out = []
    for s0 in range(0, len(users), 100):
        ps = list(users[s0:s0 + 100]); col = {p: j for j, p in enumerate(ps)}; h = hist[hist.p.isin(ps)]
        H = sp.csr_matrix((np.ones(len(h), np.float32), (h.i.values, h.p.map(col).values)), shape=(X.shape[1], len(ps)))
        w = X @ (sp.diags(1 / degi) @ H).toarray()
        for p, j in col.items():
            if p in fpos.index: w[fpos[p], j] = 0
        s = (XT @ (w / degf[:, None])) / (degi ** beta)[:, None]
        s[h.i.values, h.p.map(col).values] = -np.inf
        rank = np.empty(s.shape, np.float32); order = np.argsort(-s, axis=0)
        for j in range(len(ps)): rank[order[:, j], j] = np.arange(s.shape[0])
        m = (Yl @ (1 - rank / s.shape[0])) / cnt[:, None]
        t1k, t10k = Yl @ (rank < 1000).astype(np.float32), Yl @ (rank < 10000).astype(np.float32)
        mass = Yl @ np.where(rank < 100_000, s, 0).astype(np.float32)
        sub = frame[frame.p.isin(ps) & frame.F.isin(fpos.index)]; fr, jc = fpos[sub.F].values, sub.p.map(col).values
        out.append(pd.DataFrame({"p": sub.p.values, "F": sub.F.values, "rp_mean": m[fr, jc], "rp_1k": t1k[fr, jc], "rp_10k": t10k[fr, jc], "rp_mass": mass[fr, jc]}))
    d = frame.merge(pd.concat(out) if out else pd.DataFrame(columns=["p", "F", "rp_mean", "rp_1k", "rp_10k", "rp_mass"]), on=["p", "F"], how="left")
    return ratios(d)


def ratios(d):
    d = d.fillna({x: 0 for x in ["idf_shared", "h3_idf", "h_decay", "early", "mainstream", "rp_mean", "rp_1k", "rp_10k", "rp_mass"]})
    d["r3"], d["r1"], d["rq"] = d.h3 / (d.n3 + 1), d.h1 / (d.n1 + 1), d.hq / (d.nq.clip(lower=0) + 1)
    d["cos"] = d.shared / np.sqrt(d.size_p * d.size_f.clip(lower=1))
    d["sf"], d["sp"], d["bandr"], d["revr"] = d.shared / d.size_f.clip(lower=1), d.shared / d.size_p, d.band1 / d.yr, d.rev3 / (d.tot3 + 1)
    d["idfr"] = d.idf_shared / d.size_f.clip(lower=1)
    for x in ["rp_1k", "rp_10k", "rp_mass"]: d[x + "r"] = d[x] / d.yr
    return d


def standins(c, C, now, listed, n=STANDINS):
    """Fans with fresh complete pages in the train and val buckets, never the locked one or a listed fan, active the year either side of C."""
    return [r[0] for r in c.sql(f"""select fan_id from fans join (select fan_id, count(*) filter (where t <= {C - YEAR}) s0,
        count(*) filter (where t > {C - YEAR} and t <= {C}) y1, count(*) filter (where t > {C}) y2 from fb group by 1) using (fan_id)
        where bucket in ('train', 'val') and complete and last_fetched >= {now - 35 * DAY} and not is_person and fan_id not in ({','.join(map(str, listed))})
          and s0 between 150 and 5000 and y1 >= 20 and y2 >= 20 order by hash(fan_id) limit {n}""").fetchall()]


def train(c, now, listed, say, n=STANDINS):
    C = now - YEAR; who = standins(c, C, now, listed, n)
    if not who: raise RuntimeError("no stand-in users")
    d = pairs(c, who, C, C + 273 * DAY, now); d = d[d.nE > 0]
    keep = (d.hE > 0) | (np.random.default_rng(0).random(len(d)) < 0.2)                 # every pair with a hit, a fifth of the rest weighed back up
    d = walk(c, C, who, d[keep].copy()); w = np.where(d.hE > 0, 1.0, 5.0) * d.nE
    leaf = int(min(1000, max(20, len(d) // 1000)))
    m = HistGradientBoostingRegressor(loss="poisson", learning_rate=0.05, max_iter=400, max_leaf_nodes=63, min_samples_leaf=leaf, l2_regularization=1.0, early_stopping=False, random_state=0)
    m.fit(d[FEATURES], d.hE / d.nE, sample_weight=w)
    say(f"follow trained on {len(who)} stand-ins, {len(d)} pairs")
    return m


def names(c, archive, fan_ids):
    """Username and name per fan, off the buyer-list answer that last named them. Fans no answer names are left out (spec 030 AC-2)."""
    if not fan_ids: return {}
    rows = c.sql(f"select fan_id, rid from seen where fan_id in ({','.join(map(str, fan_ids))})").fetchall()
    want = {}
    for f, rid in rows: want.setdefault(int(rid), set()).add(int(f))
    db = sqlite3.connect(f"file:{archive}?mode=ro", uri=True); got = {}
    try:
        for rid, fs in want.items():
            row = db.execute("select body from responses where id = ?", (rid,)).fetchone()
            if not row: continue
            stack = [json.loads(zlib.decompress(row[0]))]
            while stack:
                x = stack.pop()
                if isinstance(x, dict):
                    if x.get("fan_id") in fs and isinstance(x.get("username"), str) and re.fullmatch(r"[A-Za-z0-9_-]{1,64}", x["username"]):
                        img = x.get("image_id")      # the fan's photo on bcbits; 0 for none
                        got[x["fan_id"]] = (x["username"], words(x.get("name")) or x["username"], img if type(img) is int and 0 < img < 2**53 else 0)
                    stack.extend(x.values())
                elif isinstance(x, list): stack.extend(x)
    finally: db.close()
    return got


def run(data, fans, now=None, say=print):
    t0 = time.time(); now = now or int(time.time() * 1000)
    releases = sorted((p for p in os.listdir(os.path.join(data, "dataset")) if re.fullmatch(r"v\d+", p)), key=lambda v: int(v[1:]))
    tables = os.path.join(data, "dataset", releases[-1], "tables")
    have = [f for f in fans if os.path.exists(os.path.join(data, "recs", f"{f}.json"))]
    if not have: say(f"follow: 0 of {len(fans)} listed fans have a list"); return 0
    c = duckdb.connect(); c.sql("set memory_limit = '6GB'"); load(c, tables)       # the night's container holds every step at 32 GB
    end = c.sql(f"select max(t) from fb where t <= {now}").fetchall()[0][0]               # the release's newest purchase
    m = train(c, end, fans, say)
    d = walk(c, end, have, pairs(c, have, end, end, end))
    d = d[~d.F.isin([r[0] for r in c.sql("select other_id from follows where fan_id in (select p from P)").fetchall()]) & ~d.F.isin(fans)]
    d["score"] = m.predict(d[FEATURES])
    for p in have:
        g = d[(d.p == p) & ~d.F.isin(c.sql(f"select other_id from follows where fan_id = {p}").fetchnumpy()["other_id"])].nlargest(TOP * 2, "score")
        known = names(c, os.path.join(data, "archive.db"), g.F.astype(int).tolist())
        n = dict(c.sql(f"select fan_id, n from bought where fan_id in ({','.join(map(str, g.F.astype(int).tolist()) or ['0'])})").fetchall())
        entries = [{"fan_id": int(r.F), "username": known[int(r.F)][0], "name": known[int(r.F)][1], "score": round(float(r.score), 5), "before": int(r.h3), "per_year": int(r.yr), "image_id": known[int(r.F)][2], "bought": int(n.get(int(r.F), 0))}
                   for r in g.itertuples() if int(r.F) in known][:TOP]
        path = os.path.join(data, "recs", f"{p}.json")
        with open(path) as f: j = json.load(f)
        j["fans"] = entries
        with open(path + ".tmp", "w") as f: json.dump(j, f)
        os.replace(path + ".tmp", path)        # whole or not at all: the list stays as the predict step made it
    say(f"follow: {len(have)} of {len(fans)} listed fans, {time.time() - t0:.0f}s")
    return 0


if __name__ == "__main__":
    a = argparse.ArgumentParser(); a.add_argument("--fans", required=True)
    args = a.parse_args()
    sys.exit(run(os.environ.get("BANDPASS_DATA") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data"), [int(f) for f in args.fans.split(",") if f]))
