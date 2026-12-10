"""The new night's ranker (spec 025 slice 3): the candidate model's lists into the night's ranker, as the research measured it
(ml/research/v2-models, R1 to R7). Run through recs.py when BANDPASS_RECS=2; until then nothing here runs.

    python ml/local/recs.py plan              the days this week's training needs a candidate model for -> recs/plan.json
    python ml/local/recs.py train             a table for each cutoff, two rankers, the gate against the one in service
    python ml/local/recs.py predict --fans …  each listed fan's 200

The night's own pieces are called, not copied (recs.Graph, cases, labels, sample_fans, pick_gate); the candidate model's are
ml/cg's. What moved here from the research's rank.py (extras, with_cg, graded, fit) is imported back by it.
"""
from __future__ import annotations
import glob, hashlib, json, os, sys, time
import numpy as np, pandas as pd

import recs
from recs import DAY, FEATURES, log

HERE = os.path.dirname(os.path.abspath(__file__))
CG_FEATURES = ["cg", "cg_rank", "src_cg", "src_thin"]         # the four the gate's arm was measured with (r7-confirm)
N_CG, N_THIN = 600, 300                                        # the model's first 600 and its thin list's first 300 (R6; the person: "Model's list at 600")
FANS_PER_CUTOFF = 12_000                                       # training fans a cutoff (R2b)
NICHE_BUYERS = 50                                              # "little-bought": under this many buyers as of the cutoff (the guard's row is 5 to 49)
STEP, GAP = 28, 49                                             # days between training cutoffs; the newest one's distance from the gate (its labels end 19 days before)
LOOSE_DAYS = 14                                                # a cutoff with no day of its own takes a kept table this near (the calendar moves a week at a time, the tables are four apart)
NEAR_DAYS = 3                                                  # a model made within this many days of a cutoff's day is that cutoff's
GUARD = 0.5                                                    # points of recall@300 on albums with 5 to 49 buyers a new ranker may lose (D20)
# The night's fit (recs.train), nothing tuned: the settings pass was set aside (D27).
PARAMS = dict(objective="lambdarank", n_estimators=400, learning_rate=0.05, num_leaves=63, min_child_samples=50,
              subsample=0.8, subsample_freq=1, colsample_bytree=0.8, lambdarank_truncation_level=100, verbose=-1)
COLUMNS = ["fan_id", "item_type", "item_id", "album", "band_id", "label_id", "genre_id", "sale_item_type", "purchased", "is_person"]


def day_of(T: int) -> str:
    return str(pd.Timestamp(int(T), unit="ms").date())


def day_ms(day: str) -> int:
    return int(pd.Timestamp(day, tz="UTC").timestamp() * 1000)


# ---------- the purchases, as the round read them ----------
def frame(P: pd.DataFrame) -> pd.DataFrame:
    """A release's collection table as the round measured on it (the research's bench.purchases, held equal by a test): one row a
    fan and album at its first purchase; a track sold on its own is an album of one track whose id is minus the track's.
    `ent` is the scenes' item, as the night's loader makes it."""
    P = P[P.purchased.notna()]
    single = P.album.isna() & (P.item_type == "t")
    C = pd.DataFrame({"fan_id": P.fan_id.to_numpy(), "album": np.where(single, -P.item_id.to_numpy(), P.album.fillna(0).to_numpy()).astype("int64"),
                      "band_id": P.band_id.to_numpy(), "label_id": P.label_id.to_numpy(), "genre_id": P.genre_id.to_numpy(),
                      "t": recs.ms(P.purchased).astype("int64"), "is_person": P.is_person.to_numpy()})
    series = (P.sale_item_type.isin(["s", "i"]) & P.band_id.notna()).to_numpy() if "sale_item_type" in P else np.zeros(len(P), bool)
    C["ent"] = np.where(series, -pd.Series(C.band_id).fillna(0).astype("int64").to_numpy(), C.album.to_numpy())
    C = C[C.album != 0]
    return C.sort_values("t", kind="stable").drop_duplicates(["fan_id", "album"]).reset_index(drop=True)


