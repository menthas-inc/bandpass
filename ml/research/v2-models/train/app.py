"""Research runs on Modal (round 2, ml/research/v2-models/PLAN.md phase 2). Its own app: `bandpass-jobs` is the night's,
and a deploy there kills a running night. Nothing here is deployed: every run is `modal run`. From the repo root, with
A = ml/research/v2-models/train/app.py:

    uvx modal run A::check                          the research key: reads releases, refused a write and the archive
    uvx modal run A::pin                            copy the newest release to the research Volume (the bucket sweeps old ones)
    uvx modal run --detach A::bench_start           the baselines' rows at three cutoffs, left running (about 40 minutes)
    uvx modal run A::bench_board                    ... and, once done, onto leaderboard.jsonl and LEADERBOARD.md
    uvx modal run --detach A::prep --cutoffs 2026-03-04,2026-04-03   the benchmark's file for cutoffs that have none (a candidate model can then be trained as of them)
    uvx modal run A::bench --cutoffs 2026-09-15 --n 200 --no-write     a smoke run of the same, printed
    uvx modal run A::overfit                        ten fans learned by heart on a GPU: every recorded signal read back
    uvx modal run --detach A::experiment --spec <file.json>    a spec's arms x cutoffs x seeds, left running, four at a time
    uvx modal run A::experiment_board --spec <file.json>       ... and, once done, their rows, the spread over seeds, each arm minus the spec's "reference"
    uvx modal run A::ceiling_board                             recall taken apart by kind of target (bench.kinds) -> ceiling/summary-ceiling.json
    uvx modal run A::read --run <name>/<run> --tail 40         a run's card and the end of its metrics table
    uvx modal run A::runs                           the cards of the runs on the Volume
    uvx modal run A::rank_check                     the ranker harness's own tests, in its image (LightGBM does not load on the Mac)
    uvx modal run A::rank_one --day 2026-03-04 --kind train    one ranker table (the night's candidates, features, labels), kept on the Volume
    uvx modal run --detach A::ranker --spec <file.json>        a ranker spec: the tables it lacks, then arms x seeds, left running
    uvx modal run A::ranker_board --spec <file.json>           ... and, once done, its rows and checks -> summary-<name>.json, the leaderboard
    uvx modal run --detach A::tune --spec <file.json>          the ranker's settings pass (a spec with a "tune" block), left running
    uvx modal run A::tune_board --spec <file.json>             ... and, once done, what it chose and that choice's rows
    uvx modal run --detach A::surface --kind like --name s1     the candidate model as Like this's engine, or (--kind taste) as a list sorter; no training
    uvx modal run --detach A::bo --spec <file.json>            the settings pass as a Bayesian search (a spec with a "bo" block); `tune_board` reads it
    uvx modal serve A                               TensorBoard over every run, at the URL it prints, while it is served

A spec: {"name": "e0", "release": "v14", "cutoffs": ["2026-09-15"], "seeds": [0, 1, 2], "base": {..run.DEFAULTS overrides..},
"arms": {"mean": {}, "newest": {"hide": "newest"}}}.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

import modal

app = modal.App("bandpass-research")
HERE = Path(__file__).resolve().parent
ROUND = HERE.parent
CUTOFFS = "2026-08-15,2026-09-15,2026-10-15"
VOL = "/vol"
vol = modal.Volume.from_name("bandpass-research", create_if_missing=True)
# Object read on the releases' bucket and nothing else (022's impl-spec, the keys' table). Values only ever typed by the owner.
key = modal.Secret.from_name("bandpass-releases-read", required_keys=["BANDPASS_R2_ENDPOINT", "BANDPASS_RELEASES_ID", "BANDPASS_RELEASES_PASS"])
RELEASES = "bandpass-releases"
light = modal.Image.debian_slim(python_version="3.12").pip_install("boto3")
image = (modal.Image.debian_slim(python_version="3.12")
         .pip_install("torch", "lightning", "tensorboard", "numpy", "pandas", "pyarrow", "scipy")
         .env({"BANDPASS_DATA": VOL, "PYTHONUNBUFFERED": "1"})
         .add_local_dir(ROUND / "bench", "/app/bench", ignore=["__pycache__"])
         .add_local_dir(HERE, "/app/train", ignore=["__pycache__"])
         .add_local_dir(ROUND.parent.parent / "cg", "/app/cg", ignore=["__pycache__"])   # the candidate model's own code, production's since spec 025
         .add_local_dir(ROUND.parent / "like", "/app/like", ignore=["__pycache__", "out", "*.log"])   # the check behind today's Like this, for S1
         .add_local_dir(ROUND / "rank", "/app/rank", ignore=["__pycache__"])   # round 3's more.py, built beside the model that gives it vectors
         .add_local_file(ROUND.parent.parent / "local" / "recs.py", "/app/local/recs.py")
              .add_local_file(ROUND.parent.parent / "local" / "recs2.py", "/app/local/recs2.py"))


# The ranker's image: no torch, LightGBM. It never opens a pickle the training image wrote (the two may hold different numpy).
rank_image = (modal.Image.debian_slim(python_version="3.12")
              .pip_install("numpy", "pandas", "pyarrow", "scipy", "lightgbm", "scikit-learn", "optuna")   # LGBMRanker is LightGBM's scikit-learn face
              .env({"BANDPASS_DATA": VOL, "PYTHONUNBUFFERED": "1"})
              .add_local_dir(ROUND / "bench", "/app/bench", ignore=["__pycache__"])
              .add_local_dir(ROUND / "rank", "/app/rank", ignore=["__pycache__"])
              .add_local_file(ROUND.parent.parent / "local" / "recs.py", "/app/local/recs.py")
              .add_local_file(ROUND.parent.parent / "local" / "recs2.py", "/app/local/recs2.py"))


def paths():
    sys.path[:0] = ["/app/train", "/app/cg", "/app/bench", "/app/local", "/app/rank", "/app/like"]


def bucket():
    import boto3
    return boto3.client("s3", endpoint_url=os.environ["BANDPASS_R2_ENDPOINT"], aws_access_key_id=os.environ["BANDPASS_RELEASES_ID"],
                        aws_secret_access_key=os.environ["BANDPASS_RELEASES_PASS"], region_name="auto")


def versions(s3) -> list:
    found = s3.list_objects_v2(Bucket=RELEASES, Delimiter="/").get("CommonPrefixes", [])
    return sorted((p["Prefix"].rstrip("/") for p in found if p["Prefix"][1:-1].isdigit()), key=lambda v: int(v[1:]))


# ---------- the key, and the pin ----------
@app.function(image=light, secrets=[key], timeout=120)
def check() -> dict:
    """What the key can do, proven both ways: the newest release's manifest is read, and a write and another bucket are refused.
    The delete names a key that does not exist, so a key wrongly given write changes nothing."""
    from botocore.exceptions import ClientError
    s3 = bucket()

    def refused(call):
        try: call()
        except ClientError as e: return e.response["Error"]["Code"]
        return None

    vs = versions(s3)
    out = {"releases": vs, "write": refused(lambda: s3.delete_object(Bucket=RELEASES, Key="research-key-check-absent")),
           "archive": refused(lambda: s3.list_objects_v2(Bucket="bandpass-archive", MaxKeys=1))}
    if vs:
        m = json.loads(s3.get_object(Bucket=RELEASES, Key=f"{vs[-1]}/manifest.json")["Body"].read())
        st = m.get("stats", {})
        out["newest"] = {k: m.get(k) for k in ("version", "built_at", "max_response_id")} | {k: st.get(k) for k in ("fans_with_page", "fan_album_edges", "albums")}
    print(json.dumps(out, indent=1))
    assert vs and out["write"] and out["archive"], "the key must read releases and be refused a write and the archive"
    return out


@app.function(image=light, secrets=[key], volumes={VOL: vol}, timeout=3600)
def pin_release(version: str = "") -> dict:
    """A release, whole, onto the Volume at dataset/<version>/, every file checked against the manifest's sha256. The
    bucket keeps the two newest and the Sundays; a round is measured on one release from its first run to its last."""
    import hashlib
    s3 = bucket()
    v = version or versions(s3)[-1]
    m = json.loads(s3.get_object(Bucket=RELEASES, Key=f"{v}/manifest.json")["Body"].read())
    root = f"{VOL}/dataset/{v}"; total = 0
    for name, meta in sorted(m["files"].items()):
        to = f"{root}/{name}"; os.makedirs(os.path.dirname(to), exist_ok=True)
        if not (os.path.exists(to) and os.path.getsize(to) == meta["bytes"]):
            s3.download_file(RELEASES, f"{v}/{name}", to + ".part"); os.replace(to + ".part", to)
        h = hashlib.sha256()
        with open(to, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 22), b""): h.update(chunk)
        assert h.hexdigest() == meta["sha256"], f"{name}: the copy's sha256 is not the manifest's"
        total += meta["bytes"]; print("ok", name, meta["bytes"])
    with open(f"{root}/manifest.json", "w") as f:              # last: a pin with a manifest is whole
        json.dump(m, f)
    vol.commit()
    st = m.get("stats", {})
    return {"version": v, "built_at": m.get("built_at"), "files": len(m["files"]), "bytes": total, **{k: st.get(k) for k in ("fans_with_page", "fan_album_edges", "albums")}}


# ---------- the benchmark: cases, today's sources and the baselines' rows, as of each cutoff ----------
def release(rel: str):
    """The pinned release as the round reads it: purchases with singles as albums of one track (bench.purchases), each
    album's first sale, and each fan's last read."""
    paths()
    import pandas as pd, bench as B, recs
    assert os.path.exists(f"{VOL}/dataset/{rel}/manifest.json"), f"{rel} is not pinned: run pin first"
    C = B.purchases(pd.read_parquet(f"{VOL}/dataset/{rel}/tables/collection.parquet", columns=B.COLUMNS))
    recs.log("release", rel, "purchases", len(C), "of them singles", int((C.album < 0).sum()), "fans", C.fan_id.nunique(), "albums", C.album.nunique())
    return C, int(C.fan_id[C.is_person].iloc[0]), C.groupby("album").t.min(), recs.last_read(rel).to_dict()


@app.function(image=image, volumes={VOL: vol}, cpu=8, memory=(32_768, 98_304), timeout=5 * 3600)
def baselines(rel: str, cutoffs: list, n: int = 3000) -> list:
    """For each cutoff: the cases, today's sources, and what a training run needs (the catalogue, the fans' carts), all
    as of it, kept on the Volume; then the baselines' rows over the cutoffs together. Today's sources are built twice:
    on the night's own purchases (no singles: what is served now) and with singles as items (what a model has to beat)."""
    paths()
    import pickle
    import pandas as pd
    import bench as B, data as D, recs
    C, person, first, seen = release(rel)
    night = C[C.album > 0]
    os.makedirs(f"{VOL}/bench/{rel}", exist_ok=True)
    kept = []
    for day in cutoffs:
        T = int(pd.Timestamp(day, tz="UTC").timestamp() * 1000)
        cs = B.cases(C, T, B.pick(C, T, seen, n, person=person), first)
        recs.log(f"T {day}: {len(cs.fans)} fans, {len(cs.targets)} targets, {int(cs.targets.single.sum())} of them singles")
        was = B.sources(recs.Graph(night, T), cs, first, log=recs.log)
        src = B.sources(recs.Graph(C, T), cs, first, log=recs.log)
        base, ctl = B.today(src)
        cat = D.Catalog(C, T)
        fans = pd.Series(C.fan_id[C.t < T].unique())
        tr = D.Fans(C, cat, fans=fans[[B.bucket(f) == "train" for f in fans]])
        with open(f"{VOL}/bench/{rel}/{day}.pkl", "wb") as f:
            pickle.dump({"cases": cs, "sources": src, "night": was, "base": base, "controls": ctl, "cat": cat, "train": tr, "val_fans": D.Fans(C, cat, fans=cs.fans)}, f)
        vol.commit()
        recs.log(f"T {day}: kept. catalogue {cat.sizes}, {len(tr)} training fans")
        kept.append((cs, src, was, base, ctl))
    rows = [B.row(k, [(cs, src[k]) for cs, src, _, _, _ in kept]) for k in ("pop30", "own_band", "walk", "ease", "blend")]
    rows.append(B.row("today: walk 300 + EASE 300 + new releases", [(cs, base) for cs, _, _, base, _ in kept], ks=(None,)))
    for c in ("walk_next", "ease_next"):
        rows.append(B.row(f"today + {c} 300", [(cs, B.union(base, ctl[c])) for cs, _, _, base, ctl in kept], ks=(None,)))
    rows += [B.row(f"night (no singles): {k}", [(cs, was[k]) for cs, _, was, _, _ in kept]) for k in ("walk", "ease", "blend")]
    rows.append(B.row("night (no singles): walk 300 + EASE 300 + new releases", [(cs, B.today(was)[0]) for cs, _, was, _, _ in kept], ks=(None,)))
    return [{**r, "release": rel} for r in rows]


