"""The night's own account of itself, for the operator's dashboard (ml/dashboard/nights.html).

    python ml/dataset/night_report.py start                     a night begins: the steps file is emptied
    python ml/dataset/night_report.py run <step> -- <cmd...>    runs a step; its seconds, peak memory and exit code are kept
    python ml/dataset/night_report.py finish                    writes <DATA>/night/latest.json and a line of history.jsonl

The summary holds times, sizes, counts, the ranker's measured recall and a few distributions. Ids of fans, titles and names
are never in it (BP-6): counts and numbers only. Written whole and renamed, like every file of the night. `finish` never
fails the night: whatever it cannot read is left out.
"""
from __future__ import annotations
import glob, json, os, resource, sqlite3, subprocess, sys, time

DATA = os.environ.get("BANDPASS_DATA") or os.environ.get("DATA_DIR") or "/data"
NIGHT = os.path.join(DATA, "night")
STEPS, LATEST, HISTORY, CURRENT = (os.path.join(NIGHT, n) for n in ("steps.jsonl", "latest.json", "history.jsonl", "current.json"))
KEEP = 200          # nights of history
DAY = 86_400_000


SOFT = ("vectors", "follow", "scenes2_place", "scenes2_cuts")


def start() -> None:
    os.makedirs(NIGHT, exist_ok=True)
    with open(STEPS, "w") as f:
        f.write(json.dumps({"started_at": int(time.time() * 1000)}) + "\n")


def run(name: str, cmd: list) -> int:
    os.makedirs(NIGHT, exist_ok=True)
    t0 = time.time(); before = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss
    # The step it is on, for the operator's page while the night runs (GET /night, 2026-11-20); unmarked when it ends.
    with open(CURRENT + ".tmp", "w") as f:
        json.dump({"step": name[:40], "since": int(t0 * 1000)}, f)
    os.replace(CURRENT + ".tmp", CURRENT)
    try: code = subprocess.call(cmd)
    finally:
        try: os.remove(CURRENT)
        except OSError: pass
    peak = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss
    # ru_maxrss is the largest child so far, in kilobytes on Linux: a step that set no new high is reported as unknown.
    row = {"name": name[:40], "seconds": round(time.time() - t0, 1), "code": code, **({"peak_mb": round(peak / 1024)} if peak > before else {})}
    with open(STEPS, "a") as f:
        f.write(json.dumps(row) + "\n")
    return code


def size_mb(path: str) -> float | None:
    if os.path.isfile(path):
        return round(os.path.getsize(path) / 1e6, 1)
    if not os.path.isdir(path):
        return None
    total = 0
    for root, _, files in os.walk(path):
        for n in files:
            try: total += os.path.getsize(os.path.join(root, n))
            except OSError: pass
    return round(total / 1e6, 1)


def hist(values, edges: list) -> dict:
    """Counts of values in [edges[i], edges[i+1]); the last bucket is open above."""
    import numpy as np
    v = np.asarray(values, dtype="float64")
    counts = [int(((v >= lo) & (v < hi)).sum()) for lo, hi in zip(edges, edges[1:] + [float("inf")])]
    return {"edges": edges, "counts": counts}


def newest_release() -> str | None:
    v = [p for p in glob.glob(os.path.join(DATA, "dataset", "v*")) if os.path.basename(p)[1:].isdigit() and os.path.exists(os.path.join(p, "manifest.json"))]
    return max(v, key=lambda p: int(os.path.basename(p)[1:])) if v else None


def part(fn, default=None):
    try: return fn()
    except Exception as e:                                            # the class only: a message could quote data
        print(f"night report: a part was left out ({type(e).__name__})", file=sys.stderr)
        return default


def archive() -> dict:
    db = sqlite3.connect(f"file:{os.path.join(DATA, 'archive.db')}?mode=ro", uri=True)
    try:
        n, top = db.execute("select count(*), coalesce(max(id), 0) from responses").fetchone()
        since = int(time.time() * 1000) - 30 * DAY
        days = db.execute("select strftime('%Y-%m-%d', fetched_at / 1000, 'unixepoch') d, count(*) from responses where fetched_at > ? group by 1 order by 1", (since,)).fetchall()
        kinds = db.execute("select endpoint, count(*) from responses group by 1 order by 2 desc").fetchall()
        return {"answers": n, "max_response_id": top, "answers_per_day": [{"day": d, "n": c} for d, c in days], "answers_by_endpoint": [{"endpoint": e, "n": c} for e, c in kinds]}
    finally:
        db.close()


