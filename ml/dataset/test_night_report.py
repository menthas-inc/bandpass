"""The night's report (night_report.py): ml/bin/py dataset/test_night_report.py"""
import json, os, sqlite3, sys, tempfile, time

DATA = tempfile.mkdtemp()
os.environ["BANDPASS_DATA"] = DATA
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import night_report as nr  # noqa: E402
import pandas as pd  # noqa: E402

NOW = int(time.time() * 1000)


def world() -> None:
    db = sqlite3.connect(os.path.join(DATA, "archive.db"))
    db.execute("create table responses(id integer primary key, endpoint text, key text, params text, fetched_at integer, status integer, ms integer, outcome text, body blob)")
    for i in range(1, 6):
        db.execute("insert into responses values (?,?,?,?,?,?,?,?,?)", (i, "collection_items" if i < 5 else "collectors", f"k{i}", "{}", NOW - i * 3_600_000, 200, 9, "ok", b""))
    db.commit(); db.close()
    rel = os.path.join(DATA, "dataset", "v3", "tables"); os.makedirs(rel)
    json.dump({"built_at": "2026-11-19T19:00:00+00:00", "stats": {"fans_with_page": 3, "person": 9000001, "person_items": 9}}, open(os.path.join(DATA, "dataset", "v3", "manifest.json"), "w"))
    rows = [(1, 10, NOW - 5 * 86_400_000), (1, 11, NOW - 40 * 86_400_000), (2, 10, NOW - 2 * 86_400_000), (3, 12, None), (2, 10, NOW - 86_400_000)]   # the last: a second track of an album already bought
    pd.DataFrame(rows, columns=["fan_id", "album", "purchased"]).to_parquet(os.path.join(rel, "collection.parquet"))
    os.makedirs(os.path.join(DATA, "recs", "model"))
    json.dump({"built_at": NOW, "items": [{"album_id": 5, "score": 0.9, "age_days": 12.0, "new": True, "title": "A Secret Title", "artist": "Somebody"}, {"album_id": 6, "score": 0.1, "age_days": 800.0}]},
              open(os.path.join(DATA, "recs", "9000001.json"), "w"))
    json.dump({"variant": "base", "cutoff": "2026-10-20", "recall100": {"model": 10.84, "blend": 4.68}, "model_minus_blend": [6.16, 5.54, 6.82], "serve": "model"}, open(os.path.join(DATA, "recs", "model", "eval.json"), "w"))


