"""The scenes round on Modal (task 5; PLAN.md phase 1). The data is task 4's, built once onto the research Volume under
scenes2/data/<build>/; every arm reads it and keeps its result under scenes2/runs/<build>/, so an arm a container lost is
run again from its kept leaves at most, and an arm already done costs one file read.

    uvx modal run --detach ml/research/scenes2/app.py::data_build --release v23 --model-a <run> --model-b <run>    task 4, once
    uvx modal run ml/research/scenes2/app.py::round_a --build <b> --line <$>          Round A, the 30 arms, sample a
    uvx modal run ml/research/scenes2/app.py::again --build <b> --keep rounds/A.json --sample b --line <$>    the next round on the kept arms
    uvx modal run ml/research/scenes2/app.py::round_b --build <b> --line <$>          Round B: the leaders on sample b, and their stability

The round's results go to rounds/<name>.json beside this file. Watch it: `python3 ml/research/watch.py <app id> <cap $>`."""
import json
from pathlib import Path

import modal

HERE = Path(__file__).resolve().parent
VOL = "/vol"
vol = modal.Volume.from_name("bandpass-research", create_if_missing=True)
# The jobs' own volume, for the release and the weekly models as the jobs keep them: mounted read-only, never written.
keep = modal.Volume.from_name("bandpass-keep", version=2).with_mount_options(read_only=True)
app = modal.App("bandpass-scenes2")
# The versions the unit tests ran under (LOG.md, task 3).
image = (modal.Image.debian_slim(python_version="3.12")
         .pip_install("numpy==2.5.4", "scipy==1.18.1", "igraph==1.0.0", "leidenalg==0.12.0", "pandas", "pyarrow")
         .env({"PYTHONUNBUFFERED": "1", "CG_DATA": "/app/cg/data.py"})
         .add_local_file(HERE.parent.parent / "cg" / "data.py", "/app/cg/data.py")
         .add_local_file(HERE.parent.parent / "dataset" / "like_index.py", "/app/dataset/like_index.py")
         .add_local_dir(HERE, "/app/scenes2", ignore=["__pycache__", "rounds", "test_*.py", "*.md"]))

GRAPHS = [("co", 25), ("co", 50), ("near-a", 25), ("near-a", 100), ("both", 50)]
ROUND_A = [{"graph": g, "k": k, "leaves": n, "tree": t} for g, k in GRAPHS for n in (1000, 3000, 10_000) for t in ("leiden", "linkage")]


# Task 4: built once, a piece at a time; a container taken back starts from the pieces it left.
@app.function(image=image, volumes={VOL: vol, "/keep": keep}, cpu=8, memory=(32_768, 98_304), timeout=6 * 3600, retries=2)
def data(release: str, model_a: str, model_b: str, build: str) -> dict:
    import sys
    sys.path.insert(0, "/app/scenes2")
    import data as d
    vol.reload()
    out = f"{VOL}/scenes2/data/{build}"
    try: return d.build(f"/keep/dataset/{release}", f"/keep/cg/{model_a}", f"/keep/cg/{model_b}", out)
    finally: vol.commit()


@app.local_entrypoint()
def data_build(release: str, model_a: str, model_b: str, build: str = ""):
    r = data.remote(release, model_a, model_b, build or release)
    print(json.dumps({"built": r["built"], **{k: v for k, v in r["manifest"].items() if k != "pieces"}}, indent=1))


@app.function(image=image, volumes={VOL: vol}, memory=16_384, timeout=900)
def look(build: str) -> dict:
    """The built data read back: what each piece holds, in numbers."""
    import numpy as np
    d = f"{VOL}/scenes2/data/{build}"; out = {"manifest": json.load(open(f"{d}/manifest.json"))}
    al = np.load(f"{d}/albums.npz"); out["albums"] = {"n": len(al["id"]), "buyers_median": float(np.median(al["buyers"])), "under_20": int((al["buyers"] < 20).sum()),
                                                     "band_known": float((al["band"] > 0).mean()), "label_known": float((al["label"] > 0).mean())}
    for g in ("co", "co-30", "near-a", "near-b", "both"):
        z = np.load(f"{d}/graph-{g}.npz"); has = (z["nbr"] >= 0).sum(1)
        out[g] = {"k": z["nbr"].shape[1], "rows_with_none": int((has == 0).sum()), "median_neighbours": float(np.median(has)), "w_median": float(np.median(z["w"][z["nbr"] >= 0]))}
    for s in ("a", "b"):
        z = np.load(f"{d}/fans-{s}.npz")
        out[f"fans-{s}"] = {"fans": len(z["fan"]), "hist_median": float(np.median(np.diff(z["hist_ptr"]))), "fut_median": float(np.median(np.diff(z["fut_ptr"]))),
                            "fut_total": int(len(z["fut"])), "person": int(len(z["person"]))}
    return out


