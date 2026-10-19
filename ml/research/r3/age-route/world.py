"""evalkit.load_world's World for the round-3 pin, read with SQLite's json1 instead of json.loads per answer (the pin is
11 GB; load_world does not fit 3 GB). Same rules: p100 edges dated by `purchased` (the person's own page excluded), the
export's 20-item pages for fans without an exact page, dated buyer-list memberships (only the lists of the person's owned
or wished items are kept: as_of uses no other list), meta first non-null newest answer first.
    ml/bin/py research/r3/age-route/world.py      -> out/W.pkl   (self-check: compares with load_world on a small prefix)"""
import os, pickle, sqlite3, sys, time
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.bpdata import load_export

PIN = os.environ.get("BP_PIN", "/work/data/snapshots/crawl-20261018T183556.db")
OUT = "/work/research/r3/age-route/out/"
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
J = lambda f: f"json_extract(j.value,'$.{f}')"


def _ms(s: pd.Series) -> np.ndarray:
    d = pd.to_datetime(s, format="%d %b %Y %H:%M:%S %Z", utc=True)
    return ((d - pd.Timestamp(0, tz="UTC")) // pd.Timedelta(milliseconds=1)).values.astype(np.int64)


def build(pin=PIN, max_id=None):
    x = load_export()
    person = x.fan_id
    con = sqlite3.connect(f"file:{pin}?mode=ro", uri=True)
    lim = f" and r.id <= {int(max_id)}" if max_id else ""
    q = (f"select {J('fan_id')}, {J('tralbum_type')} || {J('tralbum_id')}, {J('purchased')}, {J('album_id')}, {J('band_id')}, "
         f"{J('label_id')}, {J('genre_id')} from responses r, json_each(r.body,'$.items') j "
         f"where r.endpoint = ? and r.outcome = 'ok'{lim} order by r.fetched_at desc, r.id desc")
    it = pd.DataFrame(con.execute(q, ("collection_items",)).fetchall(), columns=["fan", "key", "purchased", "album", "band", "label", "genre"], dtype=object)
    log("collection items", len(it))
    wi = pd.DataFrame(con.execute(q.replace("purchased", "added"), ("wishlist_items",)).fetchall(), columns=["fan", "key", "added", "album", "band", "label", "genre"], dtype=object)
    meta_rows = pd.concat([it[["key", "album", "band", "label", "genre"]], wi[["key", "album", "band", "label", "genre"]]])
    owned = {r.key: int(r.purchased_at) for r in x.owned.itertuples() if r.purchased_at == r.purchased_at}
    wished = {k: 0 for k in x.wished}
    w = wi[(wi.fan.astype(np.int64) == person) & wi.added.notna()]
    for k, t in zip(w.key, _ms(w.added)):
        wished[k] = max(wished.get(k, 0), int(t))
    p = it[(it.fan.astype(np.int64) != person) & it.purchased.notna()]
    E = [pd.DataFrame({"fan": p.fan.astype(np.int64).values, "key": p.key.values, "t": _ms(p.purchased), "src": "p100"})]
    pages100 = set(E[0].fan.unique())
    del it
    ex = x.edges[(x.edges.fan_id != person) & ~x.edges.fan_id.isin(pages100) & x.edges.month.notna() & (x.edges.month != 0)]
    E.append(pd.DataFrame({"fan": ex.fan_id.astype(np.int64).values, "key": ex.key.values, "t": [ek._month_end(m) for m in ex.month], "src": "p20"}))
    mine = set(owned) | set(wished)
    lists = []
    for rid, tt, ti in con.execute(f"select r.id, json_extract(r.params,'$.tralbum_type'), json_extract(r.params,'$.tralbum_id') from responses r where r.endpoint='collectors' and r.outcome='ok'{lim}"):
        if f"{tt}{ti}" in mine:
            lists.append((rid, f"{tt}{ti}"))
    rows = []
    for rid, key in lists:
        for f, md in con.execute("select json_extract(j.value,'$.fan_id'), json_extract(j.value,'$.mod_date') from responses r, json_each(coalesce(json_extract(r.body,'$.thumbs'), json_extract(r.body,'$.results'))) j where r.id = ?", (rid,)):
            if md and int(f) != person:
                rows.append((int(f), key, md))
    L = pd.DataFrame(rows, columns=["fan", "key", "md"])
    E.append(pd.DataFrame({"fan": L.fan.values, "key": L.key.values, "t": _ms(L.md), "src": "list"}))
    edges = pd.concat(E, ignore_index=True).sort_values("t", kind="stable").drop_duplicates(["fan", "key", "src"]).reset_index(drop=True)
    log("edges", len(edges), edges.src.value_counts().to_dict(), "lists of the person's items", len(lists))
    # meta: first non-null value per key and field, newest answer first (load_world's note()), then the export's bands
    bad = {None, "None", "", 0, "0"}
    meta = {}
    for col in ("album", "band", "label", "genre"):
        s = meta_rows[["key", col]]
        s = s[~s[col].isin(bad) & s[col].notna()]
        if col == "album":
            s = s.assign(album="a" + s.album.astype(str))
        meta[col] = s.drop_duplicates("key").set_index("key")[col].astype(str).to_dict()
    for r in x.items.itertuples():
        if r.band_id not in bad and r.band_id == r.band_id:
            meta["band"].setdefault(r.key, str(r.band_id))
    for k, b in x.raw["storage"][f"collection:{person}"].get("bandIds", {}).items():
        if b not in bad:
            meta["band"].setdefault(k, str(b))
    fold_art = ek._art_fold(x.items)
    keys = set(edges.key) | set(owned) | set(wished)
    recs = []
    for k in keys:
        album = k if k[0] == "a" else meta["album"].get(k) or fold_art(k)
        band = meta["band"].get(k) or meta["band"].get(album) or f"?{k}"
        label = meta["label"].get(k) or meta["label"].get(album)
        recs.append((k, album, f"b{band}", f"l{label}" if label else f"b{band}", meta["genre"].get(k) or meta["genre"].get(album) or ""))
    meta_df = pd.DataFrame(recs, columns=["key", "album", "band", "label", "genre"]).set_index("key")
    follows = {}
    for (b,) in con.execute(f"select body from responses r where endpoint='following_fans' and outcome='ok' and json_extract(params,'$.fan_id') = {person}{lim}"):
        import json
        for f in json.loads(b).get("followeers", []):
            tok = str(f.get("token", "")).split(":")[0]
            follows[int(f["fan_id"])] = int(tok) * 1000 if tok.isdigit() else 0
    shared = x.fans.loc[x.fans.source == "buyers", "shared"].dropna()
    return ek.World(person, owned, wished, edges, meta_df, pages100, follows, pin, int(shared.min()) if len(shared) else 1)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "check":   # parity with load_world on the first 1,500 answers
        import shutil
        tmp = "/tmp/prefix.db"
        c = sqlite3.connect(tmp); c.execute(f"ATTACH 'file:{PIN}?mode=ro' AS p"); c.execute("CREATE TABLE responses AS SELECT * FROM p.responses WHERE id <= 6000"); c.commit(); c.close()
        A = ek.load_world(tmp); B = build(tmp)
        A.edges = A.edges[(A.edges.src != "list") | A.edges.key.isin(set(A.owned) | set(A.wished))]
        ka = A.edges.sort_values(["fan", "key", "src"]).reset_index(drop=True); kb = B.edges.sort_values(["fan", "key", "src"]).reset_index(drop=True)
        assert len(ka) == len(kb) and (ka[["fan", "key", "t", "src"]].values == kb[["fan", "key", "t", "src"]].values).all(), (len(ka), len(kb))
        mm = A.meta.sort_index().equals(B.meta.sort_index()); Am = A.meta.sort_index(); Bm = B.meta.reindex(Am.index); dd = (Am != Bm).any(axis=1); print(Am[dd].head(8)); print(Bm[dd].head(8))
        diff = (A.meta.sort_index() != B.meta.reindex(A.meta.sort_index().index)).sum().to_dict()
        assert A.pages100 == B.pages100 and A.owned == B.owned and A.wished == B.wished and A.follows == B.follows
        print("edges identical", len(ka), "meta identical", mm, diff); sys.exit()
    W = build()
    pickle.dump(W, open(OUT + "W.pkl", "wb"))
    log("saved", len(W.pages100), "paged fans", len(W.meta), "keys")
