"""The jobs on Modal (spec 022 slice B). Sizes, clocks, the volume and the keys are here and nowhere else; what runs is night.py
and train.py, which know nothing of Modal. From the repo root:

    modal deploy ml/jobs/app.py                                         both, on their clocks (JOBS_NIGHT=0 or JOBS_TRAIN=0 leaves one's out)
    modal run ml/jobs/app.py --job night --memory 65536 --cpu 8         one run by hand, at another size
    modal run ml/jobs/app.py --job cg                                   the week's candidate model by hand (spec 025)
    modal run ml/jobs/app.py --job picks                                the week's picks file by hand (spec 036): the model cg.json names, the newest release
    modal run ml/jobs/app.py --job dates                                the days the ranker's training will ask a model for
    modal run --detach ml/jobs/app.py --job cg --as-of 2026-09-13,2026-08-16     models of earlier days, for those days' tables
"""
import os
import sys
from pathlib import Path

import modal

app = modal.App("bandpass-jobs")
ROOT = Path(__file__).resolve().parent.parent.parent if modal.is_local() else Path("/app")
# The jobs' own image, the server's packages to the version until slice D moved them here (AC-11). What goes up is .dockerignore's to say.
image = modal.Image.from_dockerfile(ROOT / "ml/jobs/Dockerfile", context_dir=ROOT).workdir("/app")
# Spec 025 slice 3: which path the night and the training are on is a setting at a deploy, as a schedule's being off is.
#   JOBS_RECS=2 modal deploy ml/jobs/app.py      the new ranker's path (ml/local/recs2.py); unset, the night as it was
#   JOBS_RANKER=base                             with it: the week's ranker without the candidate model (the way back, AC-15)
#   JOBS_TRACKS=1                                with it: a track sold on its own may be in a list (slice 4: both devices first)
#   JOBS_PLACE=1                                 a run by hand places the scenes atlas whatever the day (031); never at a deploy
RECS2 = os.environ.get("JOBS_RECS") == "2"
SETTINGS = {k: os.environ[j] for j, k in (("JOBS_RECS", "BANDPASS_RECS"), ("JOBS_RANKER", "BANDPASS_RANKER"), ("JOBS_TRACKS", "LIST_TRACKS"), ("JOBS_PLACE", "PLACE")) if os.environ.get(j)}
if SETTINGS: image = image.env(SETTINGS)
keep = modal.Volume.from_name("bandpass-keep", version=2, create_if_missing=True)
# Read on the archive's copy; read and write on the jobs' own buckets. Nothing of the server's.
keys = [modal.Secret.from_name("bandpass-archive-read", required_keys=["BANDPASS_R2_ENDPOINT", "BANDPASS_ARCHIVE_ID", "BANDPASS_ARCHIVE_PASS"]),
        modal.Secret.from_name("bandpass-work", required_keys=["BANDPASS_R2_ENDPOINT", "BANDPASS_WORK_ID", "BANDPASS_WORK_PASS"])]
BOTH = dict(image=image, volumes={"/keep": keep}, timeout=6 * 3600, retries=1, max_containers=1)
# Spec 025: the weekly training of the candidate model. Its own image (torch with CUDA); the night's stays CPU.
gpu_image = modal.Image.from_dockerfile(ROOT / "ml/jobs/Dockerfile.gpu", context_dir=ROOT).workdir("/app")


def clock(job: str, cron: str):
    """A schedule cannot be paused on Modal: one that is off is not declared, at a deploy with JOBS_<JOB>=0."""
    return None if os.environ.get(f"JOBS_{job}") == "0" else modal.Cron(cron)


def run(job: str):
    sys.path.insert(0, "/app/ml/jobs")
    import night as n
    keep.reload()
    if job == "night": made = n.from_env(job=n.Night, commit=keep.commit)
    else:
        import train as t
        made = n.from_env(job=t.Train, commit=keep.commit)
    if made.run(): raise RuntimeError(f"{job} exit 1")


# (asked for, at most): cores, and MiB. The build's peak was 15.1 GB at 300 thousand fans (2026-11-25), about 16 MB more per thousand.
@app.function(cpu=(2, 16), memory=(16_384, 32_768), schedule=clock("NIGHT", "0 9 * * *"), secrets=keys, **BOTH)
def night(): run("night")


