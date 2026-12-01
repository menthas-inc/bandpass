"""The graph build's first step: a dataset release's collection table into data/graph/extract/owned.tsv.

It read the live crawl.db's bodies until spec 006 slice E; the Mac lets go of those, so it reads a release instead: the
newest one written under data/releases/ (a copy from the bandpass-releases bucket, spec 022) or data/dataset/ (the
Mac's own night, while it ran), or the folder named. A release holds no names, so urls.tsv (fan -> page path, for the
graph's links) is left as the last extract from the bodies wrote it; fans met since have no link.

Run: ml/bin/py graph/extract.py [release folder]      Then ml/bin/py --heavy graph/build.py.
"""
import glob, os, sys

ML = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ML, "data", "graph", "extract")


def newest() -> str:
    found = [m for d in ("releases", "dataset") for m in glob.glob(os.path.join(ML, "data", d, "v*", "manifest.json"))]
    if not found:
        raise SystemExit("no release under data/releases or data/dataset: copy one from the bandpass-releases bucket into ml/data/releases")
    return os.path.dirname(max(found, key=os.path.getmtime))


def owned(release: str, out: str) -> int:
    """fan, album, purchased (as the pages gave it: "08 Oct 2026 23:39:10 GMT"), a row per item; the rows written."""
    import pyarrow as pa, pyarrow.compute as pc, pyarrow.csv as pacsv, pyarrow.parquet as pq
    schema = pa.schema([("fan", pa.int64()), ("album", pa.int64()), ("purchased", pa.string())])
    n = 0
    with open(out, "wb") as fh, pacsv.CSVWriter(fh, schema, write_options=pacsv.WriteOptions(delimiter="\t", quoting_style="none", include_header=False)) as w:
        fh.write(b"fan\talbum\tpurchased\n")
        for b in pq.ParquetFile(os.path.join(release, "tables", "collection.parquet")).iter_batches(batch_size=1_000_000, columns=["fan_id", "item_type", "item_id", "album_id", "purchased"]):
            of_album = pc.cast(pc.fill_null(b["album_id"], 0), pa.int64())     # a track counts as its album when the page named one
            album = pc.if_else(pc.and_(pc.equal(b["item_type"], "t"), pc.greater(of_album, 0)), of_album, b["item_id"])
            when = pc.strftime(pc.cast(pc.if_else(pc.greater(b["purchased"], 0), pc.divide(b["purchased"], 1000), None), pa.timestamp("s")), format="%d %b %Y %H:%M:%S GMT")
            t = pa.table([b["fan_id"], album, when], schema=schema).filter(pc.greater(album, 0))
            w.write_table(t); n += len(t)
    return n


def main(release: str):
    os.makedirs(OUT, exist_ok=True)
    n = owned(release, os.path.join(OUT, "owned.tsv.tmp"))
    os.replace(os.path.join(OUT, "owned.tsv.tmp"), os.path.join(OUT, "owned.tsv"))
    urls = os.path.join(OUT, "urls.tsv")
    if not os.path.exists(urls):
        open(urls, "w").write("fan\tpath\n")
    print(f"extracted {n:,} purchases from {os.path.basename(release)}; fan urls are the {sum(1 for _ in open(urls)) - 1:,} already held", flush=True)


def selfcheck():
    import tempfile
    import pyarrow as pa, pyarrow.parquet as pq
    with tempfile.TemporaryDirectory() as d:
        os.makedirs(os.path.join(d, "tables"))
        pq.write_table(pa.table({"fan_id": [1, 1, 2, 2], "item_type": ["a", "t", "t", "a"], "item_id": [10, 11, 12, 0], "album_id": [10.0, 20.0, None, None],
                                 "purchased": [1791502750000, 0, 1791502750000, 1791502750000], "band_id": [5, 5, 5, 5]}), os.path.join(d, "tables", "collection.parquet"))
        assert owned(d, os.path.join(d, "owned.tsv")) == 3
        got = open(os.path.join(d, "owned.tsv")).read().splitlines()
        # an album as itself, a track as its album with no date, a track with no album as itself; item 0 is no album
        assert got == ["fan\talbum\tpurchased", "1\t10\t08 Oct 2026 23:39:10 GMT", "1\t20\t", "2\t12\t08 Oct 2026 23:39:10 GMT"], got
    print("self-check ok")


if __name__ == "__main__":
    if "--self-check" in sys.argv:
        selfcheck()
    else:
        main(sys.argv[1] if len(sys.argv) > 1 else newest())