@app.local_entrypoint()
def look_at(build: str):
    print(json.dumps(look.remote(build), indent=1))


# An arm is short and keeps what it makes: a container taken back starts it again, twice at most. One core: Leiden and the
# linkage use one (the first arm, 2026-12-05: about ten minutes a Leiden run on the 880 thousand albums); 15 at once, so
# every set of leaves of a round is made side by side.
@app.function(image=image, volumes={VOL: vol}, cpu=1, memory=(16_384, 65_536), timeout=3 * 3600, retries=2, max_containers=15)
def arm(cfg: dict, build: str, sample: str) -> dict:
    import subprocess, sys
    sys.path.insert(0, "/app/scenes2")
    import arm as a
    vol.reload()
    data, out = f"{VOL}/scenes2/data/{build}", f"{VOL}/scenes2/runs/{build}"
    try:
        # In a child process: Leiden holds the interpreter for minutes and Modal's heartbeat, in this one, must get through.
        subprocess.run([sys.executable, "/app/scenes2/arm.py", json.dumps(cfg), data, out, sample], check=True)
        return a.run(cfg, data, out, sample=sample)          # the result the child left
    finally: vol.commit()


def run_many(arms: list, build: str, sample: str) -> list:
    """The first arm of each set of leaves alone, then the rest, so no two containers make the same leaves."""
    import sys
    sys.path.insert(0, str(HERE))
    from keys import leaves_key
    first, rest, seen = [], [], set()
    for c in arms: (rest if leaves_key(c) in seen else first).append(c); seen.add(leaves_key(c))
    out = []
    for batch in (first, rest):
        out += list(arm.map(batch, kwargs={"build": build, "sample": sample}, return_exceptions=True))
    return [r if isinstance(r, dict) else {"cfg": c, "lift": 0.0, "kill": [f"failed: {r!r}"[:300]]} for c, r in zip(first + rest, out)]


def go(name: str, arms: list, build: str, sample: str, line: float):
    import sys
    sys.path.insert(0, str(HERE))
    import halving
    res = halving.round_(arms, lambda a: run_many(a, build, sample), halving.spend, line)
    (HERE / "rounds").mkdir(exist_ok=True)
    (HERE / "rounds" / f"{name}.json").write_text(json.dumps({"build": build, "sample": sample, "line": line, **res}, indent=1))
    print(json.dumps({"refused": res["refused"], "kept": [r["cfg"] for r in res["kept"]],
                      "top": [(r["cfg"], round(r["lift"], 3), r["kill"]) for r in sorted(res["results"], key=lambda r: -r["lift"])[:10]]}, indent=1))


@app.local_entrypoint()
def round_a(build: str, line: float, sample: str = "a"):
    go("A", ROUND_A, build, sample, line)


@app.local_entrypoint()
def again(build: str, keep: str, sample: str, line: float, name: str = "B"):
    go(name, [r["cfg"] for r in json.loads((HERE / keep).read_text())["kept"]], build, sample, line)


@app.local_entrypoint()
def ready(build: str, sample: str = "a", tree: str = "linkage"):
    """Round A's arms of one tree builder whose leaves are already kept, now, beside a running round (its driver then finds
    them done). Each arm's result is printed as it lands."""
    import sys
    sys.path.insert(0, str(HERE))
    from keys import leaves_key
    have = {e.path.rstrip("/").split("/")[-1] for e in vol.listdir(f"/scenes2/runs/{build}/leaves")}
    arms = [c for c in ROUND_A if c["tree"] == tree and leaves_key(c) in have]
    print(f"{len(arms)} arms with leaves kept", flush=True)
    for c, r in zip(arms, arm.map(arms, kwargs={"build": build, "sample": sample}, return_exceptions=True)):
        print(json.dumps({"cfg": c, **({"lift": round(r["lift"], 3), "cut": r["cut_size"], "person": r["person"]["counts"][:6], "kill": r["kill"]} if isinstance(r, dict) else {"failed": repr(r)[:200]})}), flush=True)


