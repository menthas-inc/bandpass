"""The graph build's first step, on the host (stdlib only): the live crawl.db read-only into data/graph/extract/.
On the host because SQLite's WAL locking does not reach across Docker's file share: a container reading the live file
while the service writes sees a torn database ("disk image is malformed", 2026-10-18). Then ml/bin/py graph/build.py.

Run: python3 ml/graph/extract.py
"""
import csv, json, os, sqlite3, sys

ML = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ML, "data", "graph", "extract")
sys.path.insert(0, ML)
from lib.body import text   # bodies are stored deflated (ml/AFTER-R3.md)


def main():
    os.makedirs(OUT, exist_ok=True)
    db = sqlite3.connect(f"file:{os.path.join(ML, 'data', 'crawl.db')}?mode=ro", uri=True)
    with open(os.path.join(OUT, "owned.tsv.tmp"), "w", newline="") as fh:
        w = csv.writer(fh, delimiter="\t"); w.writerow(["fan", "album", "purchased"])
        for params, body in db.execute("select params, body from responses where endpoint = 'collection_items' and outcome = 'ok'"):
            f = json.loads(params)["fan_id"]
            for it in json.loads(text(body)).get("items", []):
                a = (it.get("album_id") or it["tralbum_id"]) if it["tralbum_type"] == "t" else it["tralbum_id"]
                if a: w.writerow([f, a, it.get("purchased") or ""])
    url = {}
    for params, body in db.execute("select params, body from responses where endpoint = 'collectors' and outcome = 'ok'"):
        b = json.loads(text(body))
        for t in (b.get("results") if json.loads(params).get("token") else b.get("thumbs")) or []:
            u = t.get("url")
            if t.get("fan_id") and isinstance(u, str) and u.startswith("https://bandcamp.com/"):
                url[t["fan_id"]] = u[len("https://bandcamp.com/"):]
    db.close()
    with open(os.path.join(OUT, "urls.tsv.tmp"), "w", newline="") as fh:
        w = csv.writer(fh, delimiter="\t"); w.writerow(["fan", "path"]); w.writerows(url.items())
    for name in ("owned.tsv", "urls.tsv"):
        os.replace(os.path.join(OUT, name + ".tmp"), os.path.join(OUT, name))
    print(f"extracted {len(url):,} fan urls", flush=True)


if __name__ == "__main__":
    main()
