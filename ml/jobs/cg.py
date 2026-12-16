"""The candidate model in the jobs (spec 025): the weekly training and the night's vectors.

    python ml/jobs/cg.py weekly                      prep, train, check, put: the week's model (Modal: ml/jobs/app.py `cg`, on a GPU)
    python ml/jobs/cg.py vectors --fans 5,900        the night's last step: a vector for every album and listed fan (nightly-server.sh)

The model, its training and its lists are ml/cg's, the code the research measured (ml/research/v2-models). Nothing carried
between runs is code: weights are safetensors, the catalogue and the fans are arrays, each named with its size and checksum.
"""
from __future__ import annotations
import hashlib, json, os, re, shutil, sqlite3, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "cg"), os.path.join(HERE, "..", "local")]

COLUMNS = ["fan_id", "item_type", "item_id", "album", "band_id", "label_id", "genre_id", "purchased", "is_person"]
# The round's final (ml/research/v2-models/04-candidate-model.md; the card of r1cg/final): two layers over a fan's newest 256
# purchases, 16,384 uniform negatives a step, the popularity correction at a quarter, 40 epochs, its last step kept.
FINAL = dict(dim=64, depth=2, heads=4, k=1, parts=("id", "band", "label", "genre"), temperature=0.07, pool="id", max_len=256,
             batch=1024, uniform=16384, correction=0.25, lr=0.01, warmup=300, epochs=40, clip=1.0,
             album_age=True, album_vel="grid", vel_cell_days=7)                 # research 3, b-all: the album's age and week of sales (a-cg `agevel-grid7`)
KEPT = ("weights.safetensors", "catalog.npz", "health.json")       # what a week's model is, in the bucket (with near.bin, when it is fit to serve); fans.npz is the training step's alone
RANK_BAND, OVERLAP_FLOOR, ENFORCED = 0.2, 0.3, False                 # the check's bands: estimates until four weeks' own numbers set them (spec 025 AC-4), and then enforced