def load(rel: str | None = None):
    """recs.load's shape. An album's first sale is its first purchase in the release, as the round computed it."""
    R = os.path.join(recs.DATA, "dataset", rel) if rel else recs.release_dir()
    C = frame(pd.read_parquet(os.path.join(R, "tables", "collection.parquet"), columns=COLUMNS))
    first = C.groupby("album").t.min()
    A = pd.DataFrame({"ent_type": "a", "ent_id": first.index.to_numpy(), "first_purchase": first.to_numpy()})
    person = int(C.fan_id[C.is_person].iloc[0])
    log("release", os.path.basename(R), "purchases", len(C), "of them tracks sold on their own", int((C.album < 0).sum()), "fans", C.fan_id.nunique(), "albums", C.album.nunique())
    return C, A, person, os.path.basename(R)


# ---------- the candidate model's lists on a table (moved from the research's rank.py) ----------
def extras(L: pd.DataFrame, thin: bool, cg_k: int | None = None, thin_k: int | None = None) -> dict:
    """{fan: albums} the candidate model names for the ranker: its top list, and with `thin` its thin list too; the first
    `cg_k` and `thin_k` of each when lists longer than wanted were made."""
    top = (L.cg_top > 0) & (True if cg_k is None else L.cg_top <= cg_k)
    low = (L.thin_top > 0) & (True if thin_k is None else L.thin_top <= thin_k)
    keep = L[top | (low if thin else False)]
    return {int(f): x.album.to_numpy() for f, x in keep.groupby("fan")}


def with_cg(F: pd.DataFrame, L: pd.DataFrame, keep_tops: bool = False, missing: bool = False) -> pd.DataFrame:
    """A table with the candidate model on it: `cg` its score for the row, `cg_rank` the row's place among the fan's candidates
    by that score (1 is best), `src_cg` and `src_thin` whether the model's own top list or its thin list named the album.
    `missing`: the model is older than the table, and a row for an album it never saw keeps no score and no rank."""
    out = F.drop(columns=[c for c in ("src_extra",) if c in F]).merge(L, on=["fan", "album"], how="left", validate="one_to_one")
    assert missing or out.cg.notna().all(), f"{int(out.cg.isna().sum())} candidates have no score from the candidate model"
    out["cg_rank"] = out.groupby("fan").cg.rank(ascending=False).astype(np.float32)
    out["src_cg"], out["src_thin"] = (out.cg_top > 0).astype(np.int8), (out.thin_top > 0).astype(np.int8)
    return out if keep_tops else out.drop(columns=["cg_top", "thin_top"])


def graded(F: pd.DataFrame, grade: list) -> np.ndarray:
    """The label with some purchases counted more (R3): 2 where a bought album is by a band the fan holds nothing of
    ("new_band") or has under NICHE_BUYERS buyers ("niche"), 1 for any other purchase, 0 otherwise."""
    up = np.zeros(len(F), bool)
    if "new_band" in grade: up |= F.own_band.to_numpy() == 0
    if "niche" in grade: up |= np.expm1(F["pop"].to_numpy()) < NICHE_BUYERS - 0.5
    assert set(grade) <= {"new_band", "niche"}, grade
    return (F.y.to_numpy() * (1 + up)).astype(np.int8)


def fit(tables: list, feats: list | None = None, seed: int = 0, grade: list | None = None, gain: float = 2.0, **params):
    """The night's ranker on training tables: one group a (cutoff, fan). `params` override PARAMS. `grade`: the kinds of
    purchase that count `gain` times a plain one in LambdaRank's gain; none, and the label is the night's."""
    import lightgbm as lgb
    feats = feats or FEATURES
    cols = list(dict.fromkeys([*feats, "T", "fan", "y", "own_band", "pop"]))
    t = pd.concat([x[cols] for x in tables], ignore_index=True)
    dT, df = np.diff(t["T"].to_numpy()), np.diff(t.fan.to_numpy())
    if ((dT < 0) | ((dT == 0) & (df < 0))).any():
        t = t.sort_values(["T", "fan"], kind="stable")
    grp = t.groupby(["T", "fan"], sort=False).size().to_numpy()
    m = lgb.LGBMRanker(**{**PARAMS, **({"label_gain": [0, 1, gain]} if grade else {}), **params}, random_state=seed)
    m.fit(t[feats], graded(t, grade) if grade else t.y, group=grp)
    return m


