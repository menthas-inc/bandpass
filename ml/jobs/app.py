"""The jobs on Modal (spec 022 slice B). Sizes, clocks, the volume and the keys are here and nowhere else; what runs is night.py
and train.py, which know nothing of Modal. From the repo root:

    modal deploy ml/jobs/app.py                                         both, on their clocks (JOBS_NIGHT=0 or JOBS_TRAIN=0 leaves one's out)
    modal run ml/jobs/app.py --job night --memory 65536 --cpu 8         one run by hand, at another size
"""
import os
import sys
from pathlib import Path

import modal

app = modal.App("bandpass-jobs")
ROOT = Path(__file__).resolve().parent.parent.parent if modal.is_local() else Path("/app")
# The jobs' own image, the server's packages to the version until slice D moved them here (AC-11). What goes up is .dockerignore's to say.
image = modal.Image.from_dockerfile(ROOT / "ml/jobs/Dockerfile", context_dir=ROOT).workdir("/app")
keep = modal.Volume.from_name("bandpass-keep", version=2, create_if_missing=True)
# Read on the archive's copy; read and write on the jobs' own buckets. Nothing of the server's.
keys = [modal.Secret.from_name("bandpass-archive-read", required_keys=["BANDPASS_R2_ENDPOINT", "BANDPASS_ARCHIVE_ID", "BANDPASS_ARCHIVE_PASS"]),
        modal.Secret.from_name("bandpass-work", required_keys=["BANDPASS_R2_ENDPOINT", "BANDPASS_WORK_ID", "BANDPASS_WORK_PASS"])]
BOTH = dict(image=image, volumes={"/keep": keep}, timeout=6 * 3600, retries=1, max_containers=1)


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


@app.function(cpu=(4, 16), memory=(16_384, 32_768), schedule=clock("TRAIN", "30 11 * * 0"), secrets=keys[1:], **BOTH)        # reads no archive
def train(): run("train")


@app.local_entrypoint()
def main(job: str, memory: int = 0, cpu: float = 0):
    f = {"night": night, "train": train}.get(job) or sys.exit("--job night or --job train")
    size = {k: v for k, v in (("memory", memory), ("cpu", cpu)) if v}
    (f.with_options(**size) if size else f).remote()
