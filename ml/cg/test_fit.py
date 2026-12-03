"""The candidate model's training as the night runs it (spec 025): `python ml/cg/test_fit.py` (torch, lightning, safetensors, numpy, pandas).
No benchmark is on the path here: a run that reached for it would fail to import it."""
import json, os, sys, tempfile, warnings
import numpy as np, pandas as pd

warnings.filterwarnings("ignore")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import data as D, run as R  # noqa: E402

DAY = D.DAY
T = 2_000 * DAY


def world(seed=0):
    rng = np.random.default_rng(seed); rows = []
    for f in range(1, 41):
        for w in range(6):
            for a in rng.choice(12, 2, replace=False):
                rows.append((f, 100 + (f % 2) * 12 + a, (f % 2) * 10 + a % 3, T + (w - 6) * 7 * DAY + rng.integers(0, 3_600_000)))
    C = pd.DataFrame([{"fan_id": f, "album": a, "band_id": float(b), "label_id": np.nan, "t": t} for f, a, b, t in rows])
    return C.sort_values("t").drop_duplicates(["fan_id", "album"])


def test_a_training_with_no_validation_keeps_its_last_step_as_numbers_and_needs_no_benchmark():
    from safetensors.torch import load_file
    C = world(); cat = D.Catalog(C, T); fans = D.Fans(C, cat)
    cfg = {"epochs": 2, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 8, "log_every": 2, "workers": 0}
    with tempfile.TemporaryDirectory() as d:
        card = R.fit(cfg, cat, fans, None, d, accelerator="cpu")
        assert "bench" not in sys.modules                                   # never reached for
        assert sorted(os.listdir(d)) == ["card.json", "csv", "weights.safetensors"], os.listdir(d)   # the weights, the card, the loss by step; no checkpoint, no pickle
        w = load_file(os.path.join(d, "weights.safetensors"))
        assert w and all(np.isfinite(v.numpy()).all() for v in w.values())
        assert card["last_saved"] and card["steps"] == 2 * (len(fans) // 16) and json.load(open(os.path.join(d, "card.json")))["steps"] == card["steps"]
        L = R.lists(card["config"], cat, fans, os.path.join(d, "weights.safetensors"), k=3)
        assert set(L.fan) == set(fans.fans.tolist()) and (L.groupby("fan").cg_top.max() == 3).all()


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn(); print("ok", name)