# Round B: the leaders on the second fan sample, and the same arms a retrain (b) and a month and a retrain (30a) apart.
L = lambda g, k, t="linkage": {"graph": g, "k": k, "leaves": 1000, "tree": t}
ROUND_B = [L("both", 50), L("both-b", 50), L("both-30a", 50), L("near-a", 25), L("near-a", 25, "leiden"), L("near-b", 25), L("near-b", 25, "leiden")]
PAIRS = [(L("both", 50), L("both-b", 50)), (L("both-30a", 50), L("both-b", 50)),
         (L("near-a", 25), L("near-b", 25)), (L("near-a", 25, "leiden"), L("near-b", 25, "leiden"))]


@app.function(image=image, volumes={VOL: vol}, memory=8_192, timeout=900)
def compare(build: str, pairs: list, sample: str) -> list:
    """Each pair's kept trees side by side: metrics.stability on their leaves and the person's cut."""
    import sys
    import numpy as np
    sys.path.insert(0, "/app/scenes2")
    from keys import key
    from metrics import stability
    vol.reload(); out = []
    for a, b in pairs:
        ta, tb = (np.load(f"{VOL}/scenes2/runs/{build}/{key(c, sample)}/tree.npz") for c in (a, b))
        ra, rb = (json.load(open(f"{VOL}/scenes2/runs/{build}/{key(c, sample)}/result.json")) for c in (a, b))
        out.append({"a": a, "b": b, **stability(ta["parent"], ta["leaf"], ra["person"]["nodes"], tb["parent"], tb["leaf"], rb["person"]["nodes"])})
    return out


@app.local_entrypoint()
def round_b(build: str, line: float, sample: str = "b"):
    go("B", ROUND_B, build, sample, line)
    st = compare.remote(build, PAIRS, sample)
    (HERE / "rounds" / "B-stability.json").write_text(json.dumps(st, indent=1))
    for r in st: print(json.dumps(r), flush=True)


@app.function(image=image, volumes={VOL: vol, "/keep": keep}, cpu=2, memory=(16_384, 49_152), timeout=3600)
def review(build: str, cfg: dict, sample: str, name: str, intrusion: bool = True, size: int = 12) -> tuple:
    """Task 8: a review set of one arm's kept tree, named from the dataset's words and singles parts (the Like index's own reader)."""
    import sys
    import numpy as np
    sys.path[:0] = ["/app/scenes2", "/app/dataset"]
    from keys import key
    from like_index import named
    from reviewset import make
    vol.reload()
    d, r = f"{VOL}/scenes2/data/{build}", f"{VOL}/scenes2/runs/{build}/{key(cfg, sample)}"
    t, res, al = np.load(f"{r}/tree.npz"), json.load(open(f"{r}/result.json")), np.load(f"{d}/albums.npz")
    person = np.load(f"{d}/fans-{sample}.npz")["person"]; ids = al["id"]
    W = named("/keep", "words", "album_id", ids[ids > 0], ("track_id",))
    S = named("/keep", "singles", "track_id", -ids[ids < 0])
    names = {f"a{int(x.album_id)}": x for x in W.itertuples()} | {f"t{int(x.track_id)}": x for x in S.itertuples()}
    names = {k: {"title": x.title, "artist": x.artist, "art": int(x.art_id) if x.art_id == x.art_id and x.art_id else 0,
                 "track": int(x.track_id) if k[0] == "a" and x.track_id == x.track_id and x.track_id else 0}
             for k, x in names.items() if isinstance(x.title, str) and isinstance(x.artist, str)}
    print(f"named {len(names):,} of {len(ids):,}", flush=True)
    return make(name, t["parent"], t["leaf"], person, res["person"]["nodes"], al["buyers"], ids, names, np.random.default_rng(0), intrusion=intrusion, size=size)


