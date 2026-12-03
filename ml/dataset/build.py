"""Build the Bandpass research dataset: crawl snapshot -> versioned Parquet tables, a data card and loud checks.

    ml/bin/py dataset/build.py [--snapshot PATH] [--upto ID] [--out DIR] [--workers N] [--version vN]

Two stages, both incremental:
1. parse: every response is parsed once into parts/<table>/c<chunk>.parquet, chunks of CHUNK response ids. The crawl only
   appends to `responses`, so a chunk whose last id is at or below the source's max id is sealed and never re-read; the
   open tail chunk is re-parsed on the next run.
2. release: every table is re-derived from the parts (dedup, folds, joins with the jobs' provenance and the sampling
   designs), checked, and written to <out>/<version>/ with manifest.json, DATACARD.md and a copy of bench.py.

Reads snapshots only (never the live crawl.db). Keeps Bandcamp's numeric ids and drops every name and free text at parse.
"""
from __future__ import annotations
import argparse, csv, glob, hashlib, json, os, shutil, sqlite3, sys, time
from multiprocessing import Pool

import numpy as np
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from lib.body import text   # bodies are stored deflated (ml/AFTER-R3.md)
import pandas as pd

ML = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HERE = os.path.dirname(os.path.abspath(__file__))
CHUNK = 1000
FMT = "%d %b %Y %H:%M:%S GMT"
t0 = time.time()
import resource
log = lambda *a: print(f"[{time.time() - t0:6.0f}s {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2**20:4.1f} GB]", *a, flush=True)

# Fields kept from a collection or wishlist item. Everything else (titles, names, urls, gift fields, `why`, prices) is dropped.
ITEM = ("fan_id", "tralbum_type", "tralbum_id", "album_id", "band_id", "label_id", "genre_id", "purchased", "added",
        "sale_item_type", "also_collected_count", "featured_track", "is_private", "hidden")


def _int(v):
    try:
        return None if v in (None, "", "None") else int(v)
    except (TypeError, ValueError):
        return None


def _dates(s: pd.Series) -> pd.Series:
    """Bandcamp's 'dd Mon yyyy hh:mm:ss GMT' -> ms since epoch (Int64, null when absent)."""
    d = pd.to_datetime(s, format=FMT, errors="coerce", utc=True)
    v = (d - pd.Timestamp(0, tz="UTC")) // pd.Timedelta(milliseconds=1)  # unit-proof: pandas may parse to us or ns
    return v.astype("Int64")


# ---------------------------------------------------------------- stage 1: parse

TEXT = ("endpoint", "kind", "src", "item_type", "tralbum_type", "sale_item_type", "relation", "tag", "slice", "title", "artist")
# 021: an album's own catalogue fields, kept by album for the lists a device draws (and 020's index). A part, never a
# release table: a release holds no text. No fan id, no URL. An item a fan's page flags private or hidden names its album like
# any other since 2026-12-03 (the person's call; spec 024 change 6: such items are kept from the handover on, and used).
WORDS = ["rid", "album_id", "band_id", "title", "artist", "art_id", "track_id", "src"]
# 020: `src` is `details` (the album's own answer), `page` (an album item on a fan's page) or `track` (a track bought on its
# own names its album, and stands as its lead track); readers take them in that order. A track with no album is a release
# of its own and has its own part, by track id: track and album ids are separate numbers and must never share a column.
SINGLES = ["rid", "track_id", "band_id", "title", "artist", "art_id", "src"]