@app.function(image=image, volumes={VOL: vol}, cpu=8, memory=(32_768, 98_304), timeout=5 * 3600)
def baselines_kept(rel: str, cutoffs: list, n: int = 3000):
    """`baselines` for a run longer than a client stays: the rows, or why it failed, are left on the Volume."""
    import traceback
    out = f"{VOL}/bench/{rel}"; os.makedirs(out, exist_ok=True)
    for f in ("rows.json", "FAILED"):
        if os.path.exists(f"{out}/{f}"): os.remove(f"{out}/{f}")
    vol.commit()
    try:
        rows = baselines.local(rel, cutoffs, n)
        with open(f"{out}/rows.json", "w") as f: json.dump(rows, f)
    except BaseException:
        with open(f"{out}/FAILED", "w") as f: f.write(traceback.format_exc())
        raise
    finally:
        vol.commit()


@app.function(image=image, volumes={VOL: vol}, timeout=300)
def bench_rows(rel: str) -> list:
    vol.reload()
    return json.load(open(f"{VOL}/bench/{rel}/rows.json"))


# ---------- training ----------
# At most four runs at once: parallel runs cost the same GPU time, but they spend the budget before the first curve is read.
# A container Modal interrupts (it happens: 1 in 18 runs on 2026-11-28) is started again, from the beginning, up to twice.
@app.function(image=image, volumes={VOL: vol}, gpu="T4", cpu=4, memory=(16_384, 65_536), timeout=6 * 3600, max_containers=4, retries=2)
def train(job: dict) -> dict:
    """One run: job = {"name", "arm", "release", "cutoff", "seed", "commit", "config": {...}, "overfit": n fans or 0}.
    A config with "weights_of": "experiment/arm" trains nothing: it scores that run's weights under its own config with this one's changes (E5: the `pool`).
    When it ends it leaves <name>/_done/<run>.json (its card) or <name>/_failed/<run>.txt (why): what a watch looks for."""
    paths()
    import pickle, shutil, traceback
    import run as R
    run = f"{job['arm']}-T{job['cutoff']}-s{job['seed']}"
    root = f"{VOL}/runs/{job['name']}"; run_dir = f"{root}/{run}"
    for d in ("_done", "_failed"): os.makedirs(f"{root}/{d}", exist_ok=True)
    try:
        # A run started again by hand starts clean: its curves are one run's. One whose container was taken back goes on from
        # the checkpoint it kept (run.fit), when the job in its folder is this one to the letter.
        mine = f"{run_dir}/job.json"
        try: same = json.load(open(mine)) == job and os.path.exists(f"{run_dir}/resume/last.ckpt")
        except (OSError, ValueError): same = False
        if not same:
            shutil.rmtree(run_dir, ignore_errors=True); os.makedirs(run_dir)
            with open(mine, "w") as f: json.dump(job, f)
        with open(f"{VOL}/bench/{job['release']}/{job['cutoff']}.pkl", "rb") as f:
            p = pickle.load(f)
        over = int(job.get("overfit") or 0)
        tr = p["train"].take(range(over)) if over else p["train"]
        val = {"overfit": True} if over else {"cases": p["cases"], "fans": p["val_fans"], "base": p["base"], "controls": p["controls"]}
        cfg, weights = dict(job["config"]), None
        src = cfg.pop("weights_of", None)                     # "experiment/arm": that run's best weights at this cutoff and seed, scored as this configuration lists them; no training
        if src:
            import glob
            d = f"{VOL}/runs/{src.split('/')[0]}/{src.split('/')[1]}-T{job['cutoff']}-s{job['seed']}"
            cfg = {**{k: v for k, v in json.load(open(f"{d}/card.json"))["config"].items() if k not in ("name", "seed")}, **cfg}
            src_card = json.load(open(f"{d}/card.json"))
            if cfg.get("list_from") == "last":                # only a run that wrote its last step has one: before 2026-12-01 last.ckpt is the best checkpoint again
                assert src_card.get("last_saved"), f"{src} did not keep its last step: train it again with this harness"
                weights = f"{d}/ckpt/last.ckpt"
            else:
                weights = [f for f in glob.glob(f"{d}/ckpt/*.ckpt") if not f.endswith("last.ckpt")][0]
        if cfg.get("album_age") or cfg.get("album_vel"):      # the album's first sale and sales, from the release's purchases before the cutoff (a kept catalogue predates them)
            import pandas as pd, bench as B, data as D
            C = B.purchases(pd.read_parquet(f"{VOL}/dataset/{job['release']}/tables/collection.parquet", columns=B.COLUMNS))
            p["cat"].first, p["cat"].sales = D.album_times(C, p["cat"]); del C
            print("album times:", len(p["cat"].sales), "sales before T;", int((p["cat"].first[1:] >= p["cat"].T).sum()), "rows first sold at or after T", flush=True)
        card = R.fit({**cfg, "name": job["name"], "seed": job["seed"]}, p["cat"], tr, val, run_dir,
                     card={k: job[k] for k in ("name", "arm", "release", "commit")}, weights=weights, kept=vol.commit)
        with open(f"{root}/_done/{run}.json", "w") as f: json.dump(card, f)
        if os.path.exists(f"{root}/_failed/{run}.txt"): os.remove(f"{root}/_failed/{run}.txt")   # an earlier attempt's reason, no longer true
        return card
    except BaseException:
        with open(f"{root}/_failed/{run}.txt", "w") as f: f.write(traceback.format_exc())
        raise
    finally:
        vol.commit()


@app.function(image=image, volumes={VOL: vol}, cpu=4, memory=(8_192, 32_768), timeout=3600)
def summarize(name: str, reference: str = "") -> dict:
    """An experiment's rows: per arm and seed, the lists of its cutoffs scored together, with what they add at equal budget;
    per arm the spread over seeds, which is the noise a difference has to clear; and, with `reference` ("arm", or
    "experiment/arm" for an arm of an earlier experiment), each arm minus it, seeds averaged and fans paired."""
    paths()
    import glob, pickle
    import numpy as np
    import bench as B
    vol.reload()

    def load(exp):
        got = {}
        for card in glob.glob(f"{VOL}/runs/{exp}/*/card.json"):
            c = json.load(open(card)); d = os.path.dirname(card)
            if os.path.exists(f"{d}/ranked.pkl"):
                got.setdefault((c["arm"], c["config"]["seed"]), {})[c["cutoff"]] = (c, pickle.load(open(f"{d}/ranked.pkl", "rb")))
        return got
    runs = load(name)
    bench = {}
    rows = []
    for (arm, seed), by_day in sorted(runs.items()):
        per = []
        for day, (c, ranked) in sorted(by_day.items()):
            if (c["release"], day) not in bench:
                bench[(c["release"], day)] = pickle.load(open(f"{VOL}/bench/{c['release']}/{day}.pkl", "rb"))
            p = bench[(c["release"], day)]
            per.append((p["cases"], p["base"], ranked, p["controls"]))
        r = B.row(f"{name}/{arm}", [(cs, ranked) for cs, _, ranked, _ in per])
        r |= {"seed": seed, "release": c["release"], "commit": c["commit"], "adds": {s: B.adds(per, stratum=s) for s in ("all", "new_band", "old_new_band")},
              "minutes": round(sum(c["minutes"] for c, _ in by_day.values()), 1), "steps": [c["steps"] for c, _ in by_day.values()]}
        rows.append(r)
    spread = {}
    for arm in sorted({a for a, _ in runs}):
        mine = [r for r in rows if r["name"] == f"{name}/{arm}"]
        for label, get in (("recall@300", lambda r: r["metrics"]["all"]["recall@300"][0]), ("adds@300", lambda r: r["adds"]["all"]["adds"][0])):
            v = np.array([get(r) for r in mine], float)
            spread.setdefault(arm, {})[label] = {"mean": round(float(v.mean()), 3), "sd": round(float(v.std(ddof=1)), 3) if len(v) > 1 else None, "seeds": len(v)}
    versus = {}
    if reference:
        ref_exp, ref_arm = reference.split("/") if "/" in reference else (name, reference)
        pool = runs if ref_exp == name else load(ref_exp)
        days = sorted(next(iter(runs.values())))
        seeds_of = lambda src, arm: [[(bench[(by[d][0]["release"], d)]["cases"], by[d][1]) for d in days] for (a, _), by in sorted(src.items()) if a == arm and all(d in by for d in days)]
        for (_, by) in pool.items():                          # the reference's cutoffs may not have been loaded yet
            for d, (c, _) in by.items():
                if (c["release"], d) not in bench: bench[(c["release"], d)] = pickle.load(open(f"{VOL}/bench/{c['release']}/{d}.pkl", "rb"))
        ref = seeds_of(pool, ref_arm); rel = next(iter(runs.values()))[days[0]][0]["release"]
        base = [bench[(rel, d)]["base"] for d in days]
        for arm in sorted({a for a, _ in runs}):
            if ref_exp == name and arm == ref_arm: continue
            mine = seeds_of(runs, arm)
            versus[arm] = {"reference": reference, "seeds": [len(mine), len(ref)],
                           "adds@300": {s: B.versus(mine, ref, stratum=s, base=base) for s in ("all", "new_band", "old_new_band", "single")},
                           "recall@300": {s: B.versus(mine, ref, stratum=s) for s in ("all", "new_band", "own_band", "old_new_band", "single", "buyers_5_49", "buyers_50+")},
                           "recall@100": {s: B.versus(mine, ref, k=100, stratum=s) for s in ("all", "new_band")}}
    return {"rows": rows, "spread": spread, "versus": versus}


@app.function(image=image, volumes={VOL: vol}, cpu=4, memory=(16_384, 65_536), timeout=1800)
def baseline_points(rel: str, cutoffs: list) -> list:
    """Each of today's lists as a point: its recall@300 alone, and what its top 300 add against the walk's next 300.
    A list that is already among today's candidates adds nothing, so it sits at minus what the walk's next 300 add."""
    paths()
    import pickle
    import bench as B
    vol.reload()
    per = [pickle.load(open(f"{VOL}/bench/{rel}/{d}.pkl", "rb")) for d in cutoffs]
    lists = {k: [p["sources"][k] for p in per] for k in ("pop30", "own_band", "walk", "ease", "blend")} | {c: [p["controls"][c] for p in per] for c in ("walk_next", "ease_next")}
    return [{"name": k, "recall@300": B.row(k, [(p["cases"], l) for p, l in zip(per, ls)])["metrics"]["all"]["recall@300"],
             "adds@300": B.adds([(p["cases"], p["base"], l, p["controls"]) for p, l in zip(per, ls)])["each"]["walk_next"]} for k, ls in lists.items()]


@app.function(image=image, volumes={VOL: vol}, cpu=4, memory=(32_768, 98_304), timeout=3600)
def ceiling(rel: str, cutoffs: list, model: str = "e6/attn", seed: int = 0) -> dict:
    """Recall taken apart by what it takes to reach a target (bench.kinds), for today's candidates, the walk's 300, one
    run's 300 and the two together: where the points are, and which targets no list can hold. Beside them two counts
    that are not lists: `dated` (the release holds the album's release date; few do, and not at random) and `new`
    (dated, and released in the 30 days before the cutoff or later), `after` (dated, and released at the cutoff or later:
    nothing built at the cutoff could know it)."""
    paths()
    import pickle
    import numpy as np
    import bench as B
    vol.reload()
    C, _, _, _ = release(rel)
    band_of = C.drop_duplicates("album").set_index("album").band_id
    import pandas as pd
    R = pd.read_parquet(f"{VOL}/dataset/{rel}/tables/releases.parquet", columns=["item_type", "item_id", "album", "release_date"]).dropna(subset=["release_date"])
    R["key"] = R.album.where(R.album.notna(), -R.item_id).astype("int64")       # a standalone single is minus its track id (bench.purchases)
    R = R[R.album.notna() | (R.item_type == "t")]
    born = R.groupby("key").release_date.min().astype("int64")
    exp, arm = model.split("/")
    cut = lambda l: {f: np.asarray(r)[:B.N_BASE] for f, r in l.items()}
    parts = []
    for day in cutoffs:
        p = pickle.load(open(f"{VOL}/bench/{rel}/{day}.pkl", "rb")); cs = p["cases"]
        mine = cut(pickle.load(open(f"{VOL}/runs/{exp}/{arm}-T{day}-s{seed}/ranked.pkl", "rb")))
        sold = C.band_id[C.t < cs.T].dropna().unique()
        lists = {"today": p["base"], "walk": cut(p["sources"]["walk"]), "model": mine, "today+model": B.union(p["base"], mine)}
        rd = born.reindex(cs.targets.album).to_numpy(float)
        dates = {"dated": ~np.isnan(rd), "new": rd >= cs.T - 30 * B.DAY, "after": rd >= cs.T}
        parts.append((cs, {k: np.isfinite(B.ranks(cs, l)) for k, l in lists.items()} | dates, B.kinds(cs.targets, np.isin(band_of.reindex(cs.targets.album).to_numpy(), sold))))
    return {"release": rel, "cutoffs": cutoffs, "model": f"{model}, seed {seed}", "fans": int(sum(len(cs.fans) for cs, _, _ in parts)),
            "targets": int(sum(len(cs.targets) for cs, _, _ in parts)), "kinds": B.reach(parts)}