def test() -> None:
    world()
    nr.start()
    assert nr.run("build", [sys.executable, "-c", "x = bytearray(30_000_000)"]) == 0
    seen = os.path.join(DATA, "seen-current.json")       # the step the night says it is on, as read from inside the step
    assert nr.run("scan", [sys.executable, "-c", "import shutil, sys; shutil.copy(sys.argv[1], sys.argv[2])", nr.CURRENT, seen]) == 0
    assert json.load(open(seen))["step"] == "scan" and not os.path.exists(nr.CURRENT), "the step is marked while it runs and unmarked after"
    assert nr.run("predict", [sys.executable, "-c", "import sys; sys.exit(3)"]) == 3        # the step's own code comes back
    nr.finish()
    s = json.load(open(nr.LATEST))
    assert s["outcome"] == "failed" and s["failed_step"] == "predict", s
    assert [x["name"] for x in s["steps"]] == ["build", "scan", "predict"] and s["steps"][0]["code"] == 0 and s["steps"][0]["seconds"] >= 0
    assert s["steps"][0].get("peak_mb", 0) >= 20, s["steps"]                                # the build's 30 MB showed
    assert s["archive"]["answers"] == 5 and s["archive"]["max_response_id"] == 5
    assert sum(d["n"] for d in s["archive"]["answers_per_day"]) == 5
    assert {e["endpoint"]: e["n"] for e in s["archive"]["answers_by_endpoint"]} == {"collection_items": 4, "collectors": 1}
    r = s["release"]
    assert r["release"] == "v3" and r["purchases"] == 3 and r["fans"] == 2 and r["albums"] == 2, r    # the undated row is not a purchase
    assert sum(r["purchases_per_fan"]["counts"]) == 2 and sum(r["buyers_per_album"]["counts"]) == 2
    assert sum(m["n"] for m in r["purchases_per_month"]) == 3
    assert "person" not in json.dumps(r["stats"]) and r["stats"] == {"fans_with_page": 3}             # nothing that names the person
    assert s["lists"]["fans"] == 1 and s["lists"]["items"] == 2 and s["lists"]["with_words"] == 1 and s["lists"]["new"] == 1
    assert sum(s["lists"]["scores"]["counts"]) == 2 and sum(s["lists"]["age_days"]["counts"]) == 2
    assert s["accuracy"]["recall100"]["model"] == 10.84 and s["accuracy"]["serve"] == "model"
    assert s["accuracy"]["cutoff"] == "2026-10-20", s["accuracy"]                           # the test's window moves with each training (2026-11-24)
    assert s["sizes"]["archive_mb"] >= 0 and "free_mb" in s["sizes"]
    text = json.dumps(s)
    assert "Secret" not in text and "Somebody" not in text and "9000001" not in text, "a title, a name or a fan id is in the report"
    # A second night: the steps file starts over, history gains a line, and a clean night reads ok.
    nr.start(); assert nr.run("build", [sys.executable, "-c", "pass"]) == 0; nr.finish()
    s2 = json.load(open(nr.LATEST)); h = [json.loads(l) for l in open(nr.HISTORY)]
    assert s2["outcome"] == "ok" and "failed_step" not in s2 and [x["name"] for x in s2["steps"]] == ["build"]
    # Spec 025 AC-17: the pair and the candidate model in service, by run, age and checksum; whether a list fell back; the gate's numbers. Nothing that names an album or a fan.
    import hashlib
    open(os.path.join(DATA, "recs", "model", "ranker.txt"), "w").write("a tree")
    os.makedirs(os.path.join(DATA, "cg")); json.dump({"run": "t-20261205-0000beef", "trained_at": NOW - 3 * 86_400_000}, open(os.path.join(DATA, "cg", "pointer.json"), "w"))
    json.dump({"built_at": NOW, "served": "base", "cg": None, "items": [{"album_id": 5, "title": "A Secret Title"}]}, open(os.path.join(DATA, "recs", "9000001.json"), "w"))
    json.dump({"built_at": NOW, "served": "cg", "cg": "t-20261205-0000beef", "items": [{"album_id": 6}]}, open(os.path.join(DATA, "recs", "77.json"), "w"))
    ev = json.load(open(os.path.join(DATA, "recs", "model", "eval.json")))
    json.dump({**ev, "serve": "cg", "niche300": {"cg": 17.1, "served": 12.8}, "cg_minus_served": [2.5, 2.2, 2.8], "gate": {"replace": True, "why": "not worse", "served": "model"}, "cutoffs": ["2026-09-06"]}, open(os.path.join(DATA, "recs", "model", "eval.json"), "w"))
    nr.start(); nr.finish(); s4 = json.load(open(nr.LATEST)); m = s4["models"]
    assert m["ranker_sha256"] == hashlib.sha256(b"a tree").hexdigest() and m["cg_run"] == "t-20261205-0000beef" and m["cg_age_days"] == 3, m
    assert m["served"] == {"base": 1, "cg": 1} and m["fell_back"] == 1, m
    assert s4["accuracy"]["gate"] == {"replace": True, "why": "not worse", "served": "model"} and s4["accuracy"]["niche300"]["cg"] == 17.1 and s4["accuracy"]["cg_minus_served"] == [2.5, 2.2, 2.8]
    assert "Secret" not in json.dumps(s4) and "9000001" not in json.dumps(s4)
    os.remove(os.path.join(DATA, "recs", "77.json")); shutil_rmtree = __import__("shutil").rmtree; shutil_rmtree(os.path.join(DATA, "cg"))
    # Spec 025: the vectors step is soft: its failure is said, and the night is not called failed for it.
    nr.start(); assert nr.run("like", [sys.executable, "-c", "pass"]) == 0; assert nr.run("vectors", [sys.executable, "-c", "import sys; sys.exit(1)"]) == 1; nr.finish()
    s3 = json.load(open(nr.LATEST))
    assert s3["outcome"] == "ok" and "failed_step" not in s3 and s3["soft_failed"] == ["vectors"], s3
    # Spec 030: so is the follow step.
    nr.start(); assert nr.run("follow", [sys.executable, "-c", "import sys; sys.exit(1)"]) == 1; nr.finish()
    s5 = json.load(open(nr.LATEST)); assert s5["outcome"] == "ok" and s5["soft_failed"] == ["follow"], s5
    assert "soft_failed" not in s2, "a clean night says nothing of it"
    assert len(h) == 2 and h[0]["outcome"] == "failed" and h[1]["outcome"] == "ok" and h[1]["recall100"] == 10.84 and h[1]["steps"] == {"build": s2["steps"][0]["seconds"]}
    # A part that cannot be read is left out, and the report is still written.
    os.remove(os.path.join(DATA, "archive.db")); nr.start(); nr.finish()
    assert json.load(open(nr.LATEST))["archive"] == {}
    # Spec 031: the scenes atlas's own weekly placement and nightly cuts are soft, and their numbers are reported.
    nr.start(); assert nr.run("scenes2_place", [sys.executable, "-c", "import sys; sys.exit(1)"]) == 1
    assert nr.run("scenes2_cuts", [sys.executable, "-c", "import sys; sys.exit(1)"]) == 1
    nr.finish(); s6 = json.load(open(nr.LATEST))
    assert s6["outcome"] == "ok" and set(s6["soft_failed"]) == {"scenes2_place", "scenes2_cuts"}, s6
    assert s6["scenes2"] == {}, "no atlas or place.json yet: left out, not an error"
    os.makedirs(os.path.join(DATA, "scenes2"))
    json.dump({"placed": 4821, "waiting": 37}, open(os.path.join(DATA, "scenes2", "place.json"), "w"))
    adb = sqlite3.connect(os.path.join(DATA, "scenes2", "atlas.db"))
    adb.execute("create table meta(k text primary key, v)")
    names_at = NOW - 86_400_000
    adb.executemany("insert into meta values (?, ?)", [("built_at", NOW), ("release", "v23"), ("arm", "ee592b54f0f0"), ("names_at", names_at)])
    adb.commit(); adb.close()
    nr.start(); nr.finish(); s7 = json.load(open(nr.LATEST))
    assert s7["scenes2"] == {"built_at": NOW, "release": "v23", "arm": "ee592b54f0f0", "names_at": names_at, "placed": 4821, "waiting": 37}, s7["scenes2"]
    assert s7["sizes"]["scenes2_mb"] >= 0
    print("night report ok")


if __name__ == "__main__":
    test()