def parse_chunk(args):
    """Parse responses with ids in [lo, hi] into one parquet per table under parts/."""
    src, parts, lo, hi = args
    con = sqlite3.connect(f"file:{src}?mode=ro", uri=True)
    T = {k: [] for k in ("resp", "coll", "wish", "pages", "tracks", "members", "lists", "details", "tags", "bands",
                         "disc", "roster", "follows", "discover")}
    words = {}   # (album, src) -> row: one row an album and source a chunk, the newest answer's

    def word(rid, album, band, title, artist, art, track, src):
        album = _int(album)
        if album and isinstance(title, str) and title.strip():
            words[(album, src)] = (rid, album, _int(band), title[:200], artist[:200] if isinstance(artist, str) else None, _int(art), _int(track), src)
    singles = {}   # (track, src) -> row

    def single(rid, track, band, title, artist, art, src):
        track = _int(track)
        if track and isinstance(title, str) and title.strip():
            singles[(track, src)] = (rid, track, _int(band), title[:200], artist[:200] if isinstance(artist, str) else None, _int(art), src)
    for rid, ep, params, at, body in con.execute(
            "select id, endpoint, params, fetched_at, body from responses where id between ? and ? and outcome = 'ok'", (lo, hi)):
        try:
            p, b = json.loads(params), json.loads(text(body))
        except ValueError:
            continue
        deep = int(bool(p.get("older_than_token") or p.get("token")))
        T["resp"].append((rid, ep, at, deep))
        if ep in ("collection_items", "wishlist_items"):
            items = b.get("items") or []
            fan = _int(p.get("fan_id"))
            T["pages"].append((rid, ep[:4], fan, len(items), bool(b.get("more_available"))))
            tab = T["coll" if ep == "collection_items" else "wish"]
            for pos, it in enumerate(items):
                tab.append((rid, pos) + tuple(it.get(k) for k in ITEM))
                if it.get("tralbum_type") == "a":
                    word(rid, it.get("tralbum_id"), it.get("band_id"), it.get("item_title"), it.get("band_name"), it.get("item_art_id"), it.get("featured_track"), "page")
                elif it.get("tralbum_type") == "t" and _int(it.get("album_id")):
                    word(rid, it.get("album_id"), it.get("band_id"), it.get("album_title"), it.get("band_name"), it.get("item_art_id"), it.get("tralbum_id"), "track")
                elif it.get("tralbum_type") == "t":
                    single(rid, it.get("tralbum_id"), it.get("band_id"), it.get("item_title"), it.get("band_name"), it.get("item_art_id"), "page")
            for k, tl in (b.get("tracklists") or {}).items():
                if k[:1] == "a" and isinstance(tl, list):
                    for t in tl:
                        tab2 = T["tracks"]
                        tab2.append((rid, _int(t.get("id")), int(k[1:]), _int(t.get("track_number")), t.get("duration"), "page"))
        elif ep == "collectors":
            th = b.get("thumbs") or b.get("results") or []
            ty, iid = p.get("tralbum_type"), _int(p.get("tralbum_id"))
            T["lists"].append((rid, ty, iid, len(th), bool(b.get("more_thumbs_available")), len(b.get("reviews") or []), deep))
            for pos, t in enumerate(th):
                T["members"].append((rid, ty, iid, _int(t.get("fan_id")), t.get("mod_date"), _int(t.get("featured_track_id")), pos))
        elif ep == "tralbum_details":
            band = (b.get("band") or {}).get("band_id")
            T["details"].append((rid, b.get("type") or p.get("tralbum_type"), _int(b.get("id")), _int(b.get("album_id")), _int(band),
                                 _int(b.get("label_id")), _int(b.get("release_date")), _int(b.get("featured_track_id")),
                                 len(b.get("tracks") or []), bool(b.get("is_preorder")), bool(b.get("free_download"))))
            if (b.get("type") or p.get("tralbum_type")) == "a":
                word(rid, b.get("id"), band, b.get("title"), b.get("tralbum_artist"), b.get("art_id"), b.get("featured_track_id"), "details")
            elif (b.get("type") or p.get("tralbum_type")) == "t" and not _int(b.get("album_id")):
                single(rid, b.get("id"), band, b.get("title"), b.get("tralbum_artist"), b.get("art_id"), "details")
            for t in b.get("tags") or []:
                if t.get("norm_name"):
                    T["tags"].append((rid, b.get("type") or p.get("tralbum_type"), _int(b.get("id")), t["norm_name"], bool(t.get("isloc"))))
            for t in b.get("tracks") or []:
                T["tracks"].append((rid, _int(t.get("track_id")), _int(t.get("album_id")) or (_int(b.get("id")) if b.get("type") == "a" else None),
                                    _int(t.get("track_num")), t.get("duration"), "details"))
        elif ep == "band_details":
            bid = _int(b.get("id")) or _int(p.get("band_id"))
            arts = b.get("artists") or []
            disc = b.get("discography") or []
            T["bands"].append((rid, bid, len(arts) > 0, len(disc)))
            for d in disc:
                T["disc"].append((rid, bid, (d.get("item_type") or "?")[:1], _int(d.get("item_id")), _int(d.get("band_id")), d.get("release_date")))
            for a in arts:
                T["roster"].append((rid, bid, _int(a.get("id"))))
        elif ep in ("following_fans", "followers", "following_bands"):
            fan = _int(p.get("fan_id"))
            for f in b.get("followeers") or []:
                other = _int(f.get("band_id")) if ep == "following_bands" else _int(f.get("fan_id"))
                T["follows"].append((rid, ep, fan, other, f.get("date_followed")))
        elif ep == "discover":
            tag = ",".join(p.get("tag_norm_names") or [])
            for pos, r in enumerate(b.get("results") or []):
                T["discover"].append((rid, tag, p.get("slice"), pos, (r.get("item_type") or "?")[:1], _int(r.get("item_id")),
                                      _int(r.get("band_id")), r.get("release_date")))
    cols = {
        "resp": ["rid", "endpoint", "fetched_at", "deep"],
        "coll": ["rid", "pos"] + list(ITEM), "wish": ["rid", "pos"] + list(ITEM),
        "pages": ["rid", "kind", "fan_id", "n", "more"],
        "tracks": ["rid", "track_id", "album_id", "track_num", "duration", "src"],
        "members": ["rid", "item_type", "item_id", "fan_id", "mod_date", "featured_track_id", "pos"],
        "lists": ["rid", "item_type", "item_id", "n", "more", "n_reviews", "deep"],
        "details": ["rid", "item_type", "item_id", "album_id", "band_id", "label_id", "release_date_s", "featured_track_id", "n_tracks", "is_preorder", "free_download"],
        "tags": ["rid", "item_type", "item_id", "tag", "is_loc"],
        "bands": ["rid", "band_id", "is_label", "n_discography"],
        "disc": ["rid", "band_id", "item_type", "item_id", "artist_band_id", "release_date"],
        "roster": ["rid", "label_id", "artist_id"],
        "follows": ["rid", "relation", "fan_id", "other_id", "date_followed"],
        "discover": ["rid", "tag", "slice", "pos", "item_type", "item_id", "band_id", "release_date"],
        "words": WORDS, "singles": SINGLES,
    }
    T["words"] = list(words.values()); T["singles"] = list(singles.values())
    for name, rows in T.items():
        df = pd.DataFrame(rows, columns=cols[name])
        for c in ("purchased", "added", "mod_date", "date_followed", "release_date"):
            if c in df:
                df[c] = _dates(df[c].astype("string"))
        for c in ("is_private", "hidden"):
            if c in df:
                df[c] = df[c].map(lambda v: None if v is None else bool(v)).astype("boolean")
        for c in df.columns:
            if df[c].dtype == object and c not in TEXT:
                v = pd.to_numeric(df[c], errors="coerce")
                df[c] = v if c == "duration" else v.astype("Int64")
        d = os.path.join(parts, name); os.makedirs(d, exist_ok=True)
        # Written whole: a sealed chunk is parsed again for a table it lacks, and a night that dies must not leave half a file where a good one was.
        out = os.path.join(d, f"c{lo // CHUNK:06d}.parquet")
        df.to_parquet(out + ".tmp", index=False)
        os.replace(out + ".tmp", out)
    return lo