@app.function(image=image, volumes={VOL: vol}, timeout=600)
def cards(name: str = "") -> list:
    import glob
    vol.reload()
    return [json.load(open(c)) | {"dir": os.path.dirname(c)} for c in sorted(glob.glob(f"{VOL}/runs/{name or '*'}/*/card.json"))]


@app.function(image=image, volumes={VOL: vol}, timeout=600)
def read_run(run_dir: str, tail: int = 0) -> dict:
    """A run's files as text, for reading a run from the laptop: the card and the metrics table."""
    import glob
    vol.reload()
    csv = open(f"{run_dir}/csv/metrics.csv").read()
    return {"card": json.load(open(f"{run_dir}/card.json")), "metrics_csv": csv if not tail else "\n".join(csv.splitlines()[:1] + csv.splitlines()[-tail:]),
            "files": sorted(os.path.relpath(p, run_dir) for p in glob.glob(f"{run_dir}/**", recursive=True) if os.path.isfile(p))}


# ---------- TensorBoard over the Volume (`modal serve`: up while it is served, at a public URL) ----------
@app.function(image=image, volumes={VOL: vol}, max_containers=1, scaledown_window=120)
@modal.web_server(6006, startup_timeout=120)
def tensorboard():
    """TensorBoard's own server over the runs. A container sees the Volume as it was when it started, and this one
    stops two minutes after the last request: close the tab, wait, and reopen to see runs written since."""
    subprocess.Popen(["tensorboard", "--logdir", f"{VOL}/runs", "--host", "0.0.0.0", "--port", "6006", "--reload_interval", "30"])


# ---------- from the laptop ----------
# ---------- the candidate model on other surfaces (S1, S2): no training, a finished run's weights scored ----------
@app.function(image=image, volumes={VOL: vol}, cpu=8, memory=(32_768, 131_072), timeout=5 * 3600)
def surface_check(kind: str, name: str, rel: str, day: str, src: str, rev: str = "", cases: int = 800, fans_n: int = 1500) -> dict:
    """`kind` "like": Like this from one seed, the model's routes against today's engine (surfaces.like_check). "taste":
    the model's score as a sorter of lists a fan looks at (surfaces.taste_check). `src`: "experiment/arm", trained as of
    `day` with its last step and its averaged weights kept. runs/<name>/summary.json, or failed.txt with the reason."""
    paths()
    import pickle, traceback
    import bench as B, recs, surfaces as S
    vol.reload()
    out = f"{VOL}/runs/{name}"; os.makedirs(out, exist_ok=True)
    for f in ("failed.txt", "summary.json"):
        if os.path.exists(f"{out}/{f}"): os.remove(f"{out}/{f}")
    vol.commit()
    try:
        d = f"{VOL}/runs/{src.split('/')[0]}/{src.split('/')[1]}-T{day}-s0"
        card = json.load(open(f"{d}/card.json"))
        assert card.get("last_saved"), f"{src} at {day} did not keep its last step"
        with open(f"{VOL}/bench/{rel}/{day}.pkl", "rb") as f:
            cat = pickle.load(f)["cat"]
        C, person, first, seen = release(rel)
        T = int(cat.T)
        weights = {"last": f"{d}/ckpt/last.ckpt", "avg": f"{d}/ckpt/avg.pt"}
        if kind == "like":
            res = S.like_check(C, person, T, cat, card["config"], weights, cases=cases, log=recs.log)
        elif kind == "like-taste":                            # S1b: today's walk, then the asking fan's taste
            res = S.like_check(C, person, T, cat, card["config"], {"last": weights["last"]}, cases=cases, log=recs.log, taste=(100, 200, 500))
        else:
            res = S.taste_check(C, person, T, cat, card["config"], weights, B.pick(C, T, seen, fans_n, person=person), log=recs.log)
        res |= {"name": name, "kind": kind, "source": src, "release": rel, "commit": rev}
        with open(f"{out}/summary.json", "w") as f: json.dump(res, f)
        vol.commit()
        return res
    except Exception:
        with open(f"{out}/failed.txt", "w") as f: f.write(traceback.format_exc())
        vol.commit()
        raise


# ---------- round 3, a-like: Like this's arms on two rulers (likearms.py), then the learned fusion (likelearn.py) ----------
like_fit_image = rank_image.add_local_file(HERE / "likelearn.py", "/app/train/likelearn.py")


@app.function(image=image, volumes={VOL: vol}, cpu=8, memory=(32_768, 98_304), timeout=4 * 3600)
def like2_cases(name: str, rel: str, day: str, src: str, ruler: str, which: str, cases: int = 800) -> dict:
    """One set of cases (ruler r1 or r2, fans of bucket val or train) as of `day` with the weights of `src` trained as of it.
    Keeps every 200 cases under runs/<name>/ and does only the missing ones when started again (a taken container loses
    under ten minutes of cases and the graph's build, about as long again); refuses a fourth start."""
    paths()
    import pickle
    import bench as B, recs, surfaces as S
    vol.reload()
    out = f"{VOL}/runs/{name}"; os.makedirs(out, exist_ok=True)
    starts = int(open(f"{out}/starts").read()) if os.path.exists(f"{out}/starts") else 0
    assert starts < 4, f"{name}: started {starts} times already"
    open(f"{out}/starts", "w").write(str(starts + 1)); vol.commit()
    d = f"{VOL}/runs/{src.split('/')[0]}/{src.split('/')[1]}-T{day}-s0"
    card = json.load(open(f"{d}/card.json"))
    assert card.get("last_saved"), f"{src} at {day} did not keep its last step"
    with open(f"{VOL}/bench/{rel}/{day}.pkl", "rb") as f:
        cat = pickle.load(f)["cat"]
    C, person, first, seen = release(rel)
    T = int(cat.T)
    assert pd_date(T) == day, f"the catalogue is as of {pd_date(T)}, not {day}"
    res = S.like2_run(C, person, T, cat, card["config"], f"{d}/ckpt/last.ckpt", ruler, which, out, cases=cases, log=recs.log, commit=vol.commit)
    res |= {"name": name, "source": src, "release": rel, "starts": starts + 1}
    with open(f"{out}/done.json", "w") as f: json.dump(res, f)
    vol.commit()
    return res


def pd_date(T: int) -> str:
    import datetime
    return datetime.datetime.fromtimestamp(T / 1000, datetime.timezone.utc).strftime("%Y-%m-%d")


@app.function(image=like_fit_image, volumes={VOL: vol}, cpu=8, memory=(16_384, 65_536), timeout=3600)
def like2_fit(prefix: str, learn: bool = True) -> dict:
    """The learned fusion fitted on the training sets and every arm summarised on the validation sets: runs/<prefix>/summary.json. Short (minutes), lost whole if taken."""
    sys.path[:0] = ["/app/train"]
    import likelearn as LL
    vol.reload()
    out = f"{VOL}/runs/{prefix}"; os.makedirs(out, exist_ok=True)
    res = LL.main(f"{VOL}/runs", prefix, f"{out}/summary.json", learn=learn)
    vol.commit()
    return res


@app.function(image=like_fit_image, volumes={VOL: vol}, cpu=8, memory=(16_384, 65_536), timeout=3600)
def like2_fit_b(train: str, val: str, name: str) -> dict:
    """Stage B: engines and Blended on them, the learned model on both label sets: runs/<name>/summary.json. Minutes, lost whole if taken."""
    sys.path[:0] = ["/app/train"]
    import likelearn as LL
    vol.reload()
    out = f"{VOL}/runs/{name}"; os.makedirs(out, exist_ok=True)
    res = LL.main_b(f"{VOL}/runs", train, val, f"{out}/summary.json")
    vol.commit()
    return res


# ---------- the ranker (R0 on): the night's tables a cutoff, a fit an arm and seed, the benchmark's row ----------
RANK_FANS = 3000   # training fans a cutoff, the night's FANS_PER_CUTOFF; the benchmark's own cap on validation fans


HALF = {"val": "select", "confirm": "confirm"}   # a table's kind -> the half of the validation fans it holds (bench.half)


def lag_of(cfg: dict) -> int:
    """The days of labels a training cutoff must have behind it for this configuration (rank.grid)."""
    return cfg.get("lag_days", cfg.get("label_days", 30))


def timed(cfg: dict, cat, C) -> None:
    """A model with the album's age or sales (round 3, a-cg) reads each album's first sale and sales before the cutoff from
    the release's purchases: a kept catalogue predates them (as `train` does)."""
    if cfg.get("album_age") or cfg.get("album_vel"):
        import data as D
        cat.first, cat.sales = D.album_times(C, cat)


def lists_path(rel: str, lists: str, day: str, kind: str) -> str:
    return f"{VOL}/bench/{rel}/rank/lists/{lists.replace('/', '-')}/{day}-{kind}.parquet"


@app.function(image=image, volumes={VOL: vol}, cpu=8, memory=(32_768, 98_304), timeout=2 * 3600, max_containers=10)
def cg_lists(rel: str, day: str, kind: str, src: str, seed: int = 0, of: str = "", model_day: str = "") -> dict:
    """A candidate model as a source for the ranker (run.lists), kept on the Volume: for the fans of the ranker's table at
    this cutoff, the model's top 300, its thin 300 and its score for each of the table's candidates. `src`: "experiment/arm",
    trained as of this cutoff with its last step kept; the list is from that step. On a CPU: a table's fans are few.
    `of`: a rebuilt table's variant, whose own rows are scored (its night-side candidates can differ at the edge from
    the first build's: the walk and EASE are recomputed in another container). `model_day`: the model was trained as of
    that earlier day and lists at `day` (S3): the fans' purchases up to `day`, over the albums it knew then (data.stale)."""
    paths()
    import pickle, time
    import pandas as pd
    import data as D, run as R
    vol.reload()
    to = lists_path(rel, src, day, f"{kind}-{of}" if of else kind)
    if os.path.exists(to) or (of and os.path.exists(f"{VOL}/bench/{rel}/rank/{day}-{kind}-{of}.parquet")):   # scored already, or the table it is for is whole
        return {"day": day, "kind": kind, "of": of, "kept": True}
    t0 = time.time()
    run, _, which = src.partition("@")                        # "experiment/arm"; "@avg" for its averaged weights; "@k600" for longer lists
    d = f"{VOL}/runs/{run.split('/')[0]}/{run.split('/')[1]}-T{model_day or day}-s{seed}"
    card = json.load(open(f"{d}/card.json"))
    assert card.get("last_saved"), f"{run} at {model_day or day} did not keep its last step"
    weights = f"{d}/ckpt/avg.pt" if which == "avg" else f"{d}/ckpt/last.ckpt"
    k = int(which[1:]) if which[:1] == "k" and which[1:].isdigit() else 300    # "@k600": the two lists 600 long, for a wide table
    assert (which in ("", "avg") or k != 300) and os.path.exists(weights), (which, weights)
    with open(f"{VOL}/bench/{rel}/{model_day or day}.pkl", "rb") as f:
        cat = pickle.load(f)["cat"]
    base = pd.read_parquet(f"{VOL}/bench/{rel}/rank/{day}-{kind}{f'-{of}-raw' if of else ''}.parquet", columns=["fan", "album"])
    want = {int(f): x.album.to_numpy() for f, x in base.groupby("fan")}
    C = release(rel)[0]
    timed(card["config"], cat, C)
    if model_day:
        assert not (card["config"].get("album_age") or card["config"].get("album_vel")), "a timed model's lists at a later day are not built"
        C, cat = D.stale(C, cat, int(pd.Timestamp(day, tz="UTC").timestamp() * 1000))
    out = R.lists(card["config"], cat, D.Fans(C, cat, fans=list(want)), weights, want, k=k)
    os.makedirs(os.path.dirname(to), exist_ok=True)
    out.to_parquet(to + ".part"); os.replace(to + ".part", to); vol.commit()
    return {"day": day, "kind": kind, "of": of, "fans": int(out.fan.nunique()), "rows": len(out), "top": int((out.cg_top > 0).sum()), "thin": int((out.thin_top > 0).sum()),
            "asked": int(sum(len(v) for v in want.values())), **({"model_day": model_day} if model_day else {}), "steps": card["steps"], "minutes": round((time.time() - t0) / 60, 1)}