@app.function(image=image, volumes={VOL: vol, "/keep": keep}, cpu=2, memory=(16_384, 49_152), timeout=3600)
def describe(build: str, cfg: dict, sample: str, release: str) -> list:
    """The person's nodes of one arm, for naming: size, the person's count, top artists and albums by buyers, and the tags
    and places most over their share of all albums."""
    import sys
    import numpy as np, pandas as pd
    sys.path[:0] = ["/app/scenes2", "/app/dataset"]
    from keys import key
    from like_index import named
    from reviewset import node_of
    vol.reload()
    d, r = f"{VOL}/scenes2/data/{build}", f"{VOL}/scenes2/runs/{build}/{key(cfg, sample)}"
    t, res, al = np.load(f"{r}/tree.npz"), json.load(open(f"{r}/result.json")), np.load(f"{d}/albums.npz")
    person = np.load(f"{d}/fans-{sample}.npz")["person"]; ids = al["id"]; nodes = res["person"]["nodes"]
    at = node_of(t["parent"], t["leaf"], nodes)
    W = named("/keep", "words", "album_id", ids[(ids > 0) & (at >= 0)]).set_index("album_id")
    G = pd.read_parquet(f"/keep/dataset/{release}/tables/tags.parquet", columns=["item_type", "item_id", "tag", "is_loc"])
    G = G[(G.item_type == "a") & G.item_id.notna()].drop_duplicates(["item_id", "tag"]).astype({"item_id": "int64", "is_loc": bool})
    row = pd.Series(np.arange(len(ids)), index=ids); G = G[G.item_id.isin(row.index)]; G["node"] = at[row[G.item_id].to_numpy()]
    tagged = G.item_id.nunique(); base = G.groupby("tag").item_id.nunique() / tagged
    out = []
    for i, x in enumerate(nodes):
        rows = np.flatnonzero(at == i); top = rows[np.argsort(-al["buyers"][rows], kind="stable")]
        alb = [(W.title.get(ids[r]), W.artist.get(ids[r])) for r in top[:400] if ids[r] in W.index]
        art = pd.Series([a for _, a in alb], dtype=object).value_counts().head(15).index.tolist()
        g = G[G.node == i]; n = g.item_id.nunique()
        share = g.groupby("tag").item_id.nunique() / max(n, 1)
        tab = pd.DataFrame({"share": share, "over": share / base[share.index], "loc": g.groupby("tag").is_loc.max()})
        tags = tab[(~tab["loc"]) & (tab.share >= 0.03)].sort_values("over", ascending=False).head(15)
        locs = tab[tab["loc"]].sort_values("share", ascending=False).head(6)
        out.append({"node": int(x), "albums": int(len(rows)), "person": int(np.isin(person, rows).sum()), "artists": art,
                    "albums_top": [f"{a} - {b}" for b, a in alb[:25]],
                    "person_top": [f"{W.artist.get(ids[r])} - {W.title.get(ids[r])}" for r in sorted(set(person.tolist()) & set(rows.tolist()), key=lambda r: -al["buyers"][r])[:15] if ids[r] in W.index],
                    "tags": {k: [round(v.share, 2), round(v.over, 1)] for k, v in tags.iterrows()},
                    "places": {k: round(v.share, 2) for k, v in locs.iterrows()}})
    return out


@app.local_entrypoint()
def describe_set(build: str, graph: str, k: int, leaves: int, tree: str, release: str = "v23", sample: str = "a", cut: int = 10, extra: str = ""):
    cfg = arm_cfg(graph, k, leaves, tree, cut, extra); name = set_name(cfg)
    out = describe.remote(build, cfg, sample, release)
    p = HERE / "review" / "sets" / f"{name}.describe"; p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(out, indent=1)); print(p, [(c["node"], c["albums"], c["person"], c["artists"][:3]) for c in out])