def release() -> dict:
    rel = newest_release()
    if not rel:
        return {}
    import numpy as np, pyarrow.parquet as pq
    m = json.load(open(os.path.join(rel, "manifest.json")))
    out = {"release": os.path.basename(rel), "built_at": m.get("built_at"), "stats": {k: v for k, v in (m.get("stats") or {}).items() if isinstance(v, (int, float)) and "person" not in k}}
    c = pq.read_table(os.path.join(rel, "tables", "collection.parquet"), columns=["fan_id", "album", "purchased"]).to_pandas()
    c = c[c.purchased.notna()].drop_duplicates(["fan_id", "album"])       # a purchase is a fan and an album, as the release counts it
    out["purchases"] = int(len(c)); out["fans"] = int(c.fan_id.nunique()); out["albums"] = int(c.album.nunique())
    per_fan = c.groupby("fan_id").size().to_numpy(); per_album = c.groupby("album").size().to_numpy()
    out["purchases_per_fan"] = hist(per_fan, [1, 10, 25, 50, 100, 250, 500, 1000, 2500])
    out["buyers_per_album"] = hist(per_album, [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000])
    out["per_fan_median"] = float(np.median(per_fan)); out["per_album_median"] = float(np.median(per_album))
    t = c.purchased.to_numpy()
    ms = t if np.nanmedian(t) > 1e11 else t * 1000                       # seconds or milliseconds
    month = (ms // (30.4375 * DAY)).astype("int64"); now_m = int(time.time() * 1000 // (30.4375 * DAY))
    out["purchases_per_month"] = [{"months_ago": int(k), "n": int((month == now_m - k).sum())} for k in range(23, -1, -1)]
    return out


def lists() -> dict:
    files = [p for p in glob.glob(os.path.join(DATA, "recs", "*.json")) if os.path.basename(p)[:-5].isdigit()]
    items = []; newest = 0
    for p in files:
        d = json.load(open(p)); items += d.get("items", [])
        b = d.get("built_at") or 0; newest = max(newest, b if b > 1e11 else b * 1000)
    scores = [float(i.get("score", 0)) for i in items]; ages = [float(i["age_days"]) for i in items if isinstance(i.get("age_days"), (int, float))]
    out = {"fans": len(files), "items": len(items), "with_words": sum(1 for i in items if i.get("title")), "new": sum(1 for i in items if i.get("new")), "built_at": int(newest)}
    if scores:
        lo, hi = min(scores), max(scores); step = (hi - lo) / 10 or 1
        out["scores"] = hist(scores, [round(lo + k * step, 4) for k in range(10)])
    if ages:
        out["age_days"] = hist(ages, [0, 30, 90, 180, 365, 730, 1825])
    scene = os.path.join(DATA, "scenes")
    out["scene_files"] = len([p for p in glob.glob(os.path.join(scene, "*.json")) if os.path.basename(p)[:-5].isdigit()])
    return out


def accuracy() -> dict:
    p = os.path.join(DATA, "recs", "model", "eval.json")
    e = json.load(open(p))
    return {"variant": e.get("variant"), "cutoff": e.get("cutoff"), "recall100": e.get("recall100"), "model_minus_blend": e.get("model_minus_blend"), "serve": e.get("serve"), "trained_at": int(os.path.getmtime(p) * 1000),
            # Spec 025: the weekly gate's numbers, when the pair is of the new kind.
            **{k: e[k] for k in ("niche300", "cg_minus_served", "gate", "cutoffs") if k in e}}


def models() -> dict:
    """Spec 025 AC-17: what is in service tonight. The ranker by its checksum, the candidate model by its run and its age, and which
    ranker made each list (a list that fell back to the ranker without the model is counted). Runs, counts and days only."""
    import hashlib
    out = {}
    rk = os.path.join(DATA, "recs", "model", "ranker.txt")
    if os.path.exists(rk):
        with open(rk, "rb") as f: out["ranker_sha256"] = hashlib.sha256(f.read()).hexdigest()
    try:
        with open(os.path.join(DATA, "cg", "pointer.json")) as f: p = json.load(f)
        out["cg_run"] = str(p.get("run"))[:40]
        if isinstance(p.get("trained_at"), (int, float)): out["cg_age_days"] = int((time.time() * 1000 - p["trained_at"]) // 86_400_000)
    except (OSError, ValueError): pass
    served = {}
    for f in glob.glob(os.path.join(DATA, "recs", "*.json")):
        if os.path.basename(f)[:-5].isdigit():
            try: k = str(json.load(open(f)).get("served"))[:12]
            except (OSError, ValueError): continue
            served[k] = served.get(k, 0) + 1
    out["served"] = served; out["fell_back"] = served.get("base", 0) if "cg_run" in out else 0
    return out


def scenes2() -> dict:
    """Spec 031 AC-10: the atlas in service and this week's placement, by version and count. No key, title or name."""
    out = {}
    p = os.path.join(DATA, "scenes2", "place.json")
    if os.path.exists(p):
        d = json.load(open(p)); out["placed"] = d.get("placed"); out["waiting"] = d.get("waiting")
    db_path = os.path.join(DATA, "scenes2", "atlas.db")
    if os.path.exists(db_path):
        db = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
        try:
            meta = dict(db.execute("select k, v from meta").fetchall())
            out.update({k: meta.get(k) for k in ("built_at", "release", "arm", "names_at")})
        finally:
            db.close()
    return out


def finish() -> None:
    os.makedirs(NIGHT, exist_ok=True)
    rows = [json.loads(l) for l in open(STEPS)] if os.path.exists(STEPS) else []
    started = next((r["started_at"] for r in rows if "started_at" in r), None)
    steps = [r for r in rows if "name" in r]
    # A soft step (spec 025: the vectors, made last) may fail without the night having failed: the lists were made before it.
    failed = next((s["name"] for s in steps if s["code"] != 0 and s["name"] not in SOFT), None)
    soft = [s["name"] for s in steps if s["code"] != 0 and s["name"] in SOFT]
    now = int(time.time() * 1000)
    free = part(lambda: round(os.statvfs(DATA).f_bavail * os.statvfs(DATA).f_frsize / 1e6))
    summary = {
        "v": 1, "started_at": started, "finished_at": now, "seconds": round((now - started) / 1000) if started else None,
        "outcome": "failed" if failed else "ok", **({"failed_step": failed} if failed else {}), **({"soft_failed": soft} if soft else {}), "steps": steps,
        "sizes": {k: v for k, v in {
            "archive_mb": size_mb(os.path.join(DATA, "archive.db")), "state_mb": size_mb(os.path.join(DATA, "state.db")),
            "dataset_mb": size_mb(os.path.join(DATA, "dataset")), "parts_mb": size_mb(os.path.join(DATA, "dataset", "parts")),
            "words_mb": size_mb(os.path.join(DATA, "dataset", "parts", "words")), "recs_mb": size_mb(os.path.join(DATA, "recs")),
            "scenes_mb": size_mb(os.path.join(DATA, "scenes")), "like_mb": size_mb(os.path.join(DATA, "like")), "logs_mb": size_mb(os.path.join(DATA, "logs")),
            "scenes2_mb": size_mb(os.path.join(DATA, "scenes2")), "free_mb": free}.items() if v is not None},
        "archive": part(archive, {}), "release": part(release, {}), "lists": part(lists, {}), "accuracy": part(accuracy, {}), "models": part(models, {}), "scenes2": part(scenes2, {}),
    }
    tmp = LATEST + ".tmp"
    with open(tmp, "w") as f:
        json.dump(summary, f)
    os.replace(tmp, LATEST)
    # History: what a trend needs, a line a night.
    rel, acc, ar = summary["release"], summary["accuracy"], summary["archive"]
    line = {"finished_at": now, "seconds": summary["seconds"], "outcome": summary["outcome"], **({"failed_step": failed} if failed else {}),
            "steps": {s["name"]: s["seconds"] for s in steps}, "peak_mb": max([s.get("peak_mb", 0) for s in steps] or [0]),
            "answers": ar.get("answers"), "purchases": rel.get("purchases"), "fans": rel.get("fans"), "albums": rel.get("albums"),
            "recall100": (acc.get("recall100") or {}).get("model"), "blend100": (acc.get("recall100") or {}).get("blend"),
            "archive_mb": summary["sizes"].get("archive_mb"), "dataset_mb": summary["sizes"].get("dataset_mb"), "free_mb": free}
    old = [l for l in open(HISTORY)] if os.path.exists(HISTORY) else []
    tmp = HISTORY + ".tmp"
    with open(tmp, "w") as f:
        f.writelines(old[-(KEEP - 1):]); f.write(json.dumps(line) + "\n")
    os.replace(tmp, HISTORY)


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["start"]:
        start()
    elif a[:1] == ["run"] and "--" in a and len(a) >= 4:
        sys.exit(run(a[1], a[a.index("--") + 1:]))
    elif a[:1] == ["finish"]:
        try: finish()
        except Exception as e:
            print(f"night report: not written ({type(e).__name__})", file=sys.stderr)
    else:
        print(__doc__); sys.exit(2)