@app.function(image=rank_image, volumes={VOL: vol}, cpu=4, memory=(16_384, 65_536), timeout=3600)
def rank_cg_check(rel: str, days: list, lists: str, seed: int = 0) -> dict:
    """R1's first check, a training cutoff at a time: the candidate model's own top 300 scored on the ranker's training
    fans (fans the model trained on) beside the run's row on that cutoff's validation fans (fans it never saw)."""
    paths()
    import pandas as pd
    import bench as B, rank as R
    vol.reload()
    C, person, first, seen = release(rel)
    out = {}
    for day in days:
        L = pd.read_parquet(lists_path(rel, lists, day, "train"))
        L = L[L.cg_top > 0].sort_values(["fan", "cg_top"])
        ranked = {int(f): x.album.to_numpy() for f, x in L.groupby("fan", sort=False) if f != person}
        m = B.row("train fans", [(B.cases(C, R.day_ms(day), list(ranked), first), ranked)])["metrics"]
        run = lists.partition("@")[0]
        card = json.load(open(f"{VOL}/runs/{run.split('/')[0]}/{run.split('/')[1]}-T{day}-s{seed}/card.json"))
        out[day] = {"train_fans": {k: m[k]["recall@300"] for k in ("all", "new_band", "own_band")}, "val_fans": card["row"]["recall@300"],
                    "val_last_step": card["last"].get("val/recall300"), "pick": card.get("pick"), "avg": (card.get("avg") or {}).get("row", {}).get("all")}
    return out


@app.function(image=rank_image, volumes={VOL: vol}, cpu=4, memory=4_096, timeout=1800)
def rank_tests() -> str:
    """rank/test_rank.py where LightGBM loads."""
    r = subprocess.run([sys.executable, "/app/rank/test_rank.py"], capture_output=True, text=True, cwd="/app/rank")
    return f"exit {r.returncode}\n{r.stdout[-2000:]}{r.stderr[-2000:]}"


@app.function(image=rank_image, volumes={VOL: vol}, cpu=8, memory=(32_768, 98_304), timeout=4 * 3600, max_containers=10)
def rank_table(rel: str, day: str, kind: str, n: int = RANK_FANS, variant: str = "", lists: str = "") -> dict:
    """One table kept on the Volume, bench/<rel>/rank/<day>-<kind>.parquet (`-n<fans>` when it is not the night's 3,000); a kept one is not built again. `val`: the
    benchmark's validation fans at a benchmark cutoff (bench.pick, as `baselines`). `train`: the night's sample of
    training-bucket fans (recs.sample_fans, by hash) and the person, who trains and is never scored. `variant`, with a
    candidate model's `lists` (cg_lists): "feat" the night's candidates with the model's score and rank on them; "cgthin"
    the model's top 300 and thin 300 joined as candidates through the night's own `cases`, in two calls with a scoring of
    its rows between them (the first leaves `-cgthin-raw`, the second joins the scores); "cgonly" that table without the
    rows only the thin list named; "wide@k600" as "cgthin" with the walk and EASE 600 long too and each row's place in
    the model's lists kept, to cut any ratio of sources from (rank.take); "pick@k600" the shape R6 chose, built as it
    is: the night's 300 from the walk and EASE, the model's first 600, its thin list's first 300. A "+name" after a
    variant ("pick@k600+stale") is the same shape under a name of its own, from another model's lists; "+stale" (S3) is
    an older model's, where a row for an album that model never saw keeps no score."""
    paths()
    import time
    import bench as B, recs, rank as R
    stem = f"{VOL}/bench/{rel}/rank/{day}-{kind}{'' if n == RANK_FANS else f'-n{n}'}"
    to = f"{stem}{f'-{variant}' if variant else ''}.parquet"
    vol.reload()
    if os.path.exists(to):
        return {"day": day, "kind": kind, "n": n, "variant": variant, "kept": True}
    t0 = time.time()
    import pandas as pd
    T = R.day_ms(day)

    def build(extra=None, wide=0):
        C, person, first, seen = release(rel)
        if kind in HALF:                                      # the benchmark's validation fans, or the half held back for the ship gate
            fans = B.pick(C, T, seen, RANK_FANS, person=person, which=HALF[kind])
        else:
            fans = sorted(set(recs.sample_fans(C, T, person, ("train",), n, day, seen)) | {person})
        return R.table(C, T, fans, first, extra=extra, wide=wide)
    core, _, alt = variant.partition("+")
    what, _, tag = core.partition("@")                        # "cgthin@avg": the same table from another source's lists, under its own name
    lk = kind if n == RANK_FANS else f"{kind}-n{n}"
    thin = f"cgthin@{tag}" if tag else "cgthin"
    if what == "feat":
        F = R.with_cg(pd.read_parquet(f"{stem}.parquet"), pd.read_parquet(lists_path(rel, lists, day, lk)))
    elif what == "cgonly":
        F = R.drop_thin_only(pd.read_parquet(f"{stem}-{thin}.parquet"))
    elif what in ("cgthin", "wide", "pick"):
        raw = f"{stem}-{variant}-raw.parquet"
        if not os.path.exists(raw):
            L = pd.read_parquet(lists_path(rel, lists, day, lk))
            extra = R.extras(L, thin=True, cg_k=int(tag[1:]), thin_k=300) if what == "pick" else R.extras(L, thin=True)
            F = build(extra, wide=int(tag[1:]) if what == "wide" else 0)
            F.to_parquet(raw + ".part"); os.replace(raw + ".part", raw); vol.commit()
            return {"day": day, "kind": kind, "n": n, "variant": variant, "stage": "raw", "rows": len(F), "minutes": round((time.time() - t0) / 60, 1)}
        F = R.with_cg(pd.read_parquet(raw), pd.read_parquet(lists_path(rel, lists, day, f"{lk}-{variant}")), keep_tops=what in ("wide", "pick"), missing=alt == "stale")   # only an older model's lists may leave a row unscored
    else:
        assert not variant, variant
        F = build()
    os.makedirs(os.path.dirname(to), exist_ok=True)
    F.to_parquet(to + ".part"); os.replace(to + ".part", to); vol.commit()
    return {"day": day, "kind": kind, "n": n, "variant": variant, "fans": int(F.fan.nunique()), "rows": len(F), "positives": int(F.y.sum()),
            "per_fan": round(len(F) / max(F.fan.nunique(), 1), 1), "minutes": round((time.time() - t0) / 60, 1)}


AR_LISTS, AR_FANS = "r1cg/final@k600", 3000   # round 3 (a-rank): the model whose vectors more.py reads; training fans a cutoff


@app.function(image=image, volumes={VOL: vol}, cpu=8, memory=(32_768, 131_072), timeout=3 * 3600, max_containers=6)
def ar_table(rel: str, day: str, kind: str, variant: str = "ar3", lists: str = AR_LISTS, table: str = "pick@k600", n: int = AR_FANS) -> dict:
    """Round 3 (a-rank, ml/research/v3-2x/a-rank): a kept `pick@k600` table with rank/more.py's sources and features, kept as
    bench/<rel>/rank/<day>-<kind>-<variant>.parquet with its checks in a .json beside it; a kept one is not built again
    (about half an hour: short enough to lose whole). Training: the first AR_FANS of the 12,000-fan table's fans in the
    night's order (rank.first_fans, the fans `"fans": 3000` reads from that table) and the person; validation: the table's
    fans. Rows the new sources add get the night's features from recs.cases and the model's score from its vectors
    (`cg_new`, checked on the old rows against the kept lists' own score). Stage B: `lists` another model's (its vectors
    read here), `table` the kept table built from them, `n` training fans (a training table of other than AR_FANS is
    named `-n<n>`, as rank_fit reads it)."""
    paths()
    import pickle, time
    import numpy as np, pandas as pd, torch
    import torch.nn.functional as Fn
    import data as D, run as RN, recs, rank as R, more as MO
    root = f"{VOL}/bench/{rel}/rank"; to = f"{root}/{day}-{kind}{f'-n{n}' if kind == 'train' and n != AR_FANS else ''}-{variant}.parquet"
    vol.reload()
    if os.path.exists(to):
        return {"day": day, "kind": kind, "kept": True}
    t0, T = time.time(), R.day_ms(day)
    C, person, first, seen = release(rel)
    base = pd.read_parquet(f"{root}/{day}-{kind}{'-n12000' if kind == 'train' else ''}-{table}.parquet")
    if kind == "train":
        base = base[base.fan.isin(R.first_fans(set(base.fan.unique()) - {person}, day, n) | {person})].reset_index(drop=True)
    fans = sorted(int(f) for f in base.fan.unique())
    run = lists.partition("@")[0]
    d = f"{VOL}/runs/{run.split('/')[0]}/{run.split('/')[1]}-T{day}-s0"
    card = json.load(open(f"{d}/card.json"))
    assert card.get("last_saved"), f"{run} at {day} did not keep its last step"
    with open(f"{VOL}/bench/{rel}/{day}.pkl", "rb") as f:
        cat = pickle.load(f)["cat"]
    assert int(cat.T) == T, (cat.T, T)
    timed(card["config"], cat, C)
    cfg = {**RN.DEFAULTS, **card["config"], "pool": "all"}    # as run.lists builds it
    model = RN.CG(cfg, cat, {"overfit": True})
    ck = torch.load(f"{d}/ckpt/last.ckpt", map_location="cpu", weights_only=False)
    model.load_state_dict(ck.get("state_dict", ck)); model.eval()
    with torch.no_grad():
        V = Fn.normalize(model.scored(model.ids), dim=-1).numpy()   # as run.lists scores them: a timed model's albums with their age and sales at T
        vidx = pd.Index(cat.albums[model.ids.numpy() - 1])
        allf, us = D.Fans(C, cat), []                         # every fan with a purchase before T: the knn's pool and the table's fans
        for b in torch.utils.data.DataLoader(RN.Serving(allf, cat.T, cfg["max_len"]), batch_size=512, shuffle=False, collate_fn=D.collate):
            u = model.m.fans(b["ctx"], b["age"]); assert u.shape[1] == 1, u.shape
            us.append(Fn.normalize(u[:, 0], dim=-1).numpy())
        U, uidx = np.concatenate(us), pd.Index(allf.fans)
        temp = float(model.m.log_temp.exp().clamp(0.01, 1.0))
    del model, ck
    recs.log(f"vectors {day}: {len(V):,} albums, {len(U):,} fans, {(time.time() - t0) / 60:.1f} min")
    g = recs.Graph(C, T)
    M, new = MO.build(g, C, T, fans, {int(f): x.album.to_numpy() for f, x in base.groupby("fan")}, U, uidx, V, vidx, temp, log=recs.log)
    A = pd.DataFrame({"ent_type": "a", "ent_id": first.index.to_numpy(), "first_purchase": first.to_numpy()})
    N = recs.cases(g, C.assign(ent=C.album), sorted(new), A, extra=new)
    N = N.merge(pd.DataFrame([(f, a) for f, v in new.items() for a in v], columns=["fan", "album"]), on=["fan", "album"]).drop(columns="src_extra")
    N["y"], _ = recs.labels(N, C, T)
    flagged = int((N[["src_walk", "src_ease", "src_new"]].sum(axis=1) > 0).sum())   # the night's sources named it here, not in the kept table's build (ties): the reference's rows are the kept table's
    N = N.assign(src_walk=np.int8(0), src_ease=np.int8(0), src_new=np.int8(0))
    N = N.assign(cg_top=0, thin_top=0, src_cg=np.int8(0), src_thin=np.int8(0), cg=np.nan)
    F = pd.concat([base.assign(old=True), N.assign(old=False)], ignore_index=True).merge(M, on=["fan", "album"], how="left", validate="one_to_one")
    assert F[MO.FLAGS].notna().all(axis=None), "a row more.build did not score"
    F["cg"] = np.where(F.old, F.cg, F.cg_new).astype(np.float32)
    o = F[F.old]
    rr = R.rerank(o)
    pos = lambda m: int(F.y[m].sum())
    checks = {"day": day, "kind": kind, "fans": len(fans), "rows": len(F), "old_rows": int(F.old.sum()), "new_rows": int((~F.old).sum()),
              "positives": {"old": pos(F.old), "new": pos(~F.old), **{s: [int(F[s][~F.old].sum()), pos(~F.old & (F[s] > 0))] for s in MO.FLAGS},
                            **{f"{s} all": [int(F[s].sum()), pos(F[s] > 0)] for s in MO.FLAGS}},
              "cg_new_minus_cg": {q: float(np.nanquantile(np.abs(o.cg_new - o.cg), q)) for q in (0.5, 0.99, 1.0)},
              "rerank_same": {c: float((rr[c].to_numpy() == o[c].to_numpy()).mean()) for c in ("rp3_rank", "ease_rank", "cg_rank")},
              "columns": {c: {"nunique": int(F[c].nunique()), "mean": float(F[c].mean()), "nan": float(F[c].isna().mean())} for c in MO.COLUMNS + ["cg"]},
              "new_rows_night_flagged": flagged, "temp": temp, "minutes": round((time.time() - t0) / 60, 1)}
    # Old rows keep the kept table's own ranks: rank.take cuts the walk and EASE by them before an arm's rerank (ar1 lost
    # rows to ranks taken over the wide table). New rows' ranks are recs.cases' own and are only read after a rerank.
    F = F.drop(columns=["old", "cg_new"])
    F["cg_rank"] = F.cg_rank.fillna(F.cg.groupby(F.fan.to_numpy()).rank(ascending=False)).astype(np.float32)
    ref = dict(walk=300, ease=300, cg=600, thin=300)             # `final`'s cut: on the kept table it drops tied zero scores ranked past 300
    a, b = R.take(F, **ref), R.take(base, **ref)
    checks["ref_rows"] = [len(a), len(b), len(base)]
    assert len(a) == len(b) and (a[["fan", "album"]].to_numpy() == b[["fan", "album"]].to_numpy()).all(), f"the reference's cut must give the kept table's: {checks['ref_rows']}"
    assert checks["cg_new_minus_cg"][1.0] < 1e-3, f"the vectors read here do not score as the kept lists do: {checks['cg_new_minus_cg']}"   # ar3: 1.1e-5
    F.to_parquet(to + ".part"); os.replace(to + ".part", to)
    with open(to[:-8] + ".json", "w") as f: json.dump(checks, f, indent=1)
    vol.commit()
    return checks