@app.local_entrypoint()
def review_set(build: str, graph: str, k: int, leaves: int, tree: str, sample: str = "a", name: str = "", intrusion: bool = True, cut: int = 10, size: int = 12, extra: str = ""):
    """With <name>.names (node -> label, desc) and <name>.describe beside the set, each screen carries its name, its
    sentence and its tags over their base rate, to be judged by recognition."""
    cfg = arm_cfg(graph, k, leaves, tree, cut, extra); name = name or set_name(cfg)
    S, answer = review.remote(build, cfg, sample, name, intrusion, size)
    out = HERE / "review" / "sets"; out.mkdir(parents=True, exist_ok=True)
    about = json.loads((out / f"{name}.names").read_text()) if (out / f"{name}.names").exists() else {}
    tags = {str(c["node"]): c["tags"] for c in json.loads((out / f"{name}.describe").read_text())} if (out / f"{name}.describe").exists() else {}
    for n in S["nodes"]:
        x = n["id"][1:]
        if x in about: n["label"], n["desc"] = about[x]["label"], about[x]["desc"]
        if x in tags: n["tags"] = [f"{t} {v[1]:g}x" for t, v in list(tags[x].items())[:6]]
    (out / f"{name}.json").write_text(json.dumps(S, indent=1)); (out / f"{name}.key").write_text(json.dumps(answer, indent=1))
    print(name, len(S["nodes"]), "screens,", sum(len(n["items"]) for n in S["nodes"]), "albums; about", S["minutes"], "minutes")


# A cut of 10 is the default and stays out of the arm's config, so Round A's keys and kept results stand.
# `extra`: the two-stage settings as JSON, e.g. '{"sub": 100, "split": "share", "share": 0.3}' (arm.py).
arm_cfg = lambda graph, k, leaves, tree, cut=10, extra="": {"graph": graph, "k": k, "leaves": leaves, "tree": tree, **({"cut": cut} if cut != 10 else {}), **json.loads(extra or "{}")}
set_name = lambda c: f"{c['graph']}{c['k']}-{c['leaves']}-{c['tree']}" + (f"-c{c['cut']}" if "cut" in c else "") + \
    (f"-s{c['sub']}" if "sub" in c else "") + (f"-{c['split']}{round(100 * c.get('share', 0.3))}" if "split" in c else "")


@app.local_entrypoint()
def some(build: str, arms: str, samples: str = "a", extra: str = ""):
    """Named arms now, each on each sample: --arms "both:50:1000:linkage:20,near-a:25:1000:linkage:20" --samples a,b."""
    cs = [arm_cfg(*(p if i in (0, 3) else int(p) for i, p in enumerate(a.split(":"))), extra=extra) for a in arms.split(",")]
    jobs = [(c, s) for c in cs for s in samples.split(",")]
    for (c, s), r in zip(jobs, arm.starmap([(c, build, s) for c, s in jobs], return_exceptions=True)):
        print(json.dumps({"cfg": c, "sample": s, **({"lift": round(r["lift"], 3), "cut": r["cut_size"], "person": r["person"]["counts"], "kill": r["kill"], "sub_leaves": r.get("sub_leaves")} if isinstance(r, dict) else {"failed": repr(r)[:200]})}), flush=True)


@app.function(image=image, volumes={VOL: vol}, memory=8_192, timeout=900)
def branches(build: str, cfg: dict, sample: str, depth: int = 3) -> list:
    """How the tree branches under the person's cut: for each node, its children with the person's count and size, `depth` levels down."""
    import sys
    import numpy as np
    sys.path.insert(0, "/app/scenes2")
    from keys import key
    from cut import Tree
    vol.reload()
    d, r = f"{VOL}/scenes2/data/{build}", f"{VOL}/scenes2/runs/{build}/{key(cfg, sample)}"
    t, res = np.load(f"{r}/tree.npz"), json.load(open(f"{r}/result.json"))
    leaf = t["leaf"]; T = Tree(t["parent"], np.bincount(leaf[leaf >= 0], minlength=int(leaf.max()) + 1))
    person = np.load(f"{d}/fans-{sample}.npz")["person"]; on = leaf[person]; c = T.totals(np.bincount(on[on >= 0], minlength=T.L))
    size = T.totals(np.bincount(leaf[leaf >= 0], minlength=T.L))
    def walk(n, k):
        ch = sorted(T.children.get(n, []), key=lambda x: -c[x])
        return {"node": int(n), "mine": int(c[n]), "size": int(size[n]), "children": len(ch),
                "top": [walk(x, k - 1) if k > 1 else {"node": int(x), "mine": int(c[x]), "size": int(size[x])} for x in ch[:4] if c[x] > 0]}
    return [walk(n, depth) for n in res["person"]["nodes"]] + [{"top_level": len(T.top), "top_with_mine": int(sum(c[x] > 0 for x in T.top))}]