# On the new ranker's path the training makes a table of 12,000 fans and fits 87 million rows twice: the research's sizes for those
# (LOG r7: a fit took 35 minutes at eight cores). The first training makes five tables and the gate's: hours, hence its limit.
# Not preemptible (2026-12-13): a table with the five sources is 88 minutes and is lost whole when its container is taken back;
# three were in four hours, and one table of six was made.
TRAIN = dict(cpu=(8, 16), memory=(32_768, 131_072), timeout=10 * 3600, nonpreemptible=True) if RECS2 else dict(cpu=(4, 16), memory=(16_384, 32_768))


@app.function(schedule=clock("TRAIN", "30 11 * * 0"), secrets=keys[1:], **{**BOTH, **TRAIN})        # reads no archive
def train(): run("train")


# Spec 025: the week's candidate model, Sundays after the ranker's training (the two are independent until 025's slice 3). On a T4:
# about 70 minutes for 40 epochs. It reads the release off the volume and holds the jobs' own bucket's key and no other.
# A GPU function cannot be made non-preemptible on Modal: one that is replaced starts again, cg.weekly skips the steps whose
# files are on the volume, and the training goes on from the checkpoint it keeps every four epochs (about six minutes), so a
# container taken back costs minutes, not the hour (2026-12-03: one of seven trainings was, 37 minutes in). A run that
# keeps starting stops itself (cg.MAX_STARTS). The limit is per start: three trainings of an hour and their steps.
# Saturdays: the week's model, then a model as of each of the two days the ranker's Sunday training will newly ask for and no
# kept week covers (cg.dates), three trainings at most. `as_of`: one such model by hand. Three containers at most, for a backfill.
@app.function(image=gpu_image, gpu="T4", cpu=4, memory=(16_384, 65_536), volumes={"/keep": keep}, timeout=5 * 3600, retries=1, max_containers=3,
              schedule=clock("CG", "0 13 * * 6"), secrets=keys[1:])
def cg(as_of: str = ""):
    sys.path.insert(0, "/app/ml/jobs")
    import cg as c, night as n
    keep.reload()
    e = os.environ
    work = n.Bucket("bandpass-work", "/app", e["BANDPASS_R2_ENDPOINT"], e["BANDPASS_WORK_ID"], e["BANDPASS_WORK_PASS"])
    if c.weekly(work, "/keep", commit=keep.commit, as_of=as_of or None): raise RuntimeError("cg exit 1")


# Spec 036: the week's picks file, by hand. The cg function makes it each Saturday as a process of its own, after near (cg.run_picks); this is the
# same function on the model models/cg.json names and the newest release on the volume. It writes the file, then its pointer (models/picks.json), and nothing else.
@app.function(image=gpu_image, gpu="T4", cpu=4, memory=(16_384, 61_440), volumes={"/keep": keep}, timeout=2 * 3600, max_containers=1, secrets=keys[1:])
def picks():
    sys.path.insert(0, "/app/ml/jobs")
    import night as n, picks as p
    keep.reload()
    e = os.environ
    work = n.Bucket("bandpass-work", "/app", e["BANDPASS_R2_ENDPOINT"], e["BANDPASS_WORK_ID"], e["BANDPASS_WORK_PASS"])
    if p.run(work, "/keep", workers=4): raise RuntimeError("picks exit 1")


@app.function(image=image, cpu=2, memory=(16_384, 32_768), volumes={"/keep": keep}, timeout=1800)
def dates():
    """The ranker's calendar on the newest release: its gate and its five cutoffs (cg.dates). Reads the volume; holds no key."""
    sys.path.insert(0, "/app/ml/jobs")
    import cg as c
    keep.reload()
    d = c.dates("/keep"); print(d); return d


@app.local_entrypoint()
def main(job: str, memory: int = 0, cpu: float = 0, as_of: str = ""):
    import re
    if job == "cg" and as_of:
        days = as_of.split(",")
        if not all(re.fullmatch(r"\d{4}-\d{2}-\d{2}", d) for d in days): sys.exit("--as-of takes days as 2026-09-13, comma-separated")
        for d in days: cg.spawn(d)
        return
    if job == "dates": return dates.remote()
    f = {"night": night, "train": train, "cg": cg, "picks": picks}.get(job) or sys.exit("--job night, --job train, --job cg, --job picks or --job dates")
    size = {k: v for k, v in (("memory", memory), ("cpu", cpu)) if v}
    (f.with_options(**size) if size else f).remote()
