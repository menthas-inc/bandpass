# The jobs

The night and the training as containers on Modal (spec 022, `docs/specs/022-jobs-off-the-server/`). The server writes an ask, a job reads it, works from the copy of the archive in R2, and puts what it made in the jobs' bucket. The server takes back only what it asked for.

| File | What |
| --- | --- |
| `app.py` | Modal only: image, sizes, clocks, volume, keys |
| `night.py`, `train.py` | The two runs, with no Modal in them |
| `parity.py` | What a night made as counts and hashes; `server/compare.mjs` compares two |

## Commands (from the repo root)

- Both, on their clocks: `modal deploy ml/jobs/app.py`. To leave one's clock out: `JOBS_NIGHT=0` or `JOBS_TRAIN=0` before it. A clock cannot be paused, only left out at a deploy.
- One by hand, at another size: `modal run ml/jobs/app.py --job night --memory 65536 --cpu 8`. It needs an ask less than two hours old (six for the training), or it prints `no ask` and ends.
- Tests: `python3 ml/jobs/test_night.py`, `test_train.py`, `test_pins.py` on the host (they need Node); `ml/bin/py jobs/test_parity.py` in the research image.

## Keys (values only ever typed by the owner)

Two Modal secrets, each with `BANDPASS_R2_ENDPOINT`: `bandpass-archive-read` (`BANDPASS_ARCHIVE_ID`, `BANDPASS_ARCHIVE_PASS`: object read on `bandpass-archive`) and `bandpass-work` (`BANDPASS_WORK_ID`, `BANDPASS_WORK_PASS`: object read and write on `bandpass-work` and `bandpass-releases`). To replace one: a new R2 token, the secret again, a deploy, then revoke the old token.

## When the lock keeps something that should not be there

The archive's bucket refuses to change or delete anything under `v1/` for 90 days. The account owner, in Cloudflare's R2 settings for `bandpass-archive`: delete the rule `archive-90-days`, delete the one object pair, add the rule again (prefix `v1/`, 90 days), then run `node server/admin.mjs check-bucket` on the server and `node ml/crawler/backlog.mjs check` on the Mac.