@app.local_entrypoint()
def show_branches(build: str, graph: str, k: int, leaves: int, tree: str, sample: str = "a"):
    for x in branches.remote(build, arm_cfg(graph, k, leaves, tree), sample): print(json.dumps(x))


@app.local_entrypoint()
def first(build: str, sample: str = "a"):
    """One arm, read back whole before a round is launched (QUEUE task 7)."""
    print(json.dumps(arm.remote(ROUND_A[0], build, sample), indent=1))


@app.function(image=image, volumes={VOL: vol, "/keep": keep}, cpu=4, memory=(32_768, 98_304), timeout=3 * 3600)
def atlas_dump(build: str, cfg: dict, release: str, least: int = 3) -> dict:
    """Every node worth a name, summarised (atlas.py): each leaf, and any node at least `least` fans' cuts land on (both
    samples and the person, cut by the arm's own rule). Kept on the volume under scenes2/names/<key>.dump.json."""
    import sys
    import numpy as np, pandas as pd
    sys.path[:0] = ["/app/scenes2", "/app/dataset"]
    from keys import key
    from like_index import named
    from cut import Tree, cut_share
    from atlas import under, summarise
    vol.reload()
    k = key(cfg, "a"); d, r = f"{VOL}/scenes2/data/{build}", f"{VOL}/scenes2/runs/{build}/{k}"
    t = np.load(f"{r}/tree.npz"); parent, leaf = t["parent"], t["leaf"]; F = int(leaf.max()) + 1
    al = np.load(f"{d}/albums.npz"); ids = al["id"]
    T = Tree(parent, np.bincount(leaf[leaf >= 0], minlength=F))
    on = lambda rows: leaf[rows][leaf[rows] >= 0]
    fans = np.zeros(len(parent), np.int64); mine = set()
    for s in ("a", "b"):
        z = np.load(f"{d}/fans-{s}.npz")
        for i in range(len(z["hist_ptr"]) - 1):
            h = on(np.concatenate([z["hist"][z["hist_ptr"][i]:z["hist_ptr"][i + 1]], z["fut"][z["fut_ptr"][i]:z["fut_ptr"][i + 1]]]))
            if len(h): fans[cut_share(T, np.bincount(h, minlength=F), k=cfg.get("cut", 10), share=cfg.get("share", 0.3))] += 1
        if s == "a": mine = set(cut_share(T, np.bincount(on(z["person"]), minlength=F), k=cfg.get("cut", 10), share=cfg.get("share", 0.3)))
    coarse = sorted(set((parent[:F]).tolist()))
    pick = sorted(set(coarse) | set(np.flatnonzero(fans >= least).tolist()) | mine)
    level = lambda n: "sub" if n < F else "leaf" if n in set(coarse) else "upper"
    print(f"{len(pick):,} nodes: " + ", ".join(f"{lv} {sum(level(n) == lv for n in pick):,}" for lv in ("sub", "leaf", "upper")), flush=True)
    W = named("/keep", "words", "album_id", ids[ids > 0]).set_index("album_id")
    S = named("/keep", "singles", "track_id", -ids[ids < 0]).set_index("track_id")
    artist = np.array([(W.artist.get(x) if x > 0 else S.artist.get(-x)) or "" for x in ids], dtype=object)
    title = np.array([(W.title.get(x) if x > 0 else S.title.get(-x)) or "" for x in ids], dtype=object)
    G = pd.read_parquet(f"/keep/dataset/{release}/tables/tags.parquet", columns=["item_type", "item_id", "tag", "is_loc"])
    G = G[(G.item_type == "a") & G.item_id.notna()].drop_duplicates(["item_id", "tag"])
    row = pd.Series(np.arange(len(ids)), index=ids); G = G[G.item_id.astype("int64").isin(row.index)]
    tags = list(zip(row[G.item_id.astype("int64")].to_numpy().tolist(), G.tag.astype(str).tolist(), G.is_loc.astype(bool).tolist()))
    out = summarise(under(parent, F), leaf, al["buyers"], artist, title, tags, top=10, albums=6, nodes=pick)
    for n in pick: out[n].update({"level": level(n), "parent": int(parent[n]), "fans": int(fans[n]), "person": n in mine})
    import os
    os.makedirs(f"{VOL}/scenes2/names", exist_ok=True)
    json.dump({str(n): v for n, v in out.items()}, open(f"{VOL}/scenes2/names/{k}.dump.json", "w")); vol.commit()
    return {"key": k, "F": F, "nodes": {str(n): v for n, v in out.items()}}