@app.function(image=rank_image, volumes={VOL: vol}, cpu=8, memory=(16_384, 131_072), timeout=4 * 3600, max_containers=10)
def rank_fit(job: dict) -> dict:
    """One arm and seed: at each benchmark cutoff the fit on its training tables, then the ranker's top 300 a validation
    fan; the benchmark's row over the cutoffs. Beside it, from the same validation tables: the candidates as a set and
    BLEND's order of them (R0's two checks). The lists are kept under runs/<name>/ for paired comparisons later.
    `val_table`: the validation table's variant when it is not training's (S3: the same fit, scored on an older model's lists).
    A config may say `n_cutoffs` (training cutoffs a fit, 5), and `fans` a cutoff out of a table built for `table_fans` (R2);
    `label_days` (the label's window, 30) and `lag_days` (how far back training must sit, the label's window unless
    said); `grade` and `gain` (purchases that count more: rank.graded) (R3); `fan` (the fan's taste as features:
    rank.fan_features) and `drop_features` (R4)."""
    paths()
    import pickle, time
    import numpy as np, pandas as pd
    import bench as B, recs, rank as R
    vol.reload()
    t0 = time.time()
    rel, cfg = job["release"], job["config"]
    done = f"{VOL}/runs/{job['name']}/{job['arm']}-s{job['seed']}.json"
    was = R.kept(done, job)                                   # a run whose container was replaced starts again: a fit it finished is not fitted twice (R5b, 2026-12-03)
    if was is not None:
        recs.log(f"{job['arm']} seed {job['seed']}: kept from before, not fitted again")
        return was
    feats = (cfg.get("features") or recs.FEATURES) + cfg.get("add_features", []) + (R.FAN_FEATURES if cfg.get("fan") else [])
    feats = [f for f in feats if f not in cfg.get("drop_features", [])]
    taste = (lambda t, T: R.with_fan(t, R.fan_features(C, T, t.fan.unique(), first))) if cfg.get("fan") else (lambda t, T: t)
    cut = (lambda t: R.take(t, **cfg["take"])) if cfg.get("take") else (lambda t: t)   # so many albums a source, out of a wide table (R6)
    if cfg.get("rerank"):                                     # round 3 (a-rank): the rank features over the rows an arm keeps
        cut = (lambda c: lambda t: R.rerank(c(t)))(cut)
    var = f"-{cfg['table']}" if cfg.get("table") else ""
    vvar = f"-{cfg['val_table']}" if cfg.get("val_table") else var
    C, person, first, seen = release(rel)
    root = f"{VOL}/bench/{rel}/rank"
    lists, blend, cand, gain, rows_n = [], [], [], np.zeros(len(feats)), []
    fans_n, built, days = cfg.get("fans", RANK_FANS), cfg.get("table_fans", RANK_FANS), cfg.get("label_days", R.HORIZON)

    def train_table(d):
        t = cut(pd.read_parquet(f"{root}/{d}-train{'' if built == RANK_FANS else f'-n{built}'}{var}.parquet"))
        if days != R.HORIZON:
            t["y"] = R.label(t, C, R.day_ms(d), days)
        t = taste(t, R.day_ms(d))
        return t if fans_n >= built else t[t.fan.isin(R.first_fans(set(t.fan.unique()) - {person}, d, fans_n) | {person})]
    for day, train_days in R.grid(job["cutoffs"], cfg.get("n_cutoffs", R.N_CUTOFFS), lag_of(cfg)).items():
        T = R.day_ms(day)
        vk = job.get("val_kind", "val")
        cs = B.cases(C, T, B.pick(C, T, seen, RANK_FANS, person=person, which=HALF[vk]), first)
        tr = [train_table(d) for d in train_days]
        va = taste(cut(pd.read_parquet(f"{root}/{day}-{vk}{vvar}.parquet")), T)
        scores = []
        for s in cfg.get("bag") or [job["seed"]]:             # "bag": [seeds], each fit's scores averaged a row before ranking (stage B's bag5)
            kept_at = f"{VOL}/runs/{job['name']}/{job['arm']}-s{job['seed']}-bag/{day}-s{s}.npy" if cfg.get("bag") else None
            if kept_at and os.path.exists(kept_at) and len(np.load(kept_at)) == len(va):   # a bag's fit already done before a restart
                scores.append(np.load(kept_at)); continue
            m = R.fit(tr, feats, s, grade=cfg.get("grade"), gain=cfg.get("gain", 2.0), **cfg.get("params", {}))
            scores.append(m.predict(va[feats])); gain += m.booster_.feature_importance("gain")
            if kept_at:
                os.makedirs(os.path.dirname(kept_at), exist_ok=True); np.save(kept_at, scores[-1]); vol.commit()
        lists.append((cs, R.ranked(va, R.bag(scores))))
        blend.append((cs, R.ranked(va, va.blend))); cand.append((cs, R.ranked(va, va.blend, k=10**9)))
        rows_n.append(int(sum(len(t) for t in tr)))
        recs.log(f"{job['arm']} seed {job['seed']} cutoff {day}: fit on {rows_n[-1]:,} rows of {train_days}")
    out = f"{VOL}/runs/{job['name']}"; os.makedirs(out, exist_ok=True)
    with open(f"{out}/{job['arm']}-s{job['seed']}.pkl", "wb") as f:
        pickle.dump({R.day_of(cs.T): {int(k): np.asarray(v) for k, v in r.items()} for cs, r in lists}, f)
    vol.commit()
    row = B.row(f"{job['name']}/{job['arm']}", lists) | {"seed": job["seed"], "release": rel, "commit": job["commit"]}
    res = {"row": row, "blend": B.row("blend", blend)["metrics"]["all"], "candidates": B.row("candidates", cand, ks=(None,))["metrics"]["all"],
           "gain": dict(sorted(zip(feats, (100 * gain / gain.sum()).round(1).tolist()), key=lambda x: -x[1])),
           "train_rows": rows_n, "minutes": round((time.time() - t0) / 60, 1)}
    res = json.loads(json.dumps(res))                         # as a restart will read it back
    R.keep(done, job, res); vol.commit()
    return res


@app.function(image=rank_image, volumes={VOL: vol}, cpu=16, memory=(16_384, 131_072), timeout=6 * 3600, max_containers=8)
def rank_tune(job: dict) -> dict:
    """One setting, tried where the benchmark's fans are not (R5). At each benchmark cutoff the ranker is fitted on its
    training cutoffs but the newest, and scored on the newest's table: training-bucket fans, a month after anything it
    was fitted on. The yardstick is rank.hits in the top 100 (and 300, and the little-bought alone), read at each tree
    count in `at` from one fit. job: {"release", "cutoffs", "config" (the reference's), "params", "at", "seed"}."""
    paths()
    import time
    import numpy as np, pandas as pd
    import recs, rank as R
    vol.reload()
    t0 = time.time()
    tried = f"{VOL}/runs/{job['name']}/tune" if job.get("name") else None     # a pass that starts again asks for the same settings: each is fitted once
    was = R.held(tried, job) if tried else None
    if was is not None:
        return was
    cfg, params = job["config"], job["params"]
    feats = [f for f in (cfg.get("features") or recs.FEATURES) + cfg.get("add_features", []) if f not in cfg.get("drop_features", [])]
    var = f"-{cfg['table']}" if cfg.get("table") else ""
    built = cfg.get("table_fans", RANK_FANS)                  # the tables' size: the reference's own (R5b: 12,000 fans a cutoff)
    cut = (lambda t: R.take(t, **cfg["take"])) if cfg.get("take") else (lambda t: t)
    read = lambda d: cut(pd.read_parquet(f"{VOL}/bench/{job['release']}/rank/{d}-train{'' if built == RANK_FANS else f'-n{built}'}{var}.parquet"))
    out = {n: {"hits100": [], "hits300": [], "niche100": []} for n in job["at"]}
    for day, days in R.grid(job["cutoffs"], cfg.get("n_cutoffs", R.N_CUTOFFS)).items():
        if job.get("gates") and day not in job["gates"]:      # the benchmark cutoffs whose training side this setting is tried on (all, unless said)
            continue
        m = R.fit([read(d) for d in days[:-1]], feats, job.get("seed", 0), grade=cfg.get("grade"), gain=cfg.get("gain", 2.0), **params)
        tu = read(days[-1]); X = tu[feats]
        niche = np.expm1(tu["pop"].to_numpy()) < R.NICHE_BUYERS - 0.5
        for n in job["at"]:
            sc = m.predict(X, num_iteration=n)
            out[n]["hits100"].append(R.hits(tu, sc, 100)); out[n]["hits300"].append(R.hits(tu, sc, 300)); out[n]["niche100"].append(R.hits(tu, sc, 100, only=niche))
    res = {"params": params, "at": {str(n): v for n, v in out.items()}, "seed": job.get("seed", 0), "minutes": round((time.time() - t0) / 60, 1)}
    if tried:
        R.hold(tried, job, res); vol.commit()
    return res


# Preemption (Modal's documentation, read 2026-12-03): a function's container can be taken back at any time and the function is
# started again with the same input, as often as it happens; only a CPU function can opt out (`nonpreemptible`, three times
# the price of its CPU and memory), a GPU function cannot. So here:
#   - a pass that only directs other functions (rank_tuning, rank_bo, rank_experiment) opts out: it uses almost nothing, and
#     taken back it cancelled every fit under it and began again (R5b: twice, $25 over its budget, no result);
#   - what it directs keeps its result by its job (rank_table, cg_lists, rank_fit, rank_tune), so a pass that does start
#     again reads what is done; a pass counts its starts and refuses a third (rank.started);
#   - a training on a GPU keeps a checkpoint every few epochs and goes on from it (ml/cg/run.py).
MAX_PASS_STARTS = 2


def pass_stopped(out: str) -> bool:
    """True, with failed.txt saying so, when this pass has started too often to be started again. Commits either way."""
    import rank as R
    n = R.started(out, MAX_PASS_STARTS)
    if n is None:
        with open(f"{out}/failed.txt", "w") as f: f.write(f"stopped: this pass was started {MAX_PASS_STARTS} times and never ended; remove {out}/starts to run it again")
    vol.commit()
    return n is None