# ---------- a table from a kept model ----------
def _cg():
    """ml/cg and the jobs' constants (the round's final), on the path when they are first needed: the night without a
    candidate model never imports torch."""
    for p in (os.path.join(HERE, "..", "cg"), os.path.join(HERE, "..", "jobs")):
        if p not in sys.path: sys.path.insert(0, p)
    import data as D, run as R, cg as J
    return D, R, J


def model_lists(folder: str, C: pd.DataFrame, fans: list, T: int, want: dict | None = None, k: int = N_CG, cfg: dict | None = None) -> pd.DataFrame:
    """The model in `folder`, as of T, for `fans`: its top `k`, its thin `k`, and its score for each of `want`'s albums it can
    place. Albums sold before T that its catalogue never saw are put after its own (their band, label and genre where
    it knows them), so a week-old model can still score and list them. The model is built as its weights say it was trained
    (`cfg`: for a file from before they said); a model with the album's time reads each album's age and week of sales as of T."""
    D, R, J = _cg()
    cat = D.Catalog.load(os.path.join(folder, "catalog.npz")); E = C[C.t < T]
    new = E[~E.album.isin(cat.row.index)].drop_duplicates("album")
    ext = cat.appended(new.album.to_numpy(), band=new.band_id.to_numpy(), label=new.label_id.to_numpy(), genre=new.genre_id.to_numpy())
    Cs, later = D.stale(E, ext, T)
    cfg = J.config(folder, cfg); J.times(later, Cs, cfg)
    F = D.Fans(Cs, later, fans=[int(f) for f in fans])
    return R.lists(cfg, later, F, os.path.join(folder, "weights.safetensors"), want, k=k)


def table(C: pd.DataFrame, A: pd.DataFrame, fans: list, folder: str, T: int, cfg: dict | None = None) -> pd.DataFrame:
    """The ranker's rows for `fans` as of T with the model in `folder` on them, and the label: the night's candidates, the
    model's first N_CG and its thin list's first N_THIN, every feature, the model's score for every row it can place."""
    g = recs.Graph(C, T)
    L = model_lists(folder, C, fans, T, cfg=cfg)
    F = recs.cases(g, C, list(fans), A, extra=extras(L, thin=True, cg_k=N_CG, thin_k=N_THIN))
    want = {int(f): x.album.to_numpy() for f, x in F.groupby("fan")}
    F = with_cg(F, model_lists(folder, C, fans, T, want=want, cfg=cfg), missing=True)
    F["y"], _ = recs.labels(F, C, T)
    log(f"table {day_of(T)}: {F.fan.nunique()} fans, {len(F):,} rows, {int(F.y.sum()):,} positives, {int(F.cg.isna().sum()):,} rows the model could not place")
    return F


def own(F: pd.DataFrame) -> pd.DataFrame:
    """The rows the night's own sources named: what a ranker with no candidate model is given."""
    return F[(F.src_walk | F.src_ease | F.src_new) > 0]


# ---------- the gate ----------
def recalls(F: pd.DataFrame, score, C: pd.DataFrame, T: int, k: int, niche: bool = False) -> pd.Series:
    """Recall@k a fan over a table's fans: of what each bought in the 30 days from T (every album, or with `niche` those with 5
    to 49 buyers before T), the share in their first k by `score`. The denominator is the purchases, in the table or not."""
    fut = C[(C.t >= T) & (C.t < T + recs.HORIZON * DAY) & C.fan_id.isin(F.fan.unique())][["fan_id", "album"]]
    hit = F.y.to_numpy() > 0
    if niche:
        pop = C[C.t < T].album.value_counts()
        n = fut.album.map(pop).fillna(0); fut = fut[(n >= 5) & (n < NICHE_BUYERS)]
        b = np.expm1(F["pop"].to_numpy()); hit &= (b > 4.5) & (b < NICHE_BUYERS - 0.5)
    den = fut.groupby("fan_id").size()
    G = pd.DataFrame({"fan": F.fan.to_numpy(), "s": np.asarray(score, float), "y": hit}).sort_values(["fan", "s"], ascending=[True, False], kind="stable")
    got = G.groupby("fan", sort=False).head(k).groupby("fan").y.sum()
    return (got.reindex(den.index).fillna(0) / den).rename("r")