@app.local_entrypoint()
def dump_atlas(build: str, graph: str, k: int, leaves: int, tree: str, release: str = "v23", cut: int = 10, extra: str = "", least: int = 3):
    r = atlas_dump.remote(build, arm_cfg(graph, k, leaves, tree, cut, extra), release, least)
    p = HERE / "review" / "sets" / f"atlas-{r['key']}.dump.json"; p.write_text(json.dumps(r["nodes"]))
    lv = [v["level"] for v in r["nodes"].values()]
    print(p, len(lv), {x: lv.count(x) for x in set(lv)})


# Spec 031 task 1: the frozen atlas into the work bucket, where the night's _scenes2() brings it from (never a volume
# mount in production). Again only when the names file is replaced, under a new version. The pointer goes last.
pub = modal.Image.debian_slim(python_version="3.12").pip_install("boto3")
WORK = modal.Secret.from_name("bandpass-work", required_keys=["BANDPASS_R2_ENDPOINT", "BANDPASS_WORK_ID", "BANDPASS_WORK_PASS"])


@app.function(image=pub, volumes={VOL: vol}, secrets=[WORK], timeout=900)
def publish(build: str, key: str, version: str) -> dict:
    import hashlib, os, time
    import boto3
    e = os.environ
    s3 = boto3.client("s3", endpoint_url=e["BANDPASS_R2_ENDPOINT"], aws_access_key_id=e["BANDPASS_WORK_ID"], aws_secret_access_key=e["BANDPASS_WORK_PASS"], region_name="auto")
    src = {"tree.npz": f"{VOL}/scenes2/runs/{build}/{key}/tree.npz", "albums.npz": f"{VOL}/scenes2/data/{build}/albums.npz", "names.json": f"{VOL}/scenes2/names/{key}.json"}
    files = []
    for name, path in src.items():
        body = open(path, "rb").read(); sha = hashlib.sha256(body).hexdigest()
        s3.put_object(Bucket="bandpass-work", Key=f"models/scenes2/{version}/{name}", Body=body)
        back = s3.get_object(Bucket="bandpass-work", Key=f"models/scenes2/{version}/{name}")["Body"].read()
        assert hashlib.sha256(back).hexdigest() == sha, f"{name} read back differs"
        files.append({"name": name, "size": len(body), "sha256": sha})
    pointer = {"version": version, "built_at": int(time.time() * 1000), "files": files}
    s3.put_object(Bucket="bandpass-work", Key="models/scenes2.json", Body=json.dumps(pointer).encode())
    return json.loads(s3.get_object(Bucket="bandpass-work", Key="models/scenes2.json")["Body"].read())


@app.local_entrypoint()
def publish_atlas(build: str = "v23", key: str = "ee592b54f0f0"):
    print(json.dumps(publish.remote(build, key, f"{build}-{key}"), indent=1))


# The stability round's measurement task (LOG.md "Round B": no arm is stable; the person's decision was to freeze the
# atlas and place weekly, with a warm start every other rebuild). Both experiments compare against the frozen
# `both` atlas's own two-stage tree, built once below (its leaves are already kept from Round B's plain `both` arm).
BOTH_TWOSTAGE = {"graph": "both", "k": 50, "leaves": 1000, "tree": "linkage", "sub": 100, "split": "share"}
BOTHB_TWOSTAGE = {"graph": "both-b", "k": 50, "leaves": 1000, "tree": "linkage", "sub": 100, "split": "share"}