@app.function(image=rank_image, volumes={VOL: vol}, timeout=10 * 3600, nonpreemptible=True)
def rank_tuning(s: dict, rev: str) -> dict:
    """The settings pass, left running (R5): the reference's settings at three seeds (the yardstick's noise); a grid of
    capacity and rate; then single changes around its best, each kept only if it is ahead at every cutoff; the kept
    ones together; and the chosen settings fitted as the night fits (all five cutoffs) at the spec's seeds, scored on the
    benchmark against the reference. runs/<name>/summary.json when whole, failed.txt with the reason when not."""
    paths()
    import traceback
    import numpy as np
    import rank as R
    out = f"{VOL}/runs/{s['name']}"; os.makedirs(out, exist_ok=True)
    for f in ("failed.txt", "summary.json"):
        if os.path.exists(f"{out}/{f}"): os.remove(f"{out}/{f}")
    if pass_stopped(out): return {"name": s["name"], "stopped": True}
    try:
        cfg = s["base"]
        job = lambda params, at, seed=0: {"name": s["name"], "release": s["release"], "cutoffs": s["cutoffs"], "config": cfg, "params": params, "at": at, "seed": seed}
        mean = lambda r, n: float(np.mean(r["at"][str(n)]["hits100"]))
        ref_n = R.PARAMS["n_estimators"]
        noise = list(rank_tune.map([job({}, [ref_n], seed) for seed in (0, 1, 2)]))
        ref = [mean(r, ref_n) for r in noise]
        grid = [({"num_leaves": lv, "learning_rate": lr, "n_estimators": max(at)}, at) for lv in s["tune"]["leaves"] for lr, at in s["tune"]["rates"]]
        a = list(rank_tune.map([job(p, at) for p, at in grid]))
        best_a, best_n = max(((r, int(n)) for r in a for n in r["at"]), key=lambda x: mean(x[0], x[1]))
        base = {**best_a["params"], "n_estimators": best_n}
        singles = [{**base, k: v} for k, vs in s["tune"]["singles"].items() for v in vs]
        b = list(rank_tune.map([job(p, [best_n]) for p in singles]))
        at_base = best_a["at"][str(best_n)]["hits100"]
        kept = {}
        for p, r in zip(singles, b):                          # a change is kept if it is ahead of the grid's best at every cutoff; of two values of one setting, the better
            k = next(k for k in s["tune"]["singles"] if p.get(k) != base.get(k))
            if R.better_everywhere(r["at"][str(best_n)]["hits100"], at_base) and (k not in kept or mean(r, best_n) > kept[k][1]):
                kept[k] = (p[k], mean(r, best_n))
        chosen = {**base, **{k: v for k, (v, _) in kept.items()}}
        both = rank_tune.remote(job(chosen, [best_n])) if kept else None
        if both is not None and mean(both, best_n) <= mean(best_a, best_n):
            chosen = base                                     # the kept changes together are no better than the grid's best alone
        jobs = [{"name": s["name"], "arm": "tuned", "release": s["release"], "cutoffs": s["cutoffs"], "seed": seed, "commit": rev, "config": {**cfg, "params": chosen}} for seed in s["seeds"]]
        fits = list(rank_fit.map(jobs))
        res = {"name": s["name"], "commit": rev, "noise": {"values": ref, "mean": float(np.mean(ref)), "sd": float(np.std(ref, ddof=1))},
               "grid": [{"params": r["params"], "hits100": {n: float(np.mean(v["hits100"])) for n, v in r["at"].items()},
                         "niche100": {n: float(np.mean(v["niche100"])) for n, v in r["at"].items()}, "minutes": r["minutes"]} for r in a],
               "grid_best": {"params": base, "hits100": mean(best_a, best_n), "by_cutoff": at_base},
               "singles": [{"change": {k: p[k] for k in s["tune"]["singles"] if p.get(k) != base.get(k)}, "hits100": mean(r, best_n), "by_cutoff": r["at"][str(best_n)]["hits100"],
                            "niche100": float(np.mean(r["at"][str(best_n)]["niche100"])), "minutes": r["minutes"]} for p, r in zip(singles, b)],
               "kept": {k: v for k, (v, _) in kept.items()}, "together": None if both is None else mean(both, best_n), "chosen": chosen,
               "rows": [f["row"] for f in fits], "fit_minutes": [f["minutes"] for f in fits], "gain": fits[0]["gain"]}
        if s.get("reference"):
            res["versus"] = rank_versus.remote(s["release"], s["cutoffs"], s["name"], ["tuned"], s["reference"])
        with open(f"{out}/summary.json", "w") as f: json.dump(res, f)
        R.ended(out); vol.commit()
        return res
    except Exception:
        with open(f"{out}/failed.txt", "w") as f: f.write(traceback.format_exc())
        R.ended(out); vol.commit()
        raise


# The settings a search may move, and where (R5b). Trees are not searched: a trial is fitted to a cap that follows its
# rate and read at four tree counts.
BO_SPACE = {"num_leaves": ("int", 15, 255), "learning_rate": ("float", 0.01, 0.1), "min_child_samples": ("int", 10, 500), "colsample_bytree": ("lin", 0.4, 1.0),
            "subsample": ("lin", 0.5, 1.0), "reg_lambda": ("float", 0.01, 100.0), "lambdarank_truncation_level": ("int", 30, 400)}