def paired(a: pd.Series, b: pd.Series, seed: int = 0) -> list:
    """Mean of a - b over the fans both have, in points, with a 95% interval over fans."""
    idx = a.index.union(b.index); d = (a.reindex(idx).fillna(0) - b.reindex(idx).fillna(0)).to_numpy()
    rng = np.random.default_rng(seed); bt = np.array([d[rng.integers(0, len(d), len(d))].mean() for _ in range(2000)]) if len(d) else np.zeros(1)
    return [round(float(x) * 100, 2) for x in ((d.mean() if len(d) else 0.0), np.percentile(bt, 2.5), np.percentile(bt, 97.5))]


def verdict(diff: list, niche_new: float, niche_served: float) -> tuple:
    """Spec 025 AC-12, replace unless worse: the new ranker takes over unless its recall@100 is clearly below the served one's
    (the interval of the difference wholly below zero) or albums with 5 to 49 buyers at 300 fall more than GUARD below."""
    if diff[2] < 0: return False, "recall@100 clearly below the one in service"
    if niche_new < niche_served - GUARD: return False, "albums with 5 to 49 buyers fell past the guard"
    return True, "not worse"


# ---------- the week ----------
def nearest(target: str, have: dict, days: int = NEAR_DAYS) -> str | None:
    """Of the days a model or a table exists for ({day: cutoff ms}), the one whose cutoff is nearest `target`'s day, within `days`."""
    best = min(have, key=lambda d: abs(have[d] - day_ms(target)), default=None)
    return best if best is not None and abs(have[best] - day_ms(target)) <= days * DAY else None


def assign(anchors: list, kept: dict, models: dict) -> list:
    """For each of the plan's cutoffs, the day whose table or model is its: one made within NEAR_DAYS of it, a table before a
    model; else a kept table within LOOSE_DAYS (the gate moves a week at a time and a kept table is of an earlier week's
    calendar: until sixteen weeks of tables exist, a cutoff's own day has one only every fourth week). A day serves one
    cutoff. None: neither. `kept`, `models`: {day: cutoff ms}. The runner brings by the same rule (ml/jobs/train.py)."""
    out, used = [], set()
    for target in anchors:
        free = lambda have: {d: t for d, t in have.items() if d not in used}
        d = nearest(target, free(kept)) or nearest(target, free(models)) or nearest(target, free(kept), LOOSE_DAYS)
        used.add(d); out.append(d)
    return out


def plan() -> dict:
    """The days this week's training needs: the gate (the newest Sunday whose 30 days enough validation fans were read past)
    and five cutoffs STEP days apart, the newest GAP days before it. Written for the job's runner, which brings each
    day's kept table, or its model where there is no table yet, and the gate's model."""
    C, _, person, rel = load()
    gate, fans = recs.pick_gate(C, recs.last_read(rel), person, weekly=True)
    p = {"release": rel, "gate": day_of(gate), "anchors": [day_of(a) for a in recs.train_cutoffs(gate, step=STEP, gap=GAP)], "gate_fans": len(fans)}
    os.makedirs(recs.OUT, exist_ok=True)
    with open(os.path.join(recs.OUT, "plan.json"), "w") as f: json.dump(p, f)
    log("plan", json.dumps(p))
    return p


def models() -> dict:
    """{day: (folder, cutoff ms)} of the dated models the runner brought (<data>/cg-at/<day>/ with their pointer)."""
    out = {}
    for d in glob.glob(os.path.join(recs.DATA, "cg-at", "*")):
        try:
            with open(os.path.join(d, "pointer.json")) as f: T = int(json.load(f)["T"])
        except (OSError, ValueError, KeyError): continue
        if all(os.path.exists(os.path.join(d, n)) for n in ("weights.safetensors", "catalog.npz")): out[os.path.basename(d)] = (d, T)
    return out


def one_kind(p: dict, M: dict) -> tuple:
    """The kind of model (cg.kind) the week's ranker is fit on, its gate model's ("plain" with none), and the models of that kind:
    a ranker fit on one kind's lists and gated or served on another's would be read on scores it never saw (round 3, a-cg)."""
    _, _, J = _cg()
    gd = nearest(p["gate"], {d: T for d, (_, T) in M.items()})
    kind = J.kind(M[gd][0]) if gd else "plain"
    return kind, {d: v for d, v in M.items() if J.kind(v[0]) == kind}