@app.function(image=image, volumes={VOL: vol}, cpu=2, memory=(16_384, 65_536), timeout=3600)
def place_and_measure(build: str, place_graph: str) -> dict:
    """Experiment 1: place the frozen `both` atlas's tree with `place_graph`'s neighbour lists (place.py, the
    person's weekly rule), and measure the placed tree's lift on each sample against the frozen one's own."""
    import sys
    import numpy as np
    sys.path.insert(0, "/app/scenes2")
    from keys import key
    import place
    from metrics import stability
    vol.reload()
    data, run_dir = f"{VOL}/scenes2/data/{build}", f"{VOL}/scenes2/runs/{build}/{key(BOTH_TWOSTAGE, 'a')}"
    tree, res, albums = np.load(f"{run_dir}/tree.npz"), json.load(open(f"{run_dir}/result.json")), np.load(f"{data}/albums.npz")
    nbr = np.load(f"{data}/graph-{place_graph}.npz")["nbr"]
    placed_leaf, moved = place.place(tree["leaf"], nbr)
    out = {"frozen_person": res["person"]["nodes"], "moved": moved, "placed_albums": int((tree["leaf"] >= 0).sum())}
    for s in ("a", "b"):
        fz = dict(np.load(f"{data}/fans-{s}.npz"))
        out[f"placed_{s}"] = place.measure(tree["parent"], placed_leaf, albums["buyers"], fz, k=20, share=0.3)
    out["stability"] = stability(tree["parent"], tree["leaf"], res["person"]["nodes"],
                                  tree["parent"], placed_leaf, out["placed_a"]["person"]["nodes"])
    return out


@app.local_entrypoint()
def freeze_and_place(build: str):
    """Experiment 1 (the stability round): freeze the atlas on `both`, place every album with `both-b`'s own
    neighbour lists, and measure what freezing costs."""
    arm.remote(BOTH_TWOSTAGE, build, "a")                          # built and kept once; a rerun costs one file read
    out = place_and_measure.remote(build, "both-b")
    (HERE / "rounds").mkdir(exist_ok=True)
    (HERE / "rounds" / "freeze-place.json").write_text(json.dumps(out, indent=1))
    print(json.dumps(out, indent=1))


@app.function(image=image, volumes={VOL: vol}, cpu=2, memory=(16_384, 65_536), timeout=3 * 3600, retries=1)
def warm_two_stage(build: str) -> dict:
    """Experiment 2: both-b's two-stage tree, with its leaves step warm-started from the frozen `both` atlas's own
    (cold) leaves (warm.py) instead of from scratch, measured and compared to the frozen atlas the same way. The
    warm Leiden call runs in a child process, as `arm`'s own does above: held in this one, it starves Modal's
    heartbeat (it did, 2026-12-05, killing the first attempt)."""
    import os, subprocess, sys, tempfile
    import numpy as np
    sys.path.insert(0, "/app/scenes2")
    from keys import key, leaves_key
    import place
    from metrics import stability
    vol.reload()
    data, out = f"{VOL}/scenes2/data/{build}", f"{VOL}/scenes2/runs/{build}"
    initial = np.load(f"{out}/leaves/{leaves_key(BOTH_TWOSTAGE)}/leaf.npy")
    d = tempfile.mkdtemp(); ipath = os.path.join(d, "initial.npy"); np.save(ipath, initial)
    subprocess.run([sys.executable, "/app/scenes2/warm.py", json.dumps(BOTHB_TWOSTAGE), data, d, ipath], check=True)
    tree = np.load(os.path.join(d, "tree.npz")); unplaced = json.load(open(os.path.join(d, "result.json")))["unplaced"]
    albums = np.load(f"{data}/albums.npz")
    res = {"unplaced": unplaced}
    for s in ("a", "b"):
        fz = dict(np.load(f"{data}/fans-{s}.npz"))
        res[f"warm_{s}"] = place.measure(tree["parent"], tree["leaf"], albums["buyers"], fz, k=20, share=0.3)
    frozen_dir = f"{out}/{key(BOTH_TWOSTAGE, 'a')}"
    ftree, fres = np.load(f"{frozen_dir}/tree.npz"), json.load(open(f"{frozen_dir}/result.json"))
    res["stability"] = stability(ftree["parent"], ftree["leaf"], fres["person"]["nodes"],
                                  tree["parent"], tree["leaf"], res["warm_a"]["person"]["nodes"])
    return res


@app.local_entrypoint()
def warm_start(build: str):
    """Experiment 2 (the stability round): both-b's leaves warm-started from the frozen `both` atlas's, measured
    and compared to Round B's cold numbers (LOG.md)."""
    arm.remote(BOTH_TWOSTAGE, build, "a")                          # the frozen atlas this compares against; idempotent
    out = warm_two_stage.remote(build)
    (HERE / "rounds").mkdir(exist_ok=True)
    (HERE / "rounds" / "warm-start.json").write_text(json.dumps(out, indent=1))
    print(json.dumps(out, indent=1))