@app.function(image=rank_image, volumes={VOL: vol}, timeout=12 * 3600, nonpreemptible=True)
def rank_bo(s: dict, rev: str) -> dict:
    """The settings pass as a Bayesian search (R5b), left running: Optuna's TPE in parallel batches over BO_SPACE, each
    trial scored as rank_tune scores (training-side fans a month on, never the benchmark's) at the spec's `gate`; the
    best few tried again at the other cutoffs, the one best over all three chosen; then the chosen settings and the
    night's, both fitted as the night fits at the spec's seeds and scored on the benchmark. Every trial is in the
    summary. runs/<name>/summary.json when whole, failed.txt with the reason when not."""
    paths()
    import traceback
    import numpy as np, optuna
    import rank as R
    out = f"{VOL}/runs/{s['name']}"; os.makedirs(out, exist_ok=True)
    for f in ("failed.txt", "summary.json"):
        if os.path.exists(f"{out}/{f}"): os.remove(f"{out}/{f}")
    if pass_stopped(out): return {"name": s["name"], "stopped": True}
    try:
        cfg, bo = s["base"], s["bo"]
        listed, tables = rank_prepare(s, [cfg])
        cap = lambda lr: int(min(bo["max_trees"], max(200, round(bo["trees_x_rate"] / lr / 40) * 40)))
        at = lambda lr: [cap(lr) // 4, cap(lr) // 2, 3 * cap(lr) // 4, cap(lr)]
        def job(params, gates, seed=0):
            p = {**params, "n_estimators": cap(params.get("learning_rate", R.PARAMS["learning_rate"]))}
            return {"name": s["name"], "release": s["release"], "cutoffs": s["cutoffs"], "config": cfg, "params": p, "at": at(p.get("learning_rate", R.PARAMS["learning_rate"])), "seed": seed, "gates": gates}
        value = lambda r: max((float(np.mean(v["hits100"])), int(n)) for n, v in r["at"].items())   # the best tree count read, and which
        study = optuna.create_study(direction="maximize", sampler=optuna.samplers.TPESampler(seed=0, multivariate=True, constant_liar=True))
        for known in bo.get("start", []):                     # the night's settings and the earlier pass's best, tried first
            study.enqueue_trial(known)
        trials = []
        for rnd in range(bo["rounds"]):
            asked = [study.ask() for _ in range(bo["batch"])]
            params = []
            for t in asked:
                p = {}
                for k, (kind, lo, hi) in BO_SPACE.items():
                    p[k] = t.suggest_int(k, lo, hi, log=True) if kind == "int" else t.suggest_float(k, lo, hi, log=kind == "float")
                params.append(p)
            got = list(rank_tune.map([job(p, [bo["gate"]]) for p in params]))
            for t, p, r in zip(asked, params, got):
                v, n = value(r)
                study.tell(t, v)
                trials.append({"round": rnd, "params": p, "trees": n, "hits100": v, "by_trees": {k: float(np.mean(x["hits100"])) for k, x in r["at"].items()},
                               "niche100": float(np.mean(r["at"][str(n)]["niche100"])), "minutes": r["minutes"]})
            with open(f"{out}/trials.json", "w") as f: json.dump(trials, f)
            vol.commit()
        top = sorted(trials, key=lambda t: -t["hits100"])[:bo["recheck"]]
        others = [d for d in s["cutoffs"] if d != bo["gate"]]
        again = list(rank_tune.map([job(t["params"], others) for t in top]))
        for t, r in zip(top, again):                          # the same tree count, at the other cutoffs: one cutoff's best can be its luck
            rest = r["at"].get(str(t["trees"])) or r["at"][max(r["at"], key=int)]
            t["others"] = [float(x) for x in rest["hits100"]]
            t["all_gates"] = float(np.mean([t["hits100"], *t["others"]]))
        night = [x for x in trials if x["round"] == 0 and x["params"] == bo["start"][0]] if bo.get("start") else []
        best = max(top, key=lambda t: t["all_gates"])
        chosen = {**best["params"], "n_estimators": best["trees"]}
        arms = {"night": {}, "tuned": {"params": chosen}}
        jobs = [{"name": s["name"], "arm": arm, "release": s["release"], "cutoffs": s["cutoffs"], "seed": seed, "commit": rev, "config": {**cfg, **over}}
                for arm, over in arms.items() for seed in s["seeds"]]
        fits = list(rank_fit.map(jobs))
        res = {"name": s["name"], "commit": rev, "trials": trials, "rechecked": top, "night_trial": night[:1], "chosen": chosen,
               "rows": [f["row"] for f in fits], "fit_minutes": [f["minutes"] for f in fits], "gain": fits[-1]["gain"], "train_rows": fits[0]["train_rows"],
               "candidates": fits[0]["candidates"], "tables": tables, "lists": listed,
               "versus": {"tuned over night": rank_versus.remote(s["release"], s["cutoffs"], s["name"], ["tuned"], f"{s['name']}/night")["tuned"]}}
        for ref in s.get("references", []):                   # the two arms against earlier rankers, for the level
            res["versus"][f"over {ref}"] = rank_versus.remote(s["release"], s["cutoffs"], s["name"], ["night", "tuned"], ref)
        with open(f"{out}/summary.json", "w") as f: json.dump(res, f)
        R.ended(out); vol.commit()
        return res
    except Exception:
        with open(f"{out}/failed.txt", "w") as f: f.write(traceback.format_exc())
        R.ended(out); vol.commit()
        raise


@app.function(image=rank_image, volumes={VOL: vol}, cpu=4, memory=(16_384, 65_536), timeout=3600)
def rank_versus(rel: str, cutoffs: list, name: str, arms: list, reference: str, val_kind: str = "val") -> dict:
    """Each arm's kept lists minus the reference's ("experiment/arm"): seeds averaged, fans paired, at 100 and at 300, by stratum."""
    paths()
    import glob, pickle
    import bench as B, rank as R
    vol.reload()
    C, person, first, seen = release(rel)
    cs = {d: B.cases(C, R.day_ms(d), B.pick(C, R.day_ms(d), seen, RANK_FANS, person=person, which=HALF[val_kind]), first) for d in cutoffs}
    def seeds(exp, arm):
        return [[(cs[d], r[d]) for d in cutoffs] for r in (pickle.load(open(f, "rb")) for f in sorted(glob.glob(f"{VOL}/runs/{exp}/{arm}-s*.pkl")))]
    ref = seeds(*reference.split("/"))
    assert ref, f"no kept lists for {reference}"
    out = {}
    for arm in arms:
        mine = seeds(name, arm)
        out[arm] = {"reference": reference, "seeds": [len(mine), len(ref)],
                    **{f"recall@{k}": {st: B.versus(mine, ref, k=k, stratum=st) for st in ("all", "new_band", "own_band", "buyers_1_4", "buyers_5_49", "buyers_50+", "single")} for k in (100, 200, 300)}}   # 200: what the night serves
    return out


@app.function(image=rank_image, volumes={VOL: vol}, timeout=3 * 3600, nonpreemptible=True)
def versus_kept(rel: str, cutoffs: list, name: str, pairs: list, out: str) -> dict:
    """Stage B: kept lists paired after the fact, [[arms], reference] a pair, into runs/<name>/<out>.json. Each pair is
    kept as it ends (a restart does only the missing ones); minutes a pair."""
    path = f"{VOL}/runs/{name}/{out}.json"
    vol.reload()
    res = json.load(open(path)) if os.path.exists(path) else {}
    for arms, ref in pairs:
        key = f"{','.join(arms)} over {ref}"
        if key not in res:
            res[key] = rank_versus.remote(rel, cutoffs, name, arms, ref)
            with open(path, "w") as f: json.dump(res, f)
            vol.commit()
    return res


@app.function(image=rank_image, volumes={VOL: vol}, timeout=4 * 3600, nonpreemptible=True)
def bag_finish(job: dict, missing: list, refs: list) -> dict:
    """Stage B's bag5 when its pass stopped: the seeds of the `missing` cutoffs fitted in parallel (each keeps its scores where
    rank_fit's bag reads them), then the bag whole (every seed's scores read back), then it paired with `refs`."""
    seeds = job["config"]["bag"]
    list(rank_fit.map([{**job, "cutoffs": [d], "config": {**job["config"], "bag": [s]}} for d in missing for s in seeds]))
    fit = rank_fit.remote(job)                                # overwrites the one-seed jobs' lists with the bag's own
    res = {"fit": fit, "versus": {r: rank_versus.remote(job["release"], job["cutoffs"], job["name"], [job["arm"]], r) for r in refs}}
    with open(f"{VOL}/runs/{job['name']}/{job['arm']}-finish.json", "w") as f: json.dump(res, f)
    vol.commit()
    return res


def rank_prepare(s: dict, cfgs: list) -> tuple:
    """The tables a ranker spec's configurations read, built where missing: the night's own, a candidate model's lists
    for them, the rebuilt ones in two calls with a scoring of their rows between. Called inside a Modal function."""
    import rank as R
    src = s.get("lists", "")
    lk = lambda kind, n: kind if n == RANK_FANS else f"{kind}-n{n}"     # a table of another size has lists of its own
    days = lambda c: {d for ds in R.grid(s["cutoffs"], c.get("n_cutoffs", R.N_CUTOFFS), lag_of(c)).values() for d in ds}
    vk = s.get("val_kind", "val")                             # "confirm": the held-back half, read once at a ship gate
    base = sorted({(s["release"], d, vk, RANK_FANS) for d in s["cutoffs"]} | {(s["release"], d, "train", c.get("table_fans", RANK_FANS)) for c in cfgs if c.get("table") for d in days(c)})
    want = sorted({(s["release"], d, vk, RANK_FANS, c.get("table", ""), src) for c in cfgs for d in s["cutoffs"]}
                  | {(s["release"], d, "train", c.get("table_fans", RANK_FANS), c.get("table", ""), src) for c in cfgs for d in days(c)})
    listed = []
    ar = s.get("ar")                                          # {"variant", "lists", "table", "n"}: round 3's a-rank tables (ar_table) built first, from kept tables
    if ar:
        listed += list(ar_table.starmap([(s["release"], d, "train", ar["variant"], ar["lists"], ar["table"], ar["n"]) for d in sorted({d for c in cfgs for d in days(c)})]
                                        + [(s["release"], d, vk, ar["variant"], ar["lists"], ar["table"], ar["n"]) for d in s["cutoffs"]]))
    if src:                                                   # a candidate model's lists rest on the night's own tables, so those first
        list(rank_table.starmap(base))
        listed = list(cg_lists.starmap([(rel, d, lk(kind, n), src) for rel, d, kind, n in base]))
        what = lambda c: c.get("table", "").partition("@")[0]
        for tv in sorted({"cgthin" + c["table"][len(what(c)):] for c in cfgs if what(c) in ("cgthin", "cgonly")} | {c["table"] for c in cfgs if what(c) in ("wide", "pick")}):
            thin = [(rel, d, kind, n, tv, src) for rel, d, kind, n in base]
            list(rank_table.starmap(thin))                    # the rebuilt tables, raw; then the model's score for their own rows; then joined
            listed += list(cg_lists.starmap([(rel, d, lk(kind, n), src, 0, tv) for rel, d, kind, n in base]))
            list(rank_table.starmap(thin))
    tables = list(rank_table.starmap(want))
    st = s.get("stale")                                       # {"lists", "model_day", "table"}: the validation tables again, from an older model's lists (S3)
    for d in s["cutoffs"] if st else []:
        a = (s["release"], d, vk, RANK_FANS, st["table"], st["lists"])
        listed.append(cg_lists.remote(s["release"], d, vk, st["lists"], 0, "", st["model_day"]))
        rank_table.remote(*a)                                 # raw; then the older model's score for its rows; then joined
        listed.append(cg_lists.remote(s["release"], d, vk, st["lists"], 0, st["table"], st["model_day"]))
        tables.append(rank_table.remote(*a))
    return listed, tables


@app.function(image=rank_image, volumes={VOL: vol}, timeout=6 * 3600, nonpreemptible=True)
def rank_experiment(s: dict, rev: str) -> dict:
    """A ranker spec end to end, left running: the tables it lacks (in parallel), every arm and seed, the spread over
    seeds; runs/<name>/summary.json when it is whole, runs/<name>/failed.txt with the reason when it is not."""
    paths()
    import traceback
    import numpy as np
    import rank as R
    out = f"{VOL}/runs/{s['name']}"; os.makedirs(out, exist_ok=True)
    for f in ("failed.txt", "summary.json"):                  # an earlier attempt's end is not this one's
        if os.path.exists(f"{out}/{f}"): os.remove(f"{out}/{f}")
    if pass_stopped(out): return {"name": s["name"], "stopped": True}
    try:
        g = R.grid(s["cutoffs"])
        cfgs = [{**s.get("base", {}), **over} for over in s["arms"].values()]
        src = s.get("lists", "")
        listed, tables = rank_prepare(s, cfgs)
        if s.get("prepare_only"):                             # the tables alone, ahead of a run that will be read once
            res = {"name": s["name"], "commit": rev, "prepared": True, "tables": tables, "lists": listed}
            with open(f"{out}/summary.json", "w") as f: json.dump(res, f)
            R.ended(out); vol.commit()
            return res
        jobs = [{"name": s["name"], "arm": arm, "release": s["release"], "cutoffs": s["cutoffs"], "seed": seed, "commit": rev, "config": {**s.get("base", {}), **over},
                 "val_kind": s.get("val_kind", "val")} for arm, over in s["arms"].items() for seed in s["seeds"]]
        fits = list(rank_fit.map(jobs))
        arms = dict(s["arms"])
        if s.get("bag"):                                      # {"name", "seeds"}: the best arm by recall@100 fitted at these seeds, scores averaged a row (stage B's bag5)
            best = max(zip(fits, jobs), key=lambda fj: fj[0]["row"]["metrics"]["all"]["recall@100"][0])[1]
            bj = {**best, "arm": s["bag"]["name"], "seed": 0, "config": {**best["config"], "bag": s["bag"]["seeds"]}}
            jobs.append(bj); fits.append(rank_fit.remote(bj))
            arms[bj["arm"]] = {**s["arms"][best["arm"]], "bag": s["bag"]["seeds"], "bagged": best["arm"]}
        spread = {}
        for arm in arms:
            mine = [f["row"] for f, j in zip(fits, jobs) if j["arm"] == arm]
            for stratum, k in (("all", "recall@100"), ("all", "recall@300"), ("buyers_5_49", "recall@300"), ("buyers_50+", "recall@300"), ("new_band", "recall@300"), ("own_band", "recall@300")):
                v = np.array([r["metrics"][stratum][k][0] for r in mine], float)
                spread.setdefault(arm, {})[f"{stratum} {k}"] = {"mean": round(float(v.mean()), 3), "sd": round(float(v.std(ddof=1)), 3) if len(v) > 1 else None, "seeds": len(v)}
        res = {"name": s["name"], "commit": rev, "grid": g, "tables": tables, "rows": [f["row"] for f in fits], "spread": spread,
               "checks": {"candidates recall@any": fits[0]["candidates"], "blend": fits[0]["blend"]}, "lists": listed,
               "candidates": {j["arm"]: f["candidates"] for f, j in zip(fits, jobs)}, "gains": {j["arm"]: f["gain"] for f, j in zip(fits, jobs)},
               "gain": fits[0]["gain"], "train_rows": {j["arm"]: f["train_rows"] for f, j in zip(fits, jobs)}, "fit_minutes": [f["minutes"] for f in fits]}
        if s.get("reference"):
            res["versus"] = rank_versus.remote(s["release"], s["cutoffs"], s["name"], list(arms), s["reference"], s.get("val_kind", "val"))
        for ref in s.get("references", []):                   # other references, "experiment/arm", each its own pairing
            res[f"versus {ref}"] = rank_versus.remote(s["release"], s["cutoffs"], s["name"], list(arms), ref, s.get("val_kind", "val"))
        if s.get("bag"):
            res["bagged"] = best["arm"]
            res["versus bag"] = rank_versus.remote(s["release"], s["cutoffs"], s["name"], [s["bag"]["name"]], f"{s['name']}/{best['arm']}", s.get("val_kind", "val"))
        if src:
            res["cg_check"] = rank_cg_check.remote(s["release"], sorted({d for days in g.values() for d in days}), src)
        with open(f"{out}/summary.json", "w") as f: json.dump(res, f)
        R.ended(out); vol.commit()
        return res
    except Exception:
        with open(f"{out}/failed.txt", "w") as f: f.write(traceback.format_exc())
        R.ended(out); vol.commit()
        raise


def commit() -> str:
    rev = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True, cwd=HERE).stdout.strip()
    dirty = subprocess.run(["git", "status", "--porcelain", "--", str(ROUND)], capture_output=True, text=True, cwd=HERE).stdout.strip()
    return rev + ("+dirty" if dirty else "")


def board(rows: list):
    """Appends rows to leaderboard.jsonl and draws LEADERBOARD.md from the whole file (newest row of a name and seed wins)."""
    import datetime
    path = ROUND / "leaderboard.jsonl"
    when = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M")
    with open(path, "a") as f:
        for r in rows:
            f.write(json.dumps({"when": when, **r}) + "\n")
    last = {}
    for line in open(path):
        r = json.loads(line); last[(r["name"], r.get("seed"))] = r
    ci = lambda v: "" if v is None or v[0] != v[0] else f"{v[0]:.2f} [{v[1]:.2f}, {v[2]:.2f}]"
    cell = lambda r, s, k: ci(r["metrics"].get(s, {}).get(k))
    out = ["# Leaderboard (round 2)", "",
           "Forward in time, validation fans (the select half; the rows named r7/ are the held-back half, read once on 2026-12-03), recall in points with 95% fan-bootstrap intervals. Drawn by",
           "`train/app.py` from `leaderboard.jsonl`; do not edit by hand. `any`: a set scored by membership, not a ranked list.", "",
           "| Model | Seed | Release | Cutoffs | Fans | R@100 | R@300 | R@300 new band | R@300 old, new band | R@300 singles | Adds @300 (against) | When |",
           "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"]
    for (name, seed), r in last.items():
        k = "recall@300" if "recall@300" in r["metrics"]["all"] else "recall@any"
        adds = f"{ci(r['adds']['all']['adds'])} ({r['adds']['all']['against']})" if r.get("adds") else ""
        out.append(f"| {name} | {'' if seed is None else seed} | {r.get('release', '')} | {len(r['cutoffs'])} | {r['fans']} | {cell(r, 'all', 'recall@100')} | "
                   f"{cell(r, 'all', k)}{' (any)' if k.endswith('any') else ''} | {cell(r, 'new_band', k)} | {cell(r, 'old_new_band', k)} | {cell(r, 'single', k)} | {adds} | {r['when']} |")
    (ROUND / "LEADERBOARD.md").write_text("\n".join(out) + "\n")
    print("\n".join(out[5:]))


@app.local_entrypoint()
def pin(version: str = ""):
    print(json.dumps(pin_release.remote(version), indent=1))


@app.local_entrypoint()
def bench(release: str = "", cutoffs: str = CUTOFFS, n: int = 3000, write: bool = True):
    """`--no-write`: a smoke run, printed and not put on the leaderboard."""
    rel = release or pinned()
    rows = baselines.remote(rel, cutoffs.split(","), n)
    if write: board(rows)
    else:
        for r in rows: print(r["name"], r["fans"], "fans", r["targets"], "targets", {s: v for s, v in r["metrics"].items() if s in ("all", "new_band", "single", "on_album")})


@app.local_entrypoint()
def bench_start(release: str = "", cutoffs: str = CUTOFFS, n: int = 3000):
    """The full benchmark, left running (`modal run --detach`): half an hour and more, longer than a client should wait."""
    rel = release or pinned()
    call = baselines_kept.spawn(rel, cutoffs.split(","), n)
    print("started", rel, cutoffs, n, call.object_id)


@app.local_entrypoint()
def prep(cutoffs: str, release: str = "", n: int = 3000):
    """`modal run --detach`: the benchmark's file (cases, today's sources, the catalogue, the training fans) for cutoffs
    that have none, one container each: the ranker's training cutoffs, where a candidate model is trained too (R1).
    Nothing goes on the leaderboard and rows.json is left alone."""
    rel = release or pinned()
    for day in cutoffs.split(","): baselines.spawn(rel, [day], n)
    print("started", rel, cutoffs)


@app.local_entrypoint()
def bench_board(release: str = ""):
    """The rows a finished `bench_start` left on the Volume, onto the leaderboard."""
    board(bench_rows.remote(release or pinned()))


