"""The scenes round on Modal (task 5; PLAN.md phase 1). The data is task 4's, built once onto the research Volume under
scenes2/data/<build>/; every arm reads it and keeps its result under scenes2/runs/<build>/, so an arm a container lost is
run again from its kept leaves at most, and an arm already done costs one file read.

    uvx modal run ml/research/scenes2/app.py::round_a --build <b> --line <$>          Round A, the 30 arms, sample a
    uvx modal run ml/research/scenes2/app.py::again --build <b> --keep rounds/A.json --sample b --line <$>    the next round on the kept arms

The round's results go to rounds/<name>.json beside this file. Watch it: `python3 ml/research/watch.py <app id> <cap $>`."""
import json
from pathlib import Path

import modal

HERE = Path(__file__).resolve().parent
VOL = "/vol"
vol = modal.Volume.from_name("bandpass-research", create_if_missing=True)
app = modal.App("bandpass-scenes2")
# The versions the unit tests ran under (LOG.md, task 3).
image = (modal.Image.debian_slim(python_version="3.12")
         .pip_install("numpy==2.5.4", "scipy==1.18.1", "igraph==1.0.0", "leidenalg==0.12.0")
         .env({"PYTHONUNBUFFERED": "1"})
         .add_local_dir(HERE, "/app/scenes2", ignore=["__pycache__", "rounds", "test_*.py", "*.md"]))

GRAPHS = [("co", 25), ("co", 50), ("near-a", 25), ("near-a", 100), ("both", 50)]
ROUND_A = [{"graph": g, "k": k, "leaves": n, "tree": t} for g, k in GRAPHS for n in (1000, 3000, 10_000) for t in ("leiden", "linkage")]


# An arm is short and keeps what it makes: a container taken back starts it again, twice at most.
@app.function(image=image, volumes={VOL: vol}, cpu=4, memory=(16_384, 65_536), timeout=2 * 3600, retries=2, max_containers=8)
def arm(cfg: dict, build: str, sample: str) -> dict:
    import sys
    sys.path.insert(0, "/app/scenes2")
    import arm as a
    vol.reload()
    try: return a.run(cfg, f"{VOL}/scenes2/data/{build}", f"{VOL}/scenes2/runs/{build}", sample=sample)
    finally: vol.commit()


def run_many(arms: list, build: str, sample: str) -> list:
    """The first arm of each set of leaves alone, then the rest, so no two containers make the same leaves."""
    import sys
    sys.path.insert(0, str(HERE))
    from arm import leaves_key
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
def first(build: str, sample: str = "a"):
    """One arm, read back whole before a round is launched (QUEUE task 7)."""
    print(json.dumps(arm.remote(ROUND_A[0], build, sample), indent=1))