def same_kind(ev: dict, folder: str) -> bool:
    """Was the ranker in `ev` fit on the kind of model in `folder` (a ranker from before kinds were written was fit on plain)."""
    return ev.get("cg_kind", "plain") == _cg()[2].kind(folder)


def _days(p: dict, M: dict, kind: str = "plain"):
    """The kept tables of this kind ({day: file}) and, for each of the plan's cutoffs, the day whose table or model is its (None:
    neither). A table's kind is in its account; one kept before kinds were written is plain."""
    tdir = os.path.join(recs.OUT, "tables"); os.makedirs(tdir, exist_ok=True)
    of = lambda f: (json.load(open(f[:-8] + ".fans.json")) if os.path.exists(f[:-8] + ".fans.json") else {}).get("kind", "plain")
    kept = {os.path.basename(f)[:-8]: f for f in glob.glob(os.path.join(tdir, "*.parquet")) if of(f) == kind}        # <day>.parquet: a table by its own cutoff's day
    days = assign(p["anchors"], {d: int(pd.read_parquet(f, columns=["T"])["T"].iloc[0]) for d, f in kept.items()}, {d: T for d, (_, T) in M.items()})
    return kept, list(zip(p["anchors"], days))


def _make(d, C, A, person, seen, M, n_fans, cfg) -> pd.DataFrame:
    """Day d's table from its model, kept: its account first, the table last, so a table that is there is whole."""
    tdir = os.path.join(recs.OUT, "tables"); T = M[d][1]
    fans = sorted(set(recs.sample_fans(C, T, person, ("train",), n_fans, d, seen)) | ({person} if (C.fan_id == person).any() else set()))   # the person trains, never scores
    t = table(C, A, fans, M[d][0], T, cfg)
    with open(os.path.join(tdir, d + ".fans.json"), "w") as f: json.dump({"T": T, "fans_sha": hashlib.sha256(",".join(map(str, fans)).encode()).hexdigest()[:16], "fans": len(fans), "rows": len(t), "kind": _cg()[2].kind(M[d][0])}, f)
    t.to_parquet(os.path.join(tdir, d + ".parquet.part")); os.replace(os.path.join(tdir, d + ".parquet.part"), os.path.join(tdir, d + ".parquet"))
    return t


def table_next(cfg: dict | None = None, n_fans: int = FANS_PER_CUTOFF) -> int:
    """One table: the first of the plan's cutoffs that has a model and none. Says how many are still to make (recs/left.json), for
    the runner, which keeps each as it is made: the first training makes five, and one that stops goes on from those it has."""
    C, A, person, rel = load()
    with open(os.path.join(recs.OUT, "plan.json")) as f: p = json.load(f)
    kind, M = one_kind(p, models()); kept, each = _days(p, M, kind); todo = [d for _, d in each if d is not None and d not in kept]
    if todo: _make(todo[0], C, A, person, recs.last_read(rel), M, n_fans, cfg); log(f"table {todo[0]} made, {len(todo) - 1} to make")
    with open(os.path.join(recs.OUT, "left.json"), "w") as f: json.dump({"left": max(0, len(todo) - 1)}, f)
    return max(0, len(todo) - 1)