def sha(path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while b := f.read(1 << 20): h.update(b)
    return h.hexdigest()


def read(release: str):
    import pandas as pd
    import data as D
    return D.purchases(pd.read_parquet(os.path.join(release, "tables", "collection.parquet"), columns=COLUMNS))


DAY = 86_400_000


def day_ms(day: str) -> int:
    import calendar
    return calendar.timegm(time.strptime(day, "%Y-%m-%d")) * 1000


def day_of(T: int) -> str:
    return time.strftime("%Y-%m-%d", time.gmtime(T / 1000))


def newest(keep: str) -> str | None:
    kept = os.path.join(keep, "dataset")
    whole = [int(m[1]) for m in (re.match(r"^v(\d+)$", n) for n in (os.listdir(kept) if os.path.isdir(kept) else [])) if m and os.path.exists(os.path.join(kept, m[0], "manifest.json"))]
    return f"v{max(whole)}" if whole else None


def dates(keep: str) -> dict:
    """The days the ranker's weekly training will ask a candidate model for (spec 025 AC-10 to AC-12), on its calendar: the gate
    (the newest Sunday whose 30 days enough validation fans were read past) and five cutoffs four weeks apart, the newest
    seven weeks before it. `needed`: the two a week adds, the gate's and the newest cutoff's."""
    import recs
    v = newest(keep); recs.DATA = keep
    C = read(os.path.join(keep, "dataset", v)); person = int(C.fan_id[C.is_person].iloc[0]) if C.is_person.any() else 0
    gate, _ = recs.pick_gate(C, recs.last_read(v), person, weekly=True)
    anchors = recs.train_cutoffs(gate, step=28, gap=49)
    return {"release": v, "gate": day_of(gate), "anchors": [day_of(a) for a in anchors], "needed": [day_of(gate), day_of(anchors[-1])]}


TIMED = ("album_age", "album_vel", "vel_cell_days")                   # the album's age and week of sales on the scored side (round 3, a-cg)


def timed(cfg: dict) -> bool:
    return bool(cfg.get("album_age") or cfg.get("album_vel"))


def times(cat, C, cfg: dict):
    """`cat` with each album's first sale and its sales, from C's purchases before cat.T (data.album_times), when the model reads
    them. A catalogue served later (data.stale) has the serving day as its T: the age and the week of sales are that day's."""
    import data as D
    if timed(cfg): cat.first, cat.sales = D.album_times(C, cat)
    return cat


def config(folder: str, cfg: dict | None = None) -> dict:
    """The config the model in `folder` was trained with, which its weights carry (run.fit). A file from before they did says
    none: it was trained as `cfg` or FINAL without the album's time, which no model of that age had."""
    import run as R
    from safetensors import safe_open
    with safe_open(os.path.join(folder, "weights.safetensors"), "pt") as f: said = (f.metadata() or {}).get("config")
    return {**R.DEFAULTS, **(json.loads(said) if said else {k: v for k, v in (cfg or FINAL).items() if k not in TIMED})}


def kind(folder: str) -> str:
    """What the model's lists and scores are to the ranker: "plain", or its album time's keys. A ranker is fit on tables of one
    kind, its gate model's, and the night feeds it only a model of that kind (recs2.one_kind, same_kind; ml/jobs/train.py)."""
    c = config(folder)
    return ",".join(f"{k}={c[k]}" for k in TIMED) if timed(c) else "plain"


# Research 3, b-all `cg2+src5` (ml/research/v3-2x/LOG.md): the week's tables and ranker carry five more candidate sources and
# their columns (recs2.more). The one switch: it decides what the Sunday training makes; the night follows the ranker it has.
SRC5 = True


def ranker_kind(model_kind: str) -> str:
    """A table's and a ranker's kind: its model's (`kind`), and "+src5" when the training makes them with the five sources."""
    return model_kind + ("+src5" if SRC5 else "")


def prep(release: str, out: str, T: int | None = None, cfg: dict | None = None) -> dict:
    """The catalogue as of the release's last purchase (or as of T, for a model of an earlier day), and the fans the round trains
    on (its training bucket: the validation and locked fans stay unseen by every model, so a gate or a later test on them
    means what it did in the research). Nothing dated T or later is read: the catalogue and the fans both cut there.
    A model with the album's time (`cfg`, FINAL when not given) also keeps each album's first sale and sales (times.npz)."""
    import numpy as np
    import data as D
    from recs import bucket
    C = read(release); T = T or int(C.t.max()) + 1
    cat = D.Catalog(C, T)
    ids = np.sort(C.fan_id.unique()); fans = D.Fans(C, cat, fans=ids[[bucket(int(f)) == "train" for f in ids]])
    os.makedirs(out, exist_ok=True); cat.save(os.path.join(out, "catalog.npz")); fans.save(os.path.join(out, "fans.npz"))
    if timed(cfg or FINAL):
        times(cat, C, cfg or FINAL)
        with open(os.path.join(out, "times.npz.part"), "wb") as f: np.savez(f, first=cat.first, sales=cat.sales)
        os.replace(os.path.join(out, "times.npz.part"), os.path.join(out, "times.npz"))
    return {"T": T, "albums": len(cat.albums), "with_id": cat.sizes["id"], "fans": len(fans), "purchases": int(len(C))}


MAX_STARTS = 6       # of one run's training: Modal starts a function again when it takes its container back, with no limit of its own


def train(out: str, cfg: dict | None = None, accelerator: str = "auto", kept=None) -> dict:
    """`kept`: called after each checkpoint the training keeps (ml/cg/run.py: every four epochs), so one whose container is
    taken back goes on from the last of them instead of from its first step."""
    import numpy as np
    import data as D, run as R
    cat = D.Catalog.load(os.path.join(out, "catalog.npz"))
    if timed(cfg or FINAL):
        with np.load(os.path.join(out, "times.npz"), allow_pickle=False) as z: cat.first, cat.sales = z["first"], z["sales"]   # closed: an open file refuses the volume's reload on a restart
    return R.fit(cfg or FINAL, cat, D.Fans.load(os.path.join(out, "fans.npz")), None, out, accelerator=accelerator, kept=kept)


def model_of(folder: str, cat, cfg: dict | None = None, C=None):
    """The model in `folder` over `cat`, every album it has a row for listable, built as its weights say it was trained (`cfg`:
    for a file from before they said). Its weights are read as safetensors and as nothing else: a file of another kind raises
    there and is never unpickled. A model with the album's time reads it from C's purchases before cat.T; with no C, no
    album has a sale, which is right only where the parts alone are read (the check's rank, `near`)."""
    import numpy as np
    import run as R
    from safetensors.torch import load_model
    cfg = config(folder, cfg)
    if timed(cfg):
        if C is not None: times(cat, C, cfg)
        else: cat.first, cat.sales = np.zeros(len(cat.count), np.int64), np.zeros(0, np.int64)
    m = R.CG({**cfg, "pool": "all"}, cat, {"overfit": True})
    load_model(m, os.path.join(folder, "weights.safetensors"))
    return m.eval()


def tops(folder: str, cat, C, fans: list, cfg: dict | None, T: int, k: int = 100) -> dict:
    """Each fan's first `k` from the model in `folder`, as of T."""
    import data as D, run as R
    Cs, later = D.stale(C, cat, T)
    F = D.Fans(Cs, later, fans=fans)
    if not len(F): return {}
    cfg = config(folder, cfg); times(later, Cs, cfg)
    L = R.lists(cfg, later, F, os.path.join(folder, "weights.safetensors"), k=k)
    return {int(f): set(x[x.cg_top > 0].album.tolist()) for f, x in L.groupby("fan")}


def check(out: str, prev: str | None = None, release: str | None = None, fans: list | None = None, cfg: dict | None = None) -> dict:
    """Spec 025 AC-4: is this week's model fit to serve? No weight that is not a number (refused always); how many dimensions
    its albums use, against the model in use; how much of each listed fan's first hundred it shares with that model's."""
    import numpy as np, torch
    import data as D, model as M
    from safetensors.torch import load_file
    w = load_file(os.path.join(out, "weights.safetensors"))
    finite = all(bool(torch.isfinite(v).all()) for v in w.values())
    def rank(folder):
        cat = D.Catalog.load(os.path.join(folder, "catalog.npz")); m = model_of(folder, cat, cfg)
        pick = torch.randperm(len(cat.ids), generator=torch.Generator().manual_seed(0))[:20_000]
        with torch.no_grad(): return float(M.effective_rank(m.m.items(torch.as_tensor(cat.ids)[pick]).float()))
    h = {"finite": finite, "enforced": ENFORCED}
    if finite:
        h["effective_rank"] = round(rank(out), 4)
        if prev:
            h["prev_effective_rank"] = round(rank(prev), 4)
            if release and fans:
                C = read(release); T = int(C.t.max()) + 1
                a = tops(out, D.Catalog.load(os.path.join(out, "catalog.npz")), C, fans, cfg, T); b = tops(prev, D.Catalog.load(os.path.join(prev, "catalog.npz")), C, fans, cfg, T)
                both = [f for f in a if f in b and a[f]]
                if both: h["overlap100"] = round(float(np.mean([len(a[f] & b[f]) / len(a[f]) for f in both])), 4); h["fans"] = len(both)
    drift = "prev_effective_rank" in h and abs(h["effective_rank"] - h["prev_effective_rank"]) > RANK_BAND * h["prev_effective_rank"]
    apart = "overlap100" in h and h["overlap100"] < OVERLAP_FLOOR
    h["flags"] = [n for n, on in (("effective_rank", drift), ("overlap100", apart)) if on]
    h["ok"] = finite and not (ENFORCED and h["flags"])
    with open(os.path.join(out, "health.json.part"), "w") as f: json.dump(h, f)
    os.replace(os.path.join(out, "health.json.part"), os.path.join(out, "health.json"))
    return h


def near(out: str, k: int = 100, block: int = 512, cfg: dict | None = None) -> dict:
    """Spec 025 AC-7: for every album with an id of its own (five or more buyers), the `k` albums nearest it in the model, in
    order, as their keys: near.bin, rows of 1 + k little-endian int64 (the album, then its neighbours; 0 where there are
    fewer). No score is kept. A blocked product, so the memory held is a block's, not the square's."""
    import numpy as np, torch
    import data as D
    cat = D.Catalog.load(os.path.join(out, "catalog.npz")); m = model_of(out, cat, cfg)
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    ids = torch.as_tensor(cat.ids); keys = cat.albums[cat.ids - 1].astype("<i8"); n = len(ids); kk = min(k, n - 1)
    rows = np.zeros((n, k + 1), dtype="<i8"); rows[:, 0] = keys
    with torch.no_grad():
        V = torch.nn.functional.normalize(m.to(dev).m.items(ids.to(dev)), dim=-1)
        for at in range(0, n, block):
            s = V[at:at + block] @ V.T
            s[torch.arange(len(s), device=dev), torch.arange(at, at + len(s), device=dev)] = float("-inf")       # not itself
            # The first kk by topk (a full sort of 700 thousand a row would hold the T4's whole memory), then put in order with ties
            # by the album's place: topk does not promise an order among equals.
            val, idx = (x.cpu().numpy() for x in s.topk(kk, dim=1))
            top = np.take_along_axis(idx, np.lexsort((idx, -val), axis=1), axis=1)
            rows[at:at + len(top), 1:kk + 1] = keys[top]
    with open(os.path.join(out, "near.bin.part"), "wb") as f: f.write(rows.tobytes())
    os.replace(os.path.join(out, "near.bin.part"), os.path.join(out, "near.bin"))
    return {"albums": n, "k": k}


def fan_vectors(m, F, T: int, max_len: int):
    """Each of F's fans (data.Fans) as a unit vector from their purchases before T, a row a fan in F.fans' order: /taste's
    fans (vectors) and the nearest fans of recs2's `knn` source."""
    import numpy as np, torch
    import data as D, run as R
    from torch.utils.data import DataLoader
    with torch.no_grad():
        out = [torch.nn.functional.normalize(m.m.fans(b["ctx"], b["age"])[:, 0], dim=-1).numpy()
               for b in (DataLoader(R.Serving(F, T, max_len), batch_size=128, shuffle=False, collate_fn=D.collate) if len(F) else ())]
    return np.concatenate(out) if out else np.zeros((0, 0), np.float32)


def vectors(data: str, fans: list, cfg: dict | None = None) -> dict | None:
    """The night's (spec 025 AC-5): <data>/vectors/vectors.db from the model in <data>/cg and tonight's release. A vector for
    every album and stand-alone track the catalogue knows; for one first sold since, from its band, label and genre where
    the model knows them, and no row where it knows none; for every listed fan, from their purchases up to tonight. A model
    with the album's time adds each album's age and week of sales as of tonight to its album vectors (not to `near`)."""
    import glob
    import numpy as np, torch
    import data as D, run as R
    from torch.utils.data import DataLoader
    cgd, out = os.path.join(data, "cg"), os.path.join(data, "vectors", "vectors.db")
    for old in (out, out + ".part"):
        if os.path.exists(old): os.remove(old)                 # tonight's or none: never yesterday's under tonight's name
    if not os.path.exists(os.path.join(cgd, "weights.safetensors")):
        print("no candidate model in use: no vectors"); return None
    with open(os.path.join(cgd, "pointer.json")) as f: run = str(json.load(f)["run"])
    rels = [d for d in glob.glob(os.path.join(data, "dataset", "v*")) if os.path.basename(d)[1:].isdigit()]
    C = read(max(rels, key=lambda d: int(os.path.basename(d)[1:]))); T = int(C.t.max()) + 1
    cat = D.Catalog.load(os.path.join(cgd, "catalog.npz"))
    new = C[~C.album.isin(cat.row.index)].drop_duplicates("album")
    ext = cat.appended(new.album.to_numpy(), band=new.band_id.to_numpy(), label=new.label_id.to_numpy(), genre=new.genre_id.to_numpy())
    Cs, later = D.stale(C, ext, T)
    full = config(cgd, cfg)
    m = model_of(cgd, later, cfg, C=Cs); dim = full["dim"]
    os.makedirs(os.path.dirname(out), exist_ok=True)
    db = sqlite3.connect(out + ".part")
    db.executescript("create table album(id integer primary key, v blob); create table fan(id integer primary key, v blob); create table near(id integer primary key, v blob); create table meta(k text primary key, v);")
    blob = lambda v: np.ascontiguousarray(v, dtype="<f4").tobytes()
    albums = n_fans = 0
    with torch.no_grad():
        rows = torch.arange(1, len(later.albums) + 1)
        for at in range(0, len(rows), 200_000):
            # /taste scores a fan against the album as the lists do (run.CG.scored: with the album's age and week of sales tonight);
            # `near` is likeness, from the parts alone (near()). Nothing known of its parts: no vector, and no row.
            r = rows[at:at + 200_000]; ok = (m.m.items(r).norm(dim=1) > 0).numpy(); v = m.scored(r); n = v.norm(dim=1)
            v = (v / n.clamp(min=1e-12)[:, None]).numpy()
            db.executemany("insert into album values (?, ?)", [(int(later.albums[int(i) - 1]), blob(x)) for i, x, k in zip(r.tolist(), v, ok) if k]); albums += int(ok.sum())
        F = D.Fans(Cs, later, fans=[int(f) for f in fans])
        u = fan_vectors(m, F, T, full["max_len"])
        db.executemany("insert into fan values (?, ?)", [(int(f), blob(x)) for f, x in zip(F.fans, u)]); n_fans = len(u)
    near = os.path.join(cgd, "near.bin")                       # slice 2: each album's nearest, one row an album; none before the first week that makes them
    if os.path.exists(near):
        a = np.fromfile(near, dtype="<i8").reshape(-1, 101)
        db.executemany("insert into near values (?, ?)", [(int(r[0]), r[1:].tobytes()) for r in a])
    db.executemany("insert into meta values (?, ?)", [("built_at", int(time.time())), ("cg_run", run), ("dim", dim)])
    db.commit(); db.close(); os.replace(out + ".part", out)
    return {"albums": albums, "fans": n_fans, "new_albums": int(len(new)), "cg_run": run}


def run_picks(work, keep: str) -> int:
    """Spec 036: the week's picks file (ml/jobs/picks.py), a process of its own so that its memory is given back, with the environment's own keys."""
    return subprocess.run([sys.executable, os.path.join(HERE, "picks.py"), "run", keep]).returncode


def weekly(work, keep: str, now=lambda: int(time.time() * 1000), out=print, commit=lambda: None, train=train, cfg: dict | None = None,
           as_of: str | None = None, targets: list | None = None, picks=run_picks) -> int:
    """The week's model: the newest whole release on the volume -> prep, train, check -> the bucket, its pointer (models/cg.json)
    last and only when the check passes. Every step's files stay on the volume under the run, and a step whose files are
    there is not run again: a container that is replaced starts this function over (R5b, 2026-12-03).
    Every model is also named by its day (models/dated/<day>.json, with its exact cutoff), for the ranker's training, which
    needs the model of each of its cutoffs. `as_of`: a model of an earlier day, for that alone: cut at the day's start,
    never checked against the one in use, never pointed at. `targets`: the days the ranker will ask for (`dates`, when
    not given); one with no model within three days of it is made as of it, after the week's own.
    `picks`: called with (work, keep) once the week's model is in service, never for an `as_of` model; whatever it does or raises costs the week
    nothing and `code` is not its to change (spec 036: its file has a pointer of its own, models/picks.json, and is not in cg.json's)."""
    kept = os.path.join(keep, "dataset"); v = newest(keep)
    if not v: out("cg: no release on the volume"); return 1
    day = as_of.replace("-", "") if as_of else time.strftime("%Y%m%d", time.gmtime(now() / 1000))
    run = f"t-{day}-{hashlib.sha256(f'cg {as_of or ''} {day} {v}'.encode()).hexdigest()[:8]}"          # the same run for the same day and release, however often it starts
    d = os.path.join(keep, "cg", run); os.makedirs(d, exist_ok=True)
    def step(name, made, fn):
        if all(os.path.exists(os.path.join(d, n)) for n in made): out(f"{run} {name} kept"); return
        t0 = time.time(); fn(); commit(); out(f"{run} {name} {round(time.time() - t0)}s")
    step("prep", ("catalog.npz", "fans.npz", *(("times.npz",) if timed(cfg or FINAL) else ())), lambda: prep(os.path.join(kept, v), d, day_ms(as_of) if as_of else None, cfg=cfg))
    # A training goes on from its last kept checkpoint, so a start is seldom wasted; one that keeps starting all the same (a
    # container taken back inside its first minutes each time, or a fault that looks like it) is stopped here, not by the bill.
    starts = os.path.join(d, "starts")
    if not os.path.exists(os.path.join(d, "weights.safetensors")):
        n = (int(open(starts).read() or 0) if os.path.exists(starts) else 0) + 1
        if n > MAX_STARTS: out(f"{run} stopped: its training was started {n - 1} times and never ended; remove {starts} to try again"); return 1
        with open(starts, "w") as f: f.write(str(n))
        commit()
    step("train", ("weights.safetensors",), lambda: train(d, kept=commit))
    if os.path.exists(starts): os.remove(starts)
    prev, fans = None, []
    try:
        pointer = None if as_of else work_json(work, "models/cg.json", d)
        if pointer and pointer.get("run") != run and re.match(r"^t-\d{8}-[0-9a-f]{8}$", str(pointer.get("run"))):
            prev = os.path.join(d, "prev"); os.makedirs(prev, exist_ok=True)
            for f in pointer.get("files", []):
                if f.get("name") in ("weights.safetensors", "catalog.npz"):
                    to = os.path.join(prev, f["name"])
                    if not work.get(f"models/{pointer['run']}/{f['name']}", to) or sha(to) != f.get("sha256"): raise ValueError("the model in use is not the one named")
            if not all(os.path.exists(os.path.join(prev, n)) for n in ("weights.safetensors", "catalog.npz")): prev = None
        ask = work_json(work, "asks/night.json", d)
        fans = [int(f) for f in (ask or {}).get("fans", []) if isinstance(f, int)]
    except Exception as e:                                     # the comparison is a help, not a need: without it the check is the model's own
        out(f"{run} prev {type(e).__name__}"); prev = None
    h = check(d, prev=prev, release=os.path.join(kept, v), fans=fans, cfg=cfg)
    shutil.rmtree(os.path.join(d, "prev"), ignore_errors=True); commit()
    out(f"{run} check ok={h['ok']} finite={h['finite']} rank={h.get('effective_rank')} overlap={h.get('overlap100')} flags={','.join(h['flags']) or 'none'}")
    if h["ok"] and not as_of: step("near", ("near.bin",), lambda: near(d, cfg=cfg))
    files = []
    for n in (*KEPT, *(("near.bin",) if h["ok"] and not as_of else ())):
        p = os.path.join(d, n); work.put(p, f"models/{run}/{n}"); files.append({"name": n, "size": os.path.getsize(p), "sha256": sha(p)})
    if not h["ok"]: return 1
    import data as D
    cut = D.Catalog.load(os.path.join(d, "catalog.npz")).T; tmp = os.path.join(d, "pointer.json")
    with open(tmp, "w") as f: json.dump({"run": run, "T": cut, "release": v, "kind": kind(d), "files": [x for x in files if x["name"] in ("weights.safetensors", "catalog.npz")]}, f)
    work.put(tmp, f"models/dated/{as_of or day_of(cut)}.json")
    if not as_of:
        with open(tmp, "w") as f: json.dump({"run": run, "trained_at": now(), "release": v, "files": files}, f)
        work.put(tmp, "models/cg.json")
    for old in os.listdir(os.path.join(keep, "cg")):           # working files of runs three days gone; never another run's that may be under way
        p = os.path.join(keep, "cg", old)
        if old != run and now() / 1000 - os.path.getmtime(p) > 3 * 86_400: shutil.rmtree(p, ignore_errors=True)
    commit()
    code = 0
    if not as_of and picks:
        try:
            if rc := picks(work, keep): out(f"{run} picks exit {rc}")
        except Exception as e: out(f"{run} picks {type(e).__name__}")
    if not as_of:
        try:
            want = dates(keep)["needed"] if targets is None else targets
            have = [day_ms(m[1]) for m in (re.search(r"/(\d{4}-\d{2}-\d{2})\.json$", k) for k in work.list("models/dated/")) if m]
        except Exception as e:
            out(f"{run} dates {type(e).__name__}"); want, have = [], []
        for t in want:
            if not any(abs(day_ms(t) - x) <= 3 * DAY for x in have):
                code |= weekly(work, keep, now=now, out=out, commit=commit, train=train, cfg=cfg, as_of=t, picks=picks)
    return code


def work_json(work, key: str, tmp: str):
    p = os.path.join(tmp, ".get.json")
    try:
        if not work.get(key, p): return None
        with open(p) as f: return json.load(f)
    except ValueError: return None
    finally:
        if os.path.exists(p): os.remove(p)


if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["vectors"] and len(a) == 3 and a[1] == "--fans":
        made = vectors(os.environ.get("DATA_DIR", "/data"), [int(f) for f in a[2].split(",") if f])
        print("vectors", json.dumps(made)); sys.exit(0)
    elif a[:1] == ["weekly"] and len(a) in (1, 3) and (len(a) == 1 or a[1] == "--as-of"):
        import night as nt
        e = os.environ; root = os.path.abspath(os.path.join(HERE, "../.."))
        work = nt.Bucket("bandpass-work", root, e["BANDPASS_R2_ENDPOINT"], e["BANDPASS_WORK_ID"], e["BANDPASS_WORK_PASS"])
        sys.exit(weekly(work, e.get("KEEP_DIR", "/keep"), as_of=a[2] if len(a) == 3 else None))
    elif a == ["dates"]:
        print(json.dumps(dates(os.environ.get("KEEP_DIR", "/keep")))); sys.exit(0)
    print(__doc__); sys.exit(2)
