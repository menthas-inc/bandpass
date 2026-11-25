"""The digest (spec 022 B7): ml/bin/py jobs/test_parity.py"""
import copy, json, os, shutil, sqlite3, sys, tempfile
import numpy as np, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, "../dataset")]
import parity  # noqa: E402
from like_index import SCHEMA  # noqa: E402

N = 5000


def tables() -> dict:
    r = np.random.default_rng(1)
    coll = pd.DataFrame({"fan_id": r.integers(1, 99, N), "album": r.integers(1, 999, N), "purchased": pd.array(r.integers(0, 10**12, N), dtype="Int64"), "kind": r.choice(["p", "t", None], N), "is_person": r.random(N) < 0.1,
                         "gift": pd.array([True, None] * (N // 2), dtype="boolean"), "price": np.where(r.random(N) < 0.5, np.nan, r.random(N))})
    coll.loc[:9, "purchased"] = pd.NA
    return {"collection": coll, "tags": pd.DataFrame({"id": [1, 2], "tag": ["drone", "é"]}), "empty": pd.DataFrame({"id": pd.array([], dtype="Int64"), "tag": pd.array([], dtype="object")})}


LIST = {"built_at": 5, "as_of": 99, "release": "v3", "fan_id": 5, "served": "model", "eval": {"cutoff": "x"},
        "items": [{"album_id": 10 + i, "band_id": i, "label_id": None, "score": round(1 - i / 10, 5), "rank": i + 1, "reasons": ["r"], "new": False, "age_days": 3.5, "title": f"T{i}", "artist": "é", "art_id": i, "track_id": i} for i in range(4)]}
SCENES = {"built_at": 5, "ids": list(range(100, 5100)), "pct": [round(i / 5000, 4) for i in range(5000)]}
ENTS = [(1, "a", 10, "T", "A", 1, None, 3, 4, 2, 5), (2, "a", 11, "U", "A", None, 7, 3, 4, 2, None)]


def data(tabs=None, lst=LIST, scenes=SCENES, ents=ENTS, owns=((5, 1, 1), (5, 2, 2)), meta=1, **o) -> str:
    d = tempfile.mkdtemp(); rel = os.path.join(d, "dataset/v3/tables"); os.makedirs(rel); os.makedirs(os.path.join(d, "dataset/v2")); os.makedirs(os.path.join(d, "dataset/v30.tmp"))
    for v in ("v2", "v30.tmp"): open(os.path.join(d, f"dataset/{v}/manifest.json"), "w").write("{}")
    json.dump({"built_at": str(meta), "source_snapshot": f"s{meta}"}, open(os.path.join(d, "dataset/v3/manifest.json"), "w"))
    for k, v in (tabs or tables()).items(): v.to_parquet(os.path.join(rel, f"{k}.parquet"), index=False, row_group_size=o.get("group", 1_000))
    for f in ("recs/model", "scenes", "like", "night"): os.makedirs(os.path.join(d, f))
    json.dump({**lst, "built_at": meta}, open(os.path.join(d, "recs/5.json"), "w")); json.dump(LIST, open(os.path.join(d, "recs/latest.json"), "w"))
    json.dump({**scenes, "built_at": meta}, open(os.path.join(d, "scenes/5.json"), "w")); json.dump({}, open(os.path.join(d, "scenes/person.json"), "w"))
    con = sqlite3.connect(os.path.join(d, "like/index.db")); con.executescript(SCHEMA)
    con.executemany("insert into ent values (?,?,?,?,?,?,?,?,?,?,?)", ents); con.executemany("insert into owns values (?,?,?)", owns); con.executemany("insert into buys values (?,?,?)", [(e, f, a) for f, a, e in owns])
    con.execute("insert into track values (7, 1)"); con.execute("insert into meta values (?,?,?)", (meta, "v", 1)); con.commit(); con.close()
    return d


def digest(**o) -> dict:
    d = data(**o); parity.digest(d); out = json.load(open(os.path.join(d, "night/parity.json"))); shutil.rmtree(d); return out


def changed(base: dict, other: dict) -> list:
    return sorted({f"{k}" + (f".{n}" if isinstance(base[k].get(n), dict) else "") for k in ("release", "lists", "scenes", "index") for n in {*base[k], *other[k]} if base[k].get(n) != other[k].get(n)})


def test() -> None:
    base = digest()
    assert sorted(base) == ["index", "lists", "lists_from", "release", "scenes", "upto", "version"], sorted(base)
    assert (base["upto"], base["version"]) == (None, None); os.environ.update(UPTO="1999", VERSION="12"); x = digest(); assert (x["upto"], x["version"]) == (1999, 12); del os.environ["UPTO"], os.environ["VERSION"]
    assert base["release"]["collection"]["rows"] == N and sorted(base["release"]) == ["collection", "empty", "tags"] and base["release"]["empty"]["rows"] == 0
    assert base["lists"] == {"5": {"albums": [10, 11, 12, 13], "scores": [1.0, 0.9, 0.8, 0.7], "words": base["lists"]["5"]["words"], "rest": base["lists"]["5"]["rest"], "served": "model", "as_of": 99}}, base["lists"]
    assert base["lists_from"] == "recs" and base["scenes"]["5"]["n"] == 5000 and len(base["scenes"]["5"]["sample"]) <= 2000 and base["index"]["ent"]["rows"] == 2 and sorted(base["index"]) == ["buys", "ent", "owns", "track"]
    # the same data again: another time, another row order, other row groups
    t = tables(); t["collection"] = t["collection"].sample(frac=1, random_state=7).reset_index(drop=True); t["tags"] = t["tags"].iloc[::-1]; t["collection"] = t["collection"][sorted(t["collection"].columns, reverse=True)]
    assert digest(tabs=t, meta=2, group=333, ents=ENTS[::-1], owns=((5, 2, 2), (5, 1, 1))) == base
    parity.BATCH = 1     # where a batch ends changes nothing: a column of numbers with a hole in one batch and none in the next
    assert digest(tabs={k: v.head(50) for k, v in tables().items()})["index"] == base["index"]; small = digest(tabs={k: v.head(50) for k, v in tables().items()})["release"]
    parity.BATCH = 500_000; assert digest(tabs={k: v.head(50) for k, v in tables().items()})["release"] == small
    # and what is not the same is not, each in its own place
    def table(f): t = tables(); f(t); return changed(base, digest(tabs=t))
    def cell(col, v): return lambda t: t["collection"].__setitem__(col, t["collection"][col].where(t["collection"].index != 77, v))
    assert table(cell("album", 123456)) == ["release.collection"]
    assert table(cell("purchased", pd.NA)) == ["release.collection"] and table(cell("kind", "x")) == ["release.collection"] and table(cell("price", 2.5)) == ["release.collection"]
    assert table(lambda t: t.update(collection=t["collection"].iloc[:-1])) == ["release.collection"]
    assert table(lambda t: t.update(collection=pd.concat([t["collection"].iloc[:-1], t["collection"].iloc[:1]]))) == ["release.collection"]     # a row for another: the same count
    def swap(t): c = t["collection"]; c.loc[[1, 2], "album"] = [c.album[2], c.album[1]]
    assert tables()["collection"].album[1] != tables()["collection"].album[2] and table(swap) == ["release.collection"]
    assert table(lambda t: t["tags"].__setitem__("tag", ["é", "drone"])) == ["release.tags"] and table(lambda t: t.pop("tags")) == ["release.tags"]
    assert table(lambda t: t["collection"].rename(columns={"gift": "gave"}, inplace=True)) == ["release.collection"]
    # nothing there and a zero, and an empty word, are not the same
    z = lambda v: digest(tabs={"t": pd.DataFrame({"a": pd.array([v, 1], dtype="Int64")})})["release"]["t"]["hash"]; assert z(pd.NA) != z(0)
    w = lambda v: digest(tabs={"t": pd.DataFrame({"a": pd.array([v, "x"], dtype="object")})})["release"]["t"]["hash"]; assert w(None) != w("")
    def lst(f): l = copy.deepcopy(LIST); f(l); return digest(lst=l)["lists"]["5"]
    b = base["lists"]["5"]; diff = lambda x: sorted(k for k in b if b[k] != x[k])
    def sw(l): l["items"][0], l["items"][1] = l["items"][1], l["items"][0]
    assert diff(lst(sw)) == ["albums", "scores"], "the words are by album, whatever the order"
    assert diff(lst(lambda l: l["items"][2].update(title="Another"))) == ["words"] and diff(lst(lambda l: l["items"][2].update(track_id=None))) == ["words"]
    assert diff(lst(lambda l: l["items"][2].update(reasons=[]))) == ["rest"] and diff(lst(lambda l: l.update(served="blend"))) == ["served"]
    assert "T0" not in json.dumps(base) and "é" not in json.dumps(base, ensure_ascii=False), "no word in a digest"
    s = copy.deepcopy(SCENES); s["pct"][4321] += 0.0001
    x = digest(scenes=s)["scenes"]["5"]; assert x["values"] != base["scenes"]["5"]["values"] and x["ids"] == base["scenes"]["5"]["ids"]
    s = copy.deepcopy(SCENES); s["ids"][0] = 1; assert digest(scenes=s)["scenes"]["5"]["ids"] != base["scenes"]["5"]["ids"]
    for e, want in (([ENTS[0], ENTS[1][:3] + ("Z",) + ENTS[1][4:]], "ent"), ([ENTS[0], ENTS[1][:5] + (0,) + ENTS[1][6:]], "ent")): assert changed(base, digest(ents=e)) == [f"index.{want}"]
    assert changed(base, digest(owns=((5, 1, 1), (5, 3, 2)))) == ["index.buys", "index.owns"]
    # a Sunday's lists, and a training
    d = data(); os.makedirs(os.path.join(d, "night/before")); l = copy.deepcopy(LIST); l["items"] = l["items"][:2]; json.dump(l, open(os.path.join(d, "night/before/5.json"), "w"))
    json.dump({"release": "v3", "cutoff": "2026-10-26", "val_fans": 9, "fans_sha": "ab", "recall100": {"model": 10.9}}, open(os.path.join(d, "recs/model/eval.json"), "w"))
    open(os.path.join(d, "night/steps.jsonl"), "w").write('{"started_at": 1}\n{"name": "build", "code": 0}\n{"name": "train", "code": 0}\n'); parity.digest(d); out = json.load(open(os.path.join(d, "night/parity.json")))
    assert out["lists_from"] == "before" and out["lists"]["5"]["albums"] == [10, 11] and out["training"] == {"release": "v3", "cutoff": "2026-10-26", "val_fans": 9, "fans_sha": "ab", "recall": 10.9}
    open(os.path.join(d, "night/steps.jsonl"), "w").write('{"started_at": 1}\n{"name": "build", "code": 0}\n'); parity.digest(d); assert "training" not in json.load(open(os.path.join(d, "night/parity.json"))), "a model of another day is not tonight's training"
    print("ok")


if __name__ == "__main__":
    test()