def train(cfg: dict | None = None, n_fans: int = FANS_PER_CUTOFF, n_gate: int = recs.FANS_PER_CUTOFF) -> dict:
    """The week's two rankers and their gate (spec 025 AC-10 to AC-12). Tables kept from earlier weeks are read, a missing one
    is made from its day's model and kept; the gate's table is made with the gate week's model. `eval.json` says whether
    the new ranker replaces the one in service; the runner acts on it."""
    import lightgbm as lgb
    C, A, person, rel = load(); seen = recs.last_read(rel)
    with open(os.path.join(recs.OUT, "plan.json")) as f: p = json.load(f)
    kind, M = one_kind(p, models()); kept, each = _days(p, M, kind)
    tabs, days = [], []
    for target, d in each:
        if d is None: log(f"cutoff {target}: no candidate model within {NEAR_DAYS} days and no table within {LOOSE_DAYS}: left out"); continue
        tabs.append(pd.read_parquet(kept[d]) if d in kept else _make(d, C, A, person, seen, M, n_fans, cfg)); days.append(d)
    gd = nearest(p["gate"], {d: T for d, (_, T) in M.items()})
    if len(tabs) < 3 or gd is None:
        raise SystemExit(f"recs2: {len(tabs)} cutoffs with a table and {'no' if gd is None else 'a'} model for the gate: no ranker this week")
    gT = M[gd][1]; gate_fans = recs.sample_fans(C, gT, person, ("val",), n_gate, "gate", seen)
    va = table(C, A, gate_fans, M[gd][0], gT, cfg)
    feats = FEATURES + CG_FEATURES
    new = fit(tabs, feats, grade=["niche"]); base = fit([own(t) for t in tabs], FEATURES)
    r = {"cg": recalls(va, new.predict(va[feats]), C, gT, 100), "base": recalls(own(va), base.predict(own(va)[FEATURES]), C, gT, 100), "blend": recalls(own(va), own(va).blend, C, gT, 100)}
    niche = {"cg": float(recalls(va, new.predict(va[feats]), C, gT, 300, niche=True).mean() * 100)}
    served, replace, why, diff = None, True, "nothing in service to compare with", None
    ev0p, rk0 = os.path.join(recs.OUT, "model", "eval.json"), os.path.join(recs.OUT, "model", "ranker.txt")
    if os.path.exists(ev0p) and os.path.exists(rk0):
        with open(ev0p) as f: ev0 = json.load(f)
        f0 = ev0.get("features", FEATURES); rows0 = va if ev0.get("serve") == "cg" else own(va)
        if ev0.get("serve") in ("cg", "model") and all(c in rows0.columns for c in f0):
            s0 = lgb.Booster(model_file=rk0).predict(rows0[f0])
            r["served"] = recalls(rows0, s0, C, gT, 100); niche["served"] = float(recalls(rows0, s0, C, gT, 300, niche=True).mean() * 100)
            diff = paired(r["cg"], r["served"]); replace, why = verdict(diff, niche["cg"], niche["served"]); served = ev0.get("serve")
        else: why = "the one in service cannot be scored on this table: not compared"
    ev = {"release": rel, "cutoff": day_of(gT), "val_fans": int(len(gate_fans)), "train_rows": int(sum(len(t) for t in tabs)), "cutoffs": days, "variant": "cg", "cg_kind": kind,
          "features": feats, "features_base": FEATURES, "recall100": {k: round(float(v.mean()) * 100, 2) for k, v in r.items()} | {"model": round(float(r["cg"].mean()) * 100, 2)},
          "niche300": {k: round(v, 2) for k, v in niche.items()}, "model_minus_blend": paired(r["cg"], r["blend"]), "cg_minus_base": paired(r["cg"], r["base"]),
          **({"cg_minus_served": diff} if diff else {}), "gate": {"replace": bool(replace), "why": why, "served": served}, "serve": "cg",
          "gain": dict(sorted(zip(feats, new.booster_.feature_importance("gain").round(1).tolist()), key=lambda x: -x[1]))}
    os.makedirs(os.path.join(recs.OUT, "model"), exist_ok=True)
    new.booster_.save_model(os.path.join(recs.OUT, "model", "ranker.txt")); base.booster_.save_model(os.path.join(recs.OUT, "model", "ranker-base.txt"))
    with open(os.path.join(recs.OUT, "model", "eval.json"), "w") as f: json.dump(ev, f, indent=1)
    log("eval", json.dumps({k: ev[k] for k in ("cutoff", "cutoffs", "recall100", "niche300", "cg_minus_served", "gate") if k in ev}))
    return ev