def parse(src: str, parts: str, upto: int | None, workers: int) -> int:
    con = sqlite3.connect(f"file:{src}?mode=ro", uri=True)
    top = con.execute("select max(id) from responses").fetchone()[0]
    top = min(top, upto) if upto else top
    state_p = os.path.join(parts, "state.json")
    state = json.load(open(state_p)) if os.path.exists(state_p) else {"sealed": [], "top": 0}
    sealed = set(state["sealed"])
    todo = []
    for c in range(0, top // CHUNK + 1):
        lo, hi = c * CHUNK, (c + 1) * CHUNK - 1
        # 021, 020: a chunk sealed before the words part or the singles part existed is parsed once more for it.
        if c not in sealed or not all(os.path.exists(os.path.join(parts, name, f"c{c:06d}.parquet")) for name in ("words", "singles")):
            todo.append((src, parts, lo, min(hi, top)))
    log("parse", src, "max id", top, "chunks to parse", len(todo), "sealed", len(sealed))
    with Pool(workers) as pool:
        for i, lo in enumerate(pool.imap_unordered(parse_chunk, todo)):
            if (lo // CHUNK + 1) * CHUNK - 1 <= top:
                sealed.add(lo // CHUNK)
            if i % 10 == 0:
                log("parsed chunk", lo // CHUNK, f"{i + 1}/{len(todo)}")
    json.dump({"sealed": sorted(sealed), "top": top, "source": os.path.basename(src)}, open(state_p, "w"))
    return top


# ---------------------------------------------------------------- stage 2: release

PATCH: set = set()  # response ids past `top` kept anyway (--patch-requester): a pin plus one requester's later calls


def _read(parts: str, name: str, top: int) -> pd.DataFrame:
    fs = sorted(glob.glob(os.path.join(parts, name, "c*.parquet")))
    dfs = [pd.read_parquet(f) for f in fs]
    df = pd.concat([d for d in dfs if len(d)] or dfs[:1], ignore_index=True)  # an empty chunk's columns are untyped
    df = df[(df.rid <= top) | df.rid.isin(PATCH)].reset_index(drop=True)
    return df


# The sampling designs with logged inclusion probabilities, from the research folders (unit, id column, stratum, pi).
DESIGNS = [
    # (design, path under ml/, unit, id col, stratum col or literal, stratum size col, pi col)
    ("uniform-5000", "data/holdout/holdout-2026-10-18-5000.csv", "fan", "fan_id", "=uniform", None, "pi"),
    ("uniform-2000", "data/holdout/holdout-2026-10-18.csv", "fan", "fan_id", "=uniform", None, "pi"),
    ("ooe", "research/r0/replay/out/ego-out-design.csv", "fan", "fan_id", "tag", None, "pi"),
    ("offw", "research/r0/replay/out/offworld-design.csv", "fan", "fan_id", "=offw", None, "pi"),
    ("design-r0", "research/r0/synthesis/design-r0.csv", None, "id", "stratum", "stratum_size", "pi"),
    ("design-r1", "research/r1/synthesis/design-r1.csv", None, "id", "part", "stratum_size", "pi"),
    ("design-r2", "research/r2/synthesis/design-r2.csv", None, "id", "stratum", "stratum_size", "pi"),
]
FAN_STRATA = ("offworld-overlap", "h14-exact-picks", "next-5plus", "world-page2", "person-follows-rest", "HEAD", "S59", "S24", "S1", "uniform-val")
BAND_STRATA = ("band-owned", "label-owned", "band-top300", "band-uniform")


def _has_jobs(con) -> bool:
    return con.execute("select 1 from sqlite_master where type = 'table' and name = 'jobs'").fetchone() is not None


def provenance(con) -> pd.DataFrame:
    """Each answer's requester and priority: the job that fetched it. From the Mac's snapshot that is the first job pointing
    at the answer; the server's archive (spec 006) has no jobs table, and each answer carries its requesters, the fetching
    job's first, and that job's priority."""
    if _has_jobs(con):
        jobs = pd.read_sql("select id job, requester, priority, response_id rid from jobs where response_id is not null", con)
        return jobs.sort_values("job").drop_duplicates("rid")[["rid", "requester", "priority"]]
    return pd.read_sql("select id rid, json_extract(requesters, '$[0]') requester, priority from responses", con)


def fans_asked_by(con, requester: str) -> list:
    """The fans whose collection page any job of this requester asked for."""
    if _has_jobs(con):
        q = ("select distinct json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id "
             "where j.requester = ? and r.endpoint = 'collection_items'")
    else:
        q = ("select distinct json_extract(r.params,'$.fan_id') from responses r, json_each(r.requesters) q "
             "where q.value = ? and r.endpoint = 'collection_items'")
    return [int(f) for (f,) in con.execute(q, (requester,))]


def person_of(con, given: int | None) -> int:
    """The one fan a release is built around: named with --person, else the Mac's own crawl of the person (a job)."""
    if given is not None:
        return int(given)
    if not _has_jobs(con):
        sys.exit("this source has no jobs table (the server's archive): name the person with --person")
    return int(json.loads(con.execute("select r.params from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-person' "
                                      "and r.endpoint = 'collection_items' limit 1").fetchone()[0])["fan_id"])


DESIGN_COLUMNS = ["design", "stratum", "unit", "item_type", "id", "stratum_size", "pi"]


def designs(src_con, person: int, on: bool = True) -> pd.DataFrame:
    if not on:   # the server's nightly (spec 006): the design files are the research's and stay on the Mac
        return pd.DataFrame({c: pd.Series(dtype="float64" if c in ("stratum_size", "pi") else "int64" if c == "id" else "object") for c in DESIGN_COLUMNS})
    rows = []
    for design, path, unit, idc, stc, szc, pic in DESIGNS:
        p = os.path.join(ML, path)
        if not os.path.exists(p):
            raise FileNotFoundError(f"design file missing: {p}")
        for r in csv.DictReader(open(p)):
            st = stc[1:] if stc.startswith("=") else r[stc]
            if design == "design-r2" and r["part"].startswith("C-"):
                st = "wishlist-uniform-val"  # the same fans as uniform; this design is their wishlist calls
            u = unit or ("fan" if st.startswith(FAN_STRATA) else "band" if st in BAND_STRATA else "release")
            raw = r[idc]
            ty, iid = (raw[0], int(raw[1:])) if raw[:1] in ("a", "t") else (("a" if u == "release" else None), int(raw))
            rows.append((design, st, u, ty, iid, int(r[szc]) if szc and r.get(szc) else None, float(r[pic])))
    # R0: the hash sample of the 5,001 export fans, pi = 1,000 / 5,001 (r0 SYNTHESIS).
    for f in fans_asked_by(src_con, "round0-pages100"):
        rows.append(("R0", "R0", "fan", None, f, 5001, 1000 / 5001))
    d = pd.DataFrame(rows, columns=DESIGN_COLUMNS)
    return d[~((d.unit == "fan") & (d.id == person))].drop_duplicates(["design", "stratum", "unit", "item_type", "id"]).reset_index(drop=True)


def bucket(fan) -> str:
    """evalkit.bucket: fixed md5 hash, 60% train, 20% val, 20% locked."""
    h = int(hashlib.md5(f"bandpass-r0-bucket:{int(fan)}".encode()).hexdigest(), 16) % 100
    return "train" if h < 60 else "val" if h < 80 else "locked"


def kcore(f: np.ndarray, a: np.ndarray, k: int):
    """Bipartite k-core of edges (f, a) given as integer codes: mask of the surviving edges."""
    m = np.ones(len(f), bool)
    while True:
        fd = np.bincount(f[m], minlength=f.max() + 1)
        ad = np.bincount(a[m], minlength=a.max() + 1)
        m2 = m & (fd[f] >= k) & (ad[a] >= k)
        if m2.sum() == m.sum():
            return m
        m = m2


def release(src: str, parts: str, top: int, outdir: str, person: int | None = None, with_designs: bool = True) -> dict:
    con = sqlite3.connect(f"file:{src}?mode=ro", uri=True)
    resp = _read(parts, "resp", top)
    resp = resp.merge(provenance(con), on="rid", how="left")
    resp["requester"] = resp.requester.fillna("unknown")
    person = person_of(con, person)
    T, dropped = {}, {}

    # tracks: track -> album, from album tracklists on pages and from tralbum_details
    tr = _read(parts, "tracks", top).dropna(subset=["track_id", "album_id"])
    tr = tr.sort_values(["src", "rid"], ascending=[True, False]).drop_duplicates("track_id")  # details before page, newest first
    T["tracks"] = tr[["track_id", "album_id", "track_num", "duration", "src"]].astype({"track_id": "int64", "album_id": "int64"}).reset_index(drop=True)
    t2a = T["tracks"].set_index("track_id").album_id

    def items(name):
        df = _read(parts, name, top)
        df = df[df.fan_id.notna() & df.tralbum_id.notna()].drop(columns=["pos"]).rename(columns={"tralbum_type": "item_type", "tralbum_id": "item_id"})
        dropped[name] = int((~df.item_type.isin(["a", "t"])).sum())
        df = df[df.item_type.isin(["a", "t"])]  # 's': fan-club subscriptions, not releases
        df = df.sort_values(["fan_id", "item_type", "item_id", "rid"], kind="stable", ignore_index=True)
        k = df[["fan_id", "item_type", "item_id"]]
        first, last = ~k.duplicated(keep="first").values, ~k.duplicated(keep="last").values
        del k
        fr = df.rid.values[first]
        df = df[last].reset_index(drop=True)          # the newest answer's fields; groups stay in key order
        df["first_rid"] = fr
        alb = df.album_id.where(df.item_type != "a", df.item_id)
        miss = alb.isna() & (df.item_type == "t")
        alb[miss] = df.item_id[miss].map(t2a)
        df["album"] = alb.astype("Int64")   # the album the item folds to; null: a track with no known album
        return df.rename(columns={"rid": "last_rid"})

    log("release: tracks")
    coll = items("coll")
    coll["is_person"] = coll.fan_id == person
    T["collection"] = coll
    T["wishlist"] = items("wish")

    log("release: collection and wishlist")
    pages = _read(parts, "pages", top).merge(resp[["rid", "deep", "fetched_at", "requester"]], on="rid")
    T["pages"] = pages

    mem = _read(parts, "members", top).dropna(subset=["fan_id", "item_id"])
    mem = mem.sort_values("rid", ascending=False).drop_duplicates(["item_type", "item_id", "fan_id"])
    mem = mem.rename(columns={"rid": "last_rid"}).sort_values(["item_type", "item_id", "fan_id"]).reset_index(drop=True)
    T["memberships"] = mem  # one frame, not a copy: memory is the release step's limit
    lists = _read(parts, "lists", top).merge(resp[["rid", "fetched_at", "requester"]], on="rid")
    g = lists.groupby(["item_type", "item_id"])
    T["lists"] = pd.DataFrame({
        "pages": g.size(), "rows_seen": g.n.sum(), "members": mem.groupby(["item_type", "item_id"]).size().reindex(g.size().index).fillna(0).astype(int),
        "complete": g.more.min().eq(False), "n_reviews_first": g.n_reviews.max(), "first_fetched": g.fetched_at.min(),
        "last_fetched": g.fetched_at.max(), "requester": lists.sort_values("rid").groupby(["item_type", "item_id"]).requester.first(),
    }).reset_index()

    log("release: memberships and lists")
    det = _read(parts, "details", top).sort_values("rid", ascending=False).drop_duplicates(["item_type", "item_id"])
    tags = _read(parts, "tags", top)
    tags = tags[tags.rid.isin(det.rid)].drop(columns="rid").drop_duplicates()
    T["tags"] = tags.reset_index(drop=True)
    bands = _read(parts, "bands", top).sort_values("rid", ascending=False).drop_duplicates("band_id")
    disc = _read(parts, "disc", top)
    disc = disc[disc.rid.isin(bands.rid)].drop(columns="rid").dropna(subset=["item_id"]).drop_duplicates(["band_id", "item_type", "item_id"])
    T["discography"] = disc.reset_index(drop=True)
    roster = _read(parts, "roster", top)
    T["roster"] = roster[roster.rid.isin(bands.rid)].drop(columns="rid").dropna().drop_duplicates().reset_index(drop=True)
    T["bands"] = bands.merge(resp[["rid", "fetched_at", "requester"]], on="rid").drop(columns="rid").reset_index(drop=True)
    fol = _read(parts, "follows", top).dropna(subset=["fan_id", "other_id"])
    T["follows"] = fol.sort_values("rid", ascending=False).drop_duplicates(["relation", "fan_id", "other_id"]).drop(columns="rid").reset_index(drop=True)
    dis = _read(parts, "discover", top).merge(resp[["rid", "fetched_at"]], on="rid")
    T["discover"] = dis.drop(columns="rid").reset_index(drop=True)

    log("release: details, bands, follows")
    # releases: one row per (item_type, item_id) seen anywhere, with the best metadata available.
    K = ["item_type", "item_id"]
    first = lambda df, cols: df[K + cols].astype({"item_type": str}).groupby(K).first().reset_index()  # first non-null per column
    seen = pd.concat([
        first(coll, ["album_id", "band_id", "label_id", "genre_id"]).assign(src=2),
        first(T["wishlist"], ["album_id", "band_id", "label_id", "genre_id"]).assign(src=2),
        det[K + ["album_id", "band_id", "label_id"]].assign(src=1),
        mem[K].astype({"item_type": str}).drop_duplicates().assign(src=3),
        disc[["item_type", "item_id"]].assign(band_id=disc.artist_band_id.fillna(disc.band_id), src=4),
    ], ignore_index=True)
    seen = seen.sort_values("src")
    rel = seen.groupby(["item_type", "item_id"]).agg({c: "first" for c in ("album_id", "band_id", "label_id", "genre_id")})
    del seen
    rd = pd.concat([
        det.assign(rd=pd.to_numeric(det.release_date_s, errors="coerce") * 1000, s="details")[["item_type", "item_id", "rd", "s"]],
        disc.assign(rd=disc.release_date, s="discography")[["item_type", "item_id", "rd", "s"]],
        T["discover"].assign(rd=T["discover"].release_date, s="discover")[["item_type", "item_id", "rd", "s"]],
    ]).dropna(subset=["rd", "item_id"]).drop_duplicates(["item_type", "item_id"])
    rel = rel.join(rd.set_index(["item_type", "item_id"]).rename(columns={"rd": "release_date", "s": "release_date_src"}))
    rel["release_date"] = rel.release_date.astype("Int64")
    acc = coll.groupby(["item_type", "item_id"]).also_collected_count.max()
    rel["also_collected_count"] = acc.reindex(rel.index).astype("Int64")
    rel["page_fans"] = coll[~coll.is_person].groupby(["item_type", "item_id"]).size().reindex(rel.index).fillna(0).astype(int)
    rel["has_details"] = rel.index.isin(pd.MultiIndex.from_frame(det[["item_type", "item_id"]]))
    rel["has_list"] = rel.index.isin(pd.MultiIndex.from_frame(T["lists"][["item_type", "item_id"]]))
    alb = rel.album_id.where(rel.index.get_level_values(0) != "a", rel.index.get_level_values(1))
    miss = alb.isna()
    alb[miss] = pd.Series(rel.index.get_level_values(1)[miss], index=alb.index[miss]).map(t2a)
    rel["album"] = alb.astype("Int64")
    T["releases"] = rel.reset_index()

    log("release: releases")
    # albums: one row per album entity of the page graph (an album, or a track with no known album).
    pe = coll.loc[~coll.is_person & coll.purchased.notna(), ["fan_id", "item_type", "item_id", "album", "purchased"]]
    ent_t = np.where(pe.album.notna(), "a", pe.item_type)
    ent_i = pe.album.fillna(pe.item_id).astype("int64").values
    E = pd.DataFrame({"fan_id": pe.fan_id.astype("int64").values, "ent_type": ent_t, "ent_id": ent_i, "t": pe.purchased.astype("int64").values})
    E = E.sort_values("t").drop_duplicates(["fan_id", "ent_type", "ent_id"])
    del pe, ent_t, ent_i
    A = E.groupby(["ent_type", "ent_id"]).agg(fans=("fan_id", "size"), first_purchase=("t", "min")).reset_index()
    ra = T["releases"].rename(columns={"item_type": "ent_type", "item_id": "ent_id"})
    A = A.merge(ra[["ent_type", "ent_id", "band_id", "label_id", "genre_id", "release_date", "release_date_src", "has_details"]], on=["ent_type", "ent_id"], how="left")
    # an album known only through its tracks has no release row: take its band, label and genre from those tracks' items
    fill = coll[coll.album.notna()].groupby("album")[["band_id", "label_id", "genre_id"]].first()
    for col in ("band_id", "label_id", "genre_id"):
        A[col] = A[col].fillna(A.ent_id.map(fill[col]).where(A.ent_type == "a"))
    A["has_details"] = A.has_details.eq(True)
    ntr = T["tracks"].groupby("album_id").size()
    A["tracks_known"] = A.ent_id.map(ntr).where(A.ent_type == "a").fillna(0).astype(int)
    T["albums"] = A

    log("release: albums")
    # fans: every fan with a page, a list membership, a wishlist or a follow, with their page's depth and provenance.
    cp = pages[pages.kind == "coll"]
    g = cp.groupby("fan_id")
    fans = pd.DataFrame({"pages": g.size(), "deep_pages": g.deep.sum(), "complete": g.more.min().eq(False),
                         "first_fetched": g.fetched_at.min(), "last_fetched": g.fetched_at.max(),
                         "page_requester": cp.sort_values("rid").groupby("fan_id").requester.first()})
    ce = coll.groupby("fan_id")
    fans = fans.join(pd.DataFrame({"items": ce.size(), "items_dated": ce.purchased.count(), "newest": ce.purchased.max(), "oldest": ce.purchased.min()}), how="outer")
    fans = fans.join(mem.groupby("fan_id").size().rename("lists"), how="outer")
    wp = pages[pages.kind == "wish"].groupby("fan_id")
    fans = fans.join(pd.DataFrame({"wishlist_pages": wp.size(), "wishlist_complete": wp.more.min().eq(False)}), how="outer")
    fans = fans.join(T["wishlist"].groupby("fan_id").size().rename("wishlist_items"), how="outer")
    fans = fans.join(fol.groupby("fan_id").size().rename("follow_rows"), how="outer")
    fans.index = fans.index.astype("int64"); fans.index.name = "fan_id"
    fans = fans.reset_index()
    for c in ("pages", "deep_pages", "items", "items_dated", "lists", "wishlist_pages", "wishlist_items", "follow_rows"):
        fans[c] = fans[c].fillna(0).astype(int)
    fans["complete"] = fans.complete.eq(True)
    fans["wishlist_complete"] = fans.wishlist_complete.eq(True)
    fans["has_page"] = fans.pages > 0
    fans["is_person"] = fans.fan_id == person
    fans["bucket"] = fans.fan_id.map(bucket)
    D = designs(con, person, with_designs)
    fd = D[D.unit == "fan"].groupby("id").design.agg(lambda s: ",".join(sorted(set(s))))
    fans["designs"] = fans.fan_id.map(fd).fillna("")
    T["fans"] = fans
    T["designs"] = D
    T["responses"] = resp[["rid", "endpoint", "fetched_at", "deep", "requester", "priority"]]

    # The background crawl's own pick log (inclusion reason, reward, rank), when present.
    logs = []
    for p in sorted(glob.glob(os.path.join(ML, "data", "policies", "*", "log.csv"))):
        df = pd.read_csv(p); df.insert(0, "policy", os.path.basename(os.path.dirname(p))); logs.append(df.astype({"key": str}))
    if logs:
        T["crawl_log"] = pd.concat(logs, ignore_index=True)

    log("release: fans")
    del E, mem, lists, pages, cp, ce
    import gc; gc.collect()
    stats = check_and_stats(T, person, top, with_designs)
    stats["dropped_subscription_rows"] = dropped
    grows(stats, outdir)
    write(T, stats, src, top, person, outdir)
    return stats


# ---------------------------------------------------------------- checks (fail loudly) and coverage

ALLOWED_STR = {"item_type", "ent_type", "endpoint", "requester", "kind", "src", "relation", "tag", "slice", "design", "stratum",
               "unit", "release_date_src", "bucket", "designs", "page_requester", "sale_item_type", "policy", "key"}


class DataError(AssertionError):
    pass


def need(ok, msg):
    if not ok:
        raise DataError(msg)


def check_and_stats(T: dict, person: int, top: int, with_designs: bool = True) -> dict:
    c, f, m = T["collection"], T["fans"], T["memberships"]
    # 1. No names or free text: every column is numeric, boolean, or an allowed vocabulary column.
    for name, df in T.items():
        for col in df.columns:
            if df[col].dtype == object or str(df[col].dtype) in ("string", "category"):
                need(col in ALLOWED_STR, f"{name}.{col}: a string column outside the allowed vocabularies")
                v = pd.Series(pd.unique(df[col].dropna())).astype(str)  # distinct values: cheap on millions of rows
                need(not v.str.contains("http|@|/", regex=True).any(), f"{name}.{col}: a url or address in a vocabulary column")
                need(v.str.len().max() <= 64 if len(v) else True, f"{name}.{col}: a value longer than 64 characters (free text?)")
    # 2. Keys unique.
    for name, key in (("collection", ["fan_id", "item_type", "item_id"]), ("wishlist", ["fan_id", "item_type", "item_id"]),
                      ("memberships", ["item_type", "item_id", "fan_id"]), ("releases", ["item_type", "item_id"]),
                      ("albums", ["ent_type", "ent_id"]), ("fans", ["fan_id"]), ("tracks", ["track_id"]), ("bands", ["band_id"]),
                      ("lists", ["item_type", "item_id"])):
        need(not T[name].duplicated(key).any(), f"{name}: duplicate key {key}")
    # 3. Ids are positive; item types are a or t.
    for name, cols in (("collection", ["fan_id", "item_id", "band_id"]), ("memberships", ["fan_id", "item_id"]), ("fans", ["fan_id"])):
        for col in cols:
            need((T[name][col].dropna() > 0).all(), f"{name}.{col}: a non-positive id")
    for name in ("collection", "wishlist", "memberships", "releases"):
        need(T[name].item_type.isin(["a", "t"]).all(), f"{name}: an item_type other than a/t")
    # 4. Dates plausible: after Bandcamp's launch (2008) and no later than the newest fetch plus a day.
    hi = int(T["responses"].fetched_at.max()) + 86_400_000
    lo = 1_199_145_600_000  # 2008-01-01
    for name, col in (("collection", "purchased"), ("memberships", "mod_date"), ("wishlist", "added")):
        v = T[name][col].dropna()
        bad = ((v < lo) | (v > hi)).mean()
        need(bad < 0.001, f"{name}.{col}: {bad:.2%} outside [2008, newest fetch]")
    # 5. Referential: every collection fan is a fans row with a page; the person is exactly one fan.
    need(c.fan_id.isin(f.fan_id[f.has_page]).all(), "collection: a fan without a page row")
    need(int(f.is_person.sum()) == 1 and person in set(f.fan_id), "fans: the person is not exactly one row")
    need(not T["designs"][(T["designs"].unit == "fan")].id.eq(person).any(), "designs: the person is in a design")
    need(T["designs"].pi.between(0, 1, inclusive="right").all(), "designs: pi outside (0, 1]")
    # 6. Folds: a track's album, when known from tracklists, agrees with the page's album_id on at least 99%.
    tc = c[(c.item_type == "t") & c.album_id.notna()]
    tl = tc.item_id.map(T["tracks"].set_index("track_id").album_id)
    agree = (tl[tl.notna()] == tc.album_id[tl.notna()]).mean() if tl.notna().any() else 1.0
    need(agree > 0.99, f"tracks: tracklist album disagrees with the page's album_id on {1 - agree:.2%}")
    # 7. Uniform holdout fans: the page coverage is reported, and a uniform design fan never lacks pi.
    U = T["designs"][T["designs"].design == "uniform-5000"]
    need(len(U) >= 1000 or not with_designs, "designs: the uniform holdout is missing")

    pe = c.loc[~c.is_person & c.purchased.notna(), ["fan_id", "item_type", "item_id", "album", "purchased"]]
    ent = pe.album.fillna(-pe.item_id)  # a track with no album stays its own entity (negative code keeps the id spaces apart)
    E = pd.DataFrame({"f": pe.fan_id.values, "e": ent.values}).drop_duplicates()
    fi, ai = pd.factorize(E.f)[0], pd.factorize(E.e)[0]
    deg = np.bincount(ai)
    s = {"max_response_id": top, "person": person}
    s["person_items"] = int(c.is_person.sum())
    s["person_pages"] = int(T["pages"][(T["pages"].kind == "coll") & (T["pages"].fan_id == person)].shape[0])
    s["fans_with_page"] = int(f.has_page.sum() - f.is_person[f.has_page].sum())
    s["fans_with_dated_items"] = int(pe.fan_id.nunique())
    s["fan_album_edges"] = len(E)
    s["albums"] = int(len(deg))
    s["albums_deg1_share"] = float((deg == 1).mean())
    s["albums_deg5plus"] = int((deg >= 5).sum())
    for k in (5, 10):
        mk = kcore(fi, ai, k)
        s[f"core{k}"] = {"fans": int(np.unique(fi[mk]).size), "albums": int(np.unique(ai[mk]).size), "edges": int(mk.sum())}
    s["buyer_lists"] = len(T["lists"])
    s["buyer_lists_complete"] = int(T["lists"].complete.sum())
    s["memberships"] = len(m)
    s["membership_fans"] = int(m.fan_id.nunique())
    s["edges_2026_share"] = float((pe.purchased >= 1_767_225_600_000).mean())
    pf = f[f.has_page & ~f.is_person]
    s["page_fans_complete_share"] = float(pf.complete.mean())
    s["page_fans_over100_share"] = float((~pf.complete).mean())
    s["items_per_page_fan_median"] = float(pf["items"].median())
    s["track_items_share"] = float((pe.item_type == "t").mean())
    s["track_items_unfolded_share"] = float(((pe.item_type == "t") & pe.album.isna()).mean())
    r = T["releases"]; A = T["albums"]
    s["album_label_share"] = float(A.label_id.notna().mean())
    s["album_genre_share"] = float(A.genre_id.notna().mean())
    s["album_release_date_share"] = float(A.release_date.notna().mean())
    s["album_tags_share"] = float(A.set_index(["ent_type", "ent_id"]).index.isin(pd.MultiIndex.from_frame(T["tags"][["item_type", "item_id"]].drop_duplicates())).mean())
    deg5 = A[A.fans >= 5]
    s["album5_label_share"] = float(deg5.label_id.notna().mean())
    s["album5_release_date_share"] = float(deg5.release_date.notna().mean())
    s["album5_tags_share"] = float(deg5.set_index(["ent_type", "ent_id"]).index.isin(pd.MultiIndex.from_frame(T["tags"][["item_type", "item_id"]].drop_duplicates())).mean())
    s["wishlist_fans"] = int((f.wishlist_pages > 0).sum())
    s["follow_sources"] = int(T["follows"].fan_id.nunique())
    s["bands_with_details"] = len(T["bands"])
    s["labels_with_roster"] = int(T["bands"].is_label.sum())
    s["design_fans_with_page"] = {d: [int(len(g)), int(g.id.isin(pf.fan_id).sum())] for d, g in T["designs"][T["designs"].unit == "fan"].groupby("design")}
    s["buckets_page_fans"] = pf.bucket.value_counts().to_dict()
    s["responses_by_requester"] = T["responses"].requester.value_counts().to_dict()
    s["rows"] = {k: len(v) for k, v in T.items()}
    return s


def grows(stats: dict, outdir: str):
    """A newer release never has fewer page fans, edges, lists or memberships than the newest earlier one."""
    root, me = os.path.dirname(outdir), os.path.basename(outdir)
    prev = sorted((p for p in glob.glob(os.path.join(root, "v*", "manifest.json")) if os.path.basename(os.path.dirname(p)) != me),
                  key=lambda p: json.load(open(p))["max_response_id"])
    if not prev:
        return
    old = json.load(open(prev[-1]))
    if old["max_response_id"] > stats["max_response_id"]:
        return  # an older cut (e.g. the incremental test) is not a growth step
    for k in ("fans_with_page", "fan_album_edges", "buyer_lists", "memberships"):
        need(stats[k] >= old["stats"][k], f"growth: {k} fell from {old['stats'][k]} ({old['version']}) to {stats[k]}")


def write(T: dict, stats: dict, src: str, top: int, person: int, outdir: str):
    tmp = outdir + ".tmp"
    shutil.rmtree(tmp, ignore_errors=True); os.makedirs(os.path.join(tmp, "tables"))
    files = {}
    for name, df in T.items():
        p = os.path.join(tmp, "tables", f"{name}.parquet")
        df.to_parquet(p, index=False, compression="zstd")
        files[f"tables/{name}.parquet"] = {"rows": len(df), "bytes": os.path.getsize(p), "sha256": hashlib.sha256(open(p, "rb").read()).hexdigest()}
    shutil.copy(os.path.join(HERE, "bench.py"), os.path.join(tmp, "bench.py"))
    man = {"version": os.path.basename(outdir), "built_at": pd.Timestamp.now("UTC").isoformat(), "source_snapshot": os.path.basename(src),
           "max_response_id": top, "person_fan_id": person, "builder_sha256": hashlib.sha256(open(__file__, "rb").read()).hexdigest(),
           "ego_min_shared": EGO_MIN_SHARED, "patch_response_ids": sorted(PATCH), "files": files, "stats": stats}
    json.dump(man, open(os.path.join(tmp, "manifest.json"), "w"), indent=1, default=int)
    from card import card
    open(os.path.join(tmp, "DATACARD.md"), "w").write(card(man))
    shutil.rmtree(outdir, ignore_errors=True); os.rename(tmp, outdir)
    log("wrote", outdir, sum(v["bytes"] for v in files.values()) / 1e6, "MB")


# The export's crawl threshold for the ego graph's strict admission (evalkit World.min_shared): the 5,000th fan's shared
# count when the export's crawl ran. A constant of that crawl, recorded so TC's strict as-of graph needs no export.
EGO_MIN_SHARED = 9  # bpdata.load_export(): min shared of the export's 'buyers' fans (2026-10-17)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--snapshot", default=None)
    ap.add_argument("--upto", type=int, default=None)
    ap.add_argument("--out", default=os.path.join(ML, "data", "dataset"))
    ap.add_argument("--parts", default=None)
    ap.add_argument("--workers", type=int, default=4)
    ap.add_argument("--version", default=None)
    ap.add_argument("--parse-only", action="store_true")
    ap.add_argument("--patch-requester", default=None, help="also keep this requester's responses past --upto (e.g. a re-crawl of the person)")
    ap.add_argument("--person", type=int, default=None, help="the fan the release is built around; needed when the source has no jobs table (the server's archive)")
    ap.add_argument("--no-designs", action="store_true", help="leave the research's sampling designs out (the server's nightly: their files stay on the Mac)")
    a = ap.parse_args()
    src = a.snapshot or max(glob.glob(os.path.join(ML, "data", "snapshots", "crawl-*.db")), key=os.path.getmtime)
    if os.path.realpath(src) == os.path.realpath(os.path.join(ML, "data", "crawl.db")):
        sys.exit("refusing to read a live crawl.db: pass a copy of it")
    parts = a.parts or os.path.join(a.out, "parts")
    if a.patch_requester:
        con = sqlite3.connect(f"file:{src}?mode=ro", uri=True)
        PATCH.update(r for (r,) in con.execute("select response_id from jobs where requester = ? and response_id > ?", (a.patch_requester, a.upto or 0)))
        need(PATCH, f"patch: no responses of {a.patch_requester} past {a.upto}")
        parse(src, parts, None, a.workers)  # the patch's chunks must be parsed too
    top = parse(src, parts, a.upto, a.workers)
    if a.parse_only:
        sys.exit(0)
    sys.path.insert(0, HERE)
    if a.version is None:
        vs = [int(os.path.basename(p)[1:]) for p in glob.glob(os.path.join(a.out, "v*")) if os.path.basename(p)[1:].isdigit()]
        a.version = f"v{max(vs, default=0) + 1}"
    stats = release(src, parts, top, os.path.join(a.out, a.version), a.person, not a.no_designs)
    print(json.dumps({k: v for k, v in stats.items() if k not in ("rows", "responses_by_requester")}, indent=1, default=int))
