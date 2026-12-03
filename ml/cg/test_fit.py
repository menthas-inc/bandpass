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


def test_a_training_whose_container_is_taken_back_goes_on_from_its_last_kept_epoch():
    """Modal can take a container back at any time and starts the function again (a GPU function cannot opt out). A training
    keeps a checkpoint every `keep_every` epochs and says so through `kept` (the volume's commit); started again in the same
    folder it goes on from there, ends on the same step as one never stopped, and leaves no checkpoint behind."""
    from safetensors.torch import load_file
    C = world(); cat = D.Catalog(C, T); fans = D.Fans(C, cat); per = len(fans) // 16
    cfg = {"epochs": 6, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 8, "log_every": 2, "workers": 0, "keep_every": 2}
    with tempfile.TemporaryDirectory() as d:
        kept, seen = [], []
        was = R.CG.on_train_epoch_start
        def taken_back(self):
            seen.append(self.current_epoch)
            if self.current_epoch == 5: raise RuntimeError("taken back")
        R.CG.on_train_epoch_start = taken_back
        try:
            try: R.fit(cfg, cat, fans, None, d, accelerator="cpu", kept=lambda: kept.append(sorted(os.listdir(os.path.join(d, "resume")))))
            except RuntimeError as e: assert str(e) == "taken back"
            else: raise AssertionError("the first run was not stopped")
        finally: R.CG.on_train_epoch_start = was
        assert kept == [["last.ckpt"], ["last.ckpt"]], kept                  # after epochs 2 and 4: one file, written over
        assert not os.path.exists(os.path.join(d, "weights.safetensors"))
        seen.clear(); R.CG.on_train_epoch_start = lambda self: seen.append(self.current_epoch)
        try: card = R.fit(cfg, cat, fans, None, d, accelerator="cpu")
        finally: R.CG.on_train_epoch_start = was
        assert seen == [4, 5], seen                                         # epochs 0 to 3 were not trained again
        assert (card["steps"], card["resumed_at"]) == (6 * per, 4 * per), card
        assert sorted(os.listdir(d)) == ["card.json", "csv", "weights.safetensors"], os.listdir(d)
        w = load_file(os.path.join(d, "weights.safetensors")); assert all(np.isfinite(v.numpy()).all() for v in w.values())
    with tempfile.TemporaryDirectory() as d:                                # a run never stopped says so, and a run told to keep nothing keeps nothing
        assert R.fit({**cfg, "epochs": 2}, cat, fans, None, d, accelerator="cpu")["resumed_at"] is None
        calls = []; R.fit({**cfg, "epochs": 2, "keep_every": 0}, cat, fans, None, os.path.join(d, "none"), accelerator="cpu", kept=lambda: calls.append(1)); assert not calls


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn(); print("ok", name)