# ---------- the night ----------
def predict(fans: list | None = None, cfg: dict | None = None) -> dict:
    """Each listed fan's list (spec 025 AC-13, AC-14). With the pair's new ranker and a candidate model in <data>/cg: the
    model's lists join the night's candidates and the new ranker orders them. With no model, or BANDPASS_RANKER=base:
    the week's ranker without one. With neither: the night's own path (recs.predict). A track sold on its own is left
    out of the 200 unless LIST_TRACKS=1 (slice 4: both devices must take such an item first)."""
    import lightgbm as lgb
    md = os.path.join(recs.OUT, "model"); evp = os.path.join(md, "eval.json")
    ev = json.load(open(evp)) if os.path.exists(evp) else {"serve": "blend"}
    cgd = os.path.join(recs.DATA, "cg"); has_cg = os.path.exists(os.path.join(cgd, "weights.safetensors"))
    forced = os.environ.get("BANDPASS_RANKER") == "base"
    mode = "cg" if ev.get("serve") == "cg" and has_cg and not forced else "base" if ev.get("serve") == "cg" and os.path.exists(os.path.join(md, "ranker-base.txt")) else None
    if mode is None:
        log("recs2: no pair of the new kind in service: the night's own path"); return recs.predict(fans)
    C, A, person, rel = load(); T = int(C.t.max()) + 1
    g = recs.Graph(C, T); have = set(C.fan_id.unique()); ask = [f for f in (fans if fans is not None else [person]) if f in have]
    for f in (fans or []):
        if f not in have: log(f"fan {f}: no purchases in the release, no list")
    run = None
    if mode == "cg":
        try:
            with open(os.path.join(cgd, "pointer.json")) as f: run = json.load(f).get("run")
            if not same_kind(ev, cgd):                        # round 3, a-cg: a ranker is never fed a kind of model it was not fit on
                log("recs2: the candidate model in use is of another kind than the ranker was fit on"); raise TypeError("kind")
            L = model_lists(cgd, C, ask, T, cfg=cfg); extra = extras(L, thin=True, cg_k=N_CG, thin_k=N_THIN)
        except Exception as e:                                # the model is there and cannot be used: the night goes on without it (AC-14)
            log(f"recs2: the candidate model could not list: {type(e).__name__}: the ranker without it"); mode = "base" if os.path.exists(os.path.join(md, "ranker-base.txt")) else None
            if mode is None: return recs.predict(fans)
    booster = lgb.Booster(model_file=os.path.join(md, "ranker.txt" if mode == "cg" else "ranker-base.txt"))
    feats = ev.get("features", FEATURES + CG_FEATURES) if mode == "cg" else ev.get("features_base", FEATURES)
    tracks = os.environ.get("LIST_TRACKS") == "1"
    def one(fan):
        F = recs.cases(g, C, [fan], A, extra={fan: extra.get(fan, np.zeros(0, np.int64))} if mode == "cg" else None)
        if not len(F): log(f"fan {fan}: no candidates, no list"); return None
        if mode == "cg":
            F = with_cg(F, model_lists(cgd, C, [fan], T, want={fan: F.album.to_numpy()}, cfg=cfg), missing=True)
        elif "src_extra" in F: F = F.drop(columns="src_extra")
        F["score"] = booster.predict(F[feats])
        if not tracks: F = F[F.album > 0]                     # before the cut, so the list stays 200
        F = F.sort_values("score", ascending=False).head(200).reset_index(drop=True)
        band, label = g.band[g.col.get_indexer(F.album)], g.label[g.col.get_indexer(F.album)]
        items = [{**({"album_id": int(r.album)} if r.album > 0 else {"track_id": int(-r.album)}), "band_id": None if pd.isna(b) else int(b), "label_id": None if pd.isna(l) else int(l),
                  "score": round(float(r.score), 5), "rank": i + 1, "reasons": recs.reasons(r), "new": bool(r.age_days <= recs.NEW_DAYS), "age_days": round(float(r.age_days), 1)}
                 for i, (r, b, l) in enumerate(zip(F.itertuples(), band, label))]
        return {"built_at": int(time.time() * 1000), "as_of": T, "release": rel, "fan_id": fan, "served": mode, **({"cg": run} if mode == "cg" and run else {}),
                "eval": {k: ev.get(k) for k in ("cutoff", "recall100", "model_minus_blend")}, "items": items}
    lists = recs.score_all(ask, one, lambda fan: f"{fan}.json" if fans is not None else "latest.json")
    os.makedirs(recs.OUT, exist_ok=True)
    for name, out in recs.with_words(lists).items():
        json.dump(out, open(os.path.join(recs.OUT, name + ".tmp"), "w"))
        os.replace(os.path.join(recs.OUT, name + ".tmp"), os.path.join(recs.OUT, name))
        log(f"predicted {len(out['items'])} for {name}, served {mode}")
    return lists