def pinned() -> str:
    """The newest release on the Volume."""
    names = [e.path.rstrip("/").split("/")[-1] for e in vol.listdir("/dataset")]
    vs = sorted((v for v in names if v[1:].isdigit()), key=lambda v: int(v[1:]))
    assert vs, "nothing is pinned: run pin first"
    return vs[-1]


@app.local_entrypoint()
def overfit(release: str = "", cutoff: str = "2026-09-15", fans: int = 10, epochs: int = 300):
    """Ten fans learned by heart: the whole path on a GPU, and every recorded signal read back from the Volume."""
    rel = release or pinned()
    job = {"name": "overfit", "arm": f"fans{fans}", "release": rel, "cutoff": cutoff, "seed": 0, "commit": commit(), "overfit": fans,
           "config": {"epochs": epochs, "batch": 64, "uniform": 4096, "lr": 0.01, "warmup": 10, "log_every": 5, "hist_every": 50, "workers": 0}}
    card = train.remote(job)
    print(json.dumps({k: card[k] for k in ("device", "minutes", "steps", "parameters", "sizes", "best", "last")}, indent=1))
    back = read_run.remote(f"{VOL}/runs/overfit/fans{fans}-T{cutoff}-s0", tail=3)
    print("files:", back["files"]); print(back["metrics_csv"][:3000])


def jobs_of(spec: str) -> tuple:
    s = json.load(open(spec)); rev = commit()
    return s, [{"name": s["name"], "arm": arm, "release": s["release"], "cutoff": day, "seed": seed, "commit": rev, "config": {**s.get("base", {}), **over}}
               for arm, over in s["arms"].items() for day in s["cutoffs"] for seed in s["seeds"]]


@app.local_entrypoint()
def experiment(spec: str):
    """`modal run --detach`: a spec's arms x cutoffs x seeds, started and left running, four at a time. Each run leaves
    a card under runs/<name>/_done or a reason under _failed; `experiment_board` reads them when they are all there."""
    s, jobs = jobs_of(spec)
    for j in jobs: train.spawn(j)
    print(f"started {len(jobs)} runs of {s['name']}: {len(s['arms'])} arms x {len(s['cutoffs'])} cutoffs x {len(s['seeds'])} seeds, at {jobs[0]['commit']}")


@app.local_entrypoint()
def experiment_board(spec: str):
    """A finished experiment's rows onto the leaderboard, and <spec folder>/summary-<name>.json."""
    s, _ = jobs_of(spec)
    out = summarize.remote(s["name"], s.get("reference", ""))
    (Path(spec).resolve().parent / f"summary-{s['name']}.json").write_text(json.dumps(out, indent=1))
    board(out["rows"]); print(json.dumps({"spread": out["spread"], "versus": out["versus"]}, indent=1))


@app.function(image=image, volumes={VOL: vol}, cpu=4, memory=(8_192, 32_768), timeout=3600)
def summarize_kept(name: str, reference: str = ""):
    """`summarize` with no client waiting: the result is left at runs/<name>/summary.json (a loaded Mac drops a long remote call)."""
    out = summarize.local(name, reference)
    with open(f"{VOL}/runs/{name}/summary.json", "w") as f: json.dump(out, f, indent=1)
    vol.commit()


@app.local_entrypoint()
def experiment_summary(spec: str):
    """`modal run --detach`: `summarize_kept` started and left running; fetch runs/<name>/summary.json with `modal volume get` when the app has stopped."""
    s, _ = jobs_of(spec)
    summarize_kept.spawn(s["name"], s.get("reference", ""))


@app.local_entrypoint()
def read(run: str, tail: int = 40, columns: str = ""):
    """`--columns a,b` keeps those columns of the table (and step); empty rows are dropped."""
    import csv, io
    back = read_run.remote(f"{VOL}/runs/{run}")
    print(json.dumps({k: back["card"].get(k) for k in ("arm", "cutoff", "device", "minutes", "steps", "epochs_run", "stopped_early", "best", "row")}, indent=1))
    rows = list(csv.DictReader(io.StringIO(back["metrics_csv"])))
    keep = [c for c in columns.split(",") if c] or [c for c in rows[0] if c not in ("epoch", "step")]
    lines = [{c: r[c] for c in keep if r.get(c)} | {"step": r["step"]} for r in rows]
    for r in [l for l in lines if len(l) > 1][-tail:]:
        print(r["step"], {k: round(float(v), 4) for k, v in r.items() if k != "step"})


@app.local_entrypoint()
def points(release: str = "", cutoffs: str = CUTOFFS):
    """The baselines as (adds@300, recall@300) points -> baseline-points.json beside the leaderboard."""
    out = baseline_points.remote(release or pinned(), cutoffs.split(","))
    (ROUND / "baseline-points.json").write_text(json.dumps(out, indent=1)); print(json.dumps(out))


@app.local_entrypoint()
def ceiling_board(release: str = "", cutoffs: str = CUTOFFS, model: str = "e6/attn"):
    """Recall by kind of target -> ceiling/summary-ceiling.json, and the table."""
    out = ceiling.remote(release or pinned(), cutoffs.split(","), model)
    (ROUND / "ceiling").mkdir(exist_ok=True); (ROUND / "ceiling" / "summary-ceiling.json").write_text(json.dumps(out, indent=1))
    lists = ("today", "walk", "model", "today+model")
    print(f"{out['fans']} cases, {out['targets']} targets, {out['model']}. Share of recall's weight; then each list's points of recall (its recall inside the kind).")
    for k, v in sorted(out["kinds"].items(), key=lambda kv: -kv[1]["share"]):
        print(f"{k:44s} {v['share']:6.2f}  " + "  ".join(f"{l} {v[l]['points']:.2f} ({v[l]['within']:.1f})" for l in lists)
              + f"  dated {v['dated']['within']:.1f}%, of them new {100 * v['new']['points'] / max(v['dated']['points'], 1e-9):.0f}%, after the cutoff {100 * v['after']['points'] / max(v['dated']['points'], 1e-9):.0f}%")
    print(f"{'all':44s} {sum(v['share'] for v in out['kinds'].values()):6.2f}  " + "  ".join(f"{l} {sum(v[l]['points'] for v in out['kinds'].values()):.2f}" for l in lists))


@app.local_entrypoint()
def runs(name: str = ""):
    for c in cards.remote(name):
        print(c["dir"], c["device"], f"{c['minutes']} min", c["steps"], "steps", c["best"], "early stop" if c["stopped_early"] else "")



@app.local_entrypoint()
def rank_check():
    print(rank_tests.remote())


@app.local_entrypoint()
def rank_one(day: str, kind: str = "train", release: str = ""):
    """One table, built and kept: the first proof before a whole spec is started."""
    print(json.dumps(rank_table.remote(release or pinned(), day, kind)))


@app.local_entrypoint()
def ar_build(days: str, release: str = "", variant: str = "ar3", lists: str = AR_LISTS, table: str = "pick@k600", n: int = AR_FANS):
    """`modal run --detach`: round 3's a-rank tables (ar_table), one a "<day>:<kind>" in `days`, spawned and left running."""
    rel = release or pinned()
    for x in days.split(","):
        d, k = x.split(":"); print("spawned", d, k, ar_table.spawn(rel, d, k, variant, lists, table, n).object_id)


@app.local_entrypoint()
def lists_one(day: str, kind: str, src: str, release: str = ""):
    """`modal run --detach`: one cutoff's lists from a candidate model (cg_lists), spawned and left running: the first proof before a whole prepare."""
    print("spawned", day, kind, src, cg_lists.spawn(release or pinned(), day, kind, src).object_id)


@app.local_entrypoint()
def ar_peek(day: str, kind: str = "val", release: str = ""):
    """An a-rank table's checks, as ar_table wrote them."""
    print(b"".join(vol.read_file(f"bench/{release or pinned()}/rank/{day}-{kind}-ar3.json")).decode())


@app.local_entrypoint()
def ranker(spec: str):
    """`modal run --detach`: a ranker spec, started and left running; `ranker_board` reads it when runs/<name>/summary.json is there."""
    s = json.load(open(spec))
    rank_experiment.spawn(s, commit())
    print(f"started {s['name']}: {len(s['arms'])} arms x {len(s['seeds'])} seeds at {len(s['cutoffs'])} cutoffs")


@app.local_entrypoint()
def finish(spec: str, what: str):
    """`modal run --detach`: a ranker spec's "finish" block after its pass stopped: `--what versus` (its pairs, versus_kept)
    or `--what bag` (its bag's missing cutoffs, bag_finish); each spawned and left running."""
    s = json.load(open(spec)); f = s["finish"]
    if what == "versus":
        print("spawned versus", versus_kept.spawn(s["release"], s["cutoffs"], s["name"], f["pairs"], "versus").object_id)
    else:
        b = f["bag"]
        job = {"name": s["name"], "arm": s["bag"]["name"], "release": s["release"], "cutoffs": s["cutoffs"], "seed": 0, "commit": commit(),
               "config": {**s.get("base", {}), **s["arms"][b["of"]], "bag": s["bag"]["seeds"]}, "val_kind": s.get("val_kind", "val")}
        print("spawned bag", bag_finish.spawn(job, b["missing"], b["refs"]).object_id)


@app.local_entrypoint()
def ranker_board(spec: str):
    """A finished ranker spec's rows onto the leaderboard, and <spec folder>/summary-<name>.json."""
    s = json.load(open(spec))
    out = json.loads(b"".join(vol.read_file(f"runs/{s['name']}/summary.json")))
    (Path(spec).resolve().parent / f"summary-{s['name']}.json").write_text(json.dumps(out, indent=1))
    board(out["rows"]); print(json.dumps({k: out.get(k) for k in ("spread", "versus", "cg_check", "candidates", "checks", "gain", "train_rows", "lists", "tables", "fit_minutes")}, indent=1))


@app.local_entrypoint()
def tune(spec: str):
    """`modal run --detach`: the settings pass of a spec with a "tune" block, left running; `tune_board` reads it."""
    s = json.load(open(spec))
    rank_tuning.spawn(s, commit())
    print(f"started {s['name']}: {len(s['tune']['leaves']) * len(s['tune']['rates'])} grid fits, {sum(len(v) for v in s['tune']['singles'].values())} single changes")


@app.local_entrypoint()
def tune_board(spec: str):
    """A finished settings pass: <spec folder>/summary-<name>.json, the chosen settings' rows onto the leaderboard."""
    s = json.load(open(spec))
    out = json.loads(b"".join(vol.read_file(f"runs/{s['name']}/summary.json")))
    (Path(spec).resolve().parent / f"summary-{s['name']}.json").write_text(json.dumps(out, indent=1))
    board(out["rows"]); print(json.dumps({k: out.get(k) for k in ("noise", "grid_best", "kept", "together", "rechecked", "chosen", "versus", "fit_minutes")}, indent=1))


@app.local_entrypoint()
def bo(spec: str):
    """`modal run --detach`: the settings pass as a Bayesian search (a spec with a "bo" block), left running; `tune_board` reads it."""
    s = json.load(open(spec))
    rank_bo.spawn(s, commit())
    print(f"started {s['name']}: {s['bo']['rounds']} rounds of {s['bo']['batch']} trials at {s['bo']['gate']}")


@app.local_entrypoint()
def surface(kind: str, name: str, day: str = "2026-09-15", src: str = "r1cg/final", release: str = "", which: str = "val", ruler: str = "r1", cases: int = 800):
    """`modal run --detach`: an offline check of the candidate model on another surface ("like" or "taste"), left running;
    its summary is runs/<name>/summary.json on the Volume. Round 3's a-like: kind "like2" keeps one set of cases under
    runs/<name>-<which>-<ruler>/ (--which val|train, --ruler r1|r2, --day its cutoff); kind "like2-fit" fits the learned
    model and writes runs/<name>/summary.json (--cases 0: no learning)."""
    if kind == "like2":
        call = like2_cases.spawn(f"{name}-{which}-{ruler}", release or pinned(), day, src, ruler, which, cases)
        print("started", kind, f"{name}-{which}-{ruler}", day, src, call.object_id); return
    if kind == "like2-fit-b":                             # --name is the validation prefix (a-like2); the fitting sets are a-like's
        call = like2_fit_b.spawn("a-like", name, f"{name}-b")
        print("started", kind, name, call.object_id); return
    if kind == "like2-fit":
        call = like2_fit.spawn(name, cases != 0)
        print("started", kind, name, call.object_id); return
    rev = commit()
    call = surface_check.spawn(kind, name, release or pinned(), day, src, rev)
    print("started", kind, name, day, src, "at", rev, call.object_id)
