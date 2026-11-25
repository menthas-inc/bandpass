"""What a night made, as counts, ids and hashes (spec 022 AC-12, AC-13): two nights on one input are compared by these.

    python ml/jobs/parity.py digest <data>      writes <data>/night/parity.json
"""
from __future__ import annotations
import json, os

BATCH = 500_000


def training(data: str) -> dict:
    """What a training is compared by: the window, the fans and the recall it measured."""
    with open(os.path.join(data, "recs/model/eval.json")) as f: e = json.load(f)
    return {"release": e.get("release"), "cutoff": e.get("cutoff"), "val_fans": e.get("val_fans"), "fans_sha": e.get("fans_sha"), "recall": (e.get("recall100") or {}).get("model")}


def _hash(frame) -> int:
    """A table's rows as one number, whatever their order: each row's hash, summed."""
    import numpy as np
    from pandas.util import hash_pandas_object
    return int(np.add.reduce(hash_pandas_object(frame, index=False).to_numpy(dtype="uint64"), dtype="uint64")) if len(frame) else 0


def _release(data: str) -> dict:
    import glob, re
    import pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq
    v = max((p for p in glob.glob(os.path.join(data, "dataset", "v*", "manifest.json")) if re.search(r"/v\d+/manifest\.json$", p)), key=lambda p: int(re.search(r"/v(\d+)/", p)[1]))
    out = {}
    for p in sorted(glob.glob(os.path.join(os.path.dirname(v), "tables", "*.parquet"))):
        f = pq.ParquetFile(p); rows = total = 0; columns = ",".join(sorted(f.schema_arrow.names))
        for b in f.iter_batches(batch_size=BATCH):
            t = pa.table({n: _fill(pa, pc, b.column(n)) for n in sorted(b.schema.names)}); rows += len(t); total = (total + _hash(t.to_pandas())) % 2**64
        out[os.path.basename(p)[:-8]] = {"rows": rows, "hash": f"{total:016x}", "columns": columns}
    return out


def _fill(pa, pc, col):
    """Nothing becomes a value no table holds, so that a batch's type does not depend on whether it holds any."""
    t = col.type
    if pa.types.is_dictionary(t): col = col.cast(t.value_type); t = col.type
    if pa.types.is_floating(t): return pc.fill_null(col.cast(pa.float64()), float("nan"))
    if pa.types.is_boolean(t): return pc.fill_null(col.cast(pa.int64()), -(2**62))
    if pa.types.is_integer(t): return pc.fill_null(col.cast(pa.int64()), -(2**62))
    return pc.fill_null(col.cast(pa.string()), "\x00")


def _words(items: list, keys: tuple) -> str:
    import hashlib
    return hashlib.sha256(json.dumps([[i.get("album_id")] + [i.get(k) for k in keys] for i in sorted(items, key=lambda i: i["album_id"])], sort_keys=True).encode()).hexdigest()


def _lists(data: str, folder: str) -> dict:
    out = {}
    for name in sorted(n for n in os.listdir(os.path.join(data, folder)) if n[:-5].isdigit() and n.endswith(".json")):
        with open(os.path.join(data, folder, name)) as f: d = json.load(f)
        items = d["items"]
        out[name[:-5]] = {"albums": [i["album_id"] for i in items], "scores": [i["score"] for i in items], "words": _words(items, ("title", "artist", "art_id", "track_id")),
                          "rest": _words(items, ("band_id", "label_id", "reasons", "new", "age_days")), "served": d.get("served"), "as_of": d.get("as_of")}
    return out


def _scenes(data: str) -> dict:
    import hashlib
    out = {}
    for name in sorted(n for n in os.listdir(os.path.join(data, "scenes")) if n[:-5].isdigit() and n.endswith(".json")):
        with open(os.path.join(data, "scenes", name)) as f: d = json.load(f)
        h = lambda v: hashlib.sha256(json.dumps(v).encode()).hexdigest()
        # shortcut: equal is the whole hash; how far apart two that are not is read off two thousand of them. All of them if a difference is ever argued over.
        step = max(1, -(-len(d["ids"]) // 2_000))
        out[name[:-5]] = {"n": len(d["ids"]), "ids": h(d["ids"]), "values": h(d["pct"]), "sample": d["pct"][::step]}
    return out


def _index(data: str) -> dict:
    import sqlite3
    import pandas as pd
    con = sqlite3.connect(f"file:{os.path.join(data, 'like', 'index.db')}?mode=ro", uri=True); out = {}
    try:
        for t in ("ent", "buys", "owns", "track"):
            kinds = {r[1]: r[2] for r in con.execute(f"pragma table_info({t})")}; rows = total = 0
            for f in pd.read_sql_query(f"select * from {t}", con, chunksize=BATCH):
                rows += len(f)
                total = (total + _hash(pd.DataFrame({c: (f[c].astype("Int64").fillna(-(2**62)).astype("int64") if k.lower() == "integer" else f[c].astype("object").where(f[c].notna(), "\x00")) for c, k in kinds.items()}))) % 2**64
            out[t] = {"rows": rows, "hash": f"{total:016x}"}
    finally: con.close()
    return out


def _trained(data: str) -> bool:
    try:
        with open(os.path.join(data, "night/steps.jsonl")) as f: return any(r.get("name") == "train" and r.get("code") == 0 for r in map(json.loads, f))
    except OSError: return False


def digest(data: str) -> None:
    """Left out, since they name a time, a build or a machine: built_at, builder_sha256, source_snapshot, the index's meta, file sizes."""
    before = os.path.isdir(os.path.join(data, "night/before"))      # a Sunday in the shadow: the lists of before the training (AC-13)
    number = lambda k: int(os.environ[k]) if os.environ.get(k) else None
    out = {"upto": number("UPTO"), "version": number("VERSION"), "release": _release(data), "lists_from": "before" if before else "recs", "lists": _lists(data, "night/before" if before else "recs"), "scenes": _scenes(data), "index": _index(data)}
    if _trained(data): out["training"] = training(data)
    p = os.path.join(data, "night/parity.json")
    with open(p + ".tmp", "w") as f: json.dump(out, f)
    os.replace(p + ".tmp", p)


if __name__ == "__main__":
    import sys
    if len(sys.argv) == 3 and sys.argv[1] == "digest": digest(sys.argv[2])
    else: print(__doc__); sys.exit(2)
