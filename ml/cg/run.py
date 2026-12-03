"""One training run of the candidate model, and everything a run records (PLAN.md phase 2, "What every run records").

The loop, checkpoints, early stopping and the learning-rate schedule are PyTorch Lightning's. A run folder holds:
    csv/metrics.csv     every logged number by step: what the agent reads
    tb/                 the same, plus histograms of gradients and weights: what TensorBoard shows
    ckpt/               the best checkpoint by the forward metric, and the last
    card.json           the configuration, the commit, the release, the cutoff, the seed, the device, the minutes

    python ml/research/v2-models/train/test_run.py       the self-check: a tiny run on CPU, every signal read back
"""
from __future__ import annotations
import json, math, os, sys, time
import numpy as np, torch
import lightning as L
from lightning.pytorch.callbacks import EarlyStopping, LearningRateMonitor, ModelCheckpoint
from lightning.pytorch.loggers import CSVLogger, TensorBoardLogger
from torch.utils.data import DataLoader, Dataset

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE]
import data as D, model as M  # noqa: E402


class _Bench:
    """The research's benchmark (ml/research/v2-models/bench), imported when a run validates and never before: the night and
    the weekly training (spec 025) train and list through this module without it, and their image does not hold it."""
    def __getattr__(self, name):
        import bench
        return getattr(bench, name)


B = _Bench()

DEFAULTS = dict(
    name="e0", seed=0,
    dim=64, depth=0, heads=4, k=1, parts=("id", "band", "label", "genre"), temperature=0.07,
    untied=False, fan_mlp=0, item_mix="sum", tok_mlp=0,               # the topology options (model.Towers; 03-topology-review.md)
    id_drop=0.0,                                                      # the chance an album's own id is hidden in training (model.Towers)
    pool="id",                                                        # the albums a list, a positive and a negative are drawn from: those with an "id" of their own, "all" sold before the cutoff, or (scoring only) the "thin" ones with no id (E5)
    lr_dense=None,                                                    # the layers' learning rate; a tenth of the tables' when not given
    hide="random", context="all", truncate=0.0, max_len=256,          # the label and the input (E1, E4)
    batch=1024, uniform=4096, correction=1.0,                         # in-batch negatives, uniform ones a step, the popularity correction's strength (E2)
    hard="none", hard_n=0,                                            # negatives chosen for the fan: "exposed" or "twostep", how many a row (E2c)
    lr=1e-3, weight_decay=0.0, warmup=500, epochs=30, clip=1.0,       # the schedule (E8)
    keep_every=4,                                                     # epochs between the checkpoints a stopped training goes on from (0: none); the final model's epoch is 93 s on a T4
    val_every=0.25, patience=8,                                       # validations an epoch (R8); validations without a gain before stopping
    avg_tail=0.0,                                                     # the share of the schedule, at its end, whose checks' weights are averaged and listed beside the run's own list (0: off)
    list_from="best",                                                 # the weights a run's list is drawn from: its "best" validation check (every entry to 2026-12-01; chosen on the scored fans) or its "last" step, which is all the night can serve
    log_every=50, hist_every=500, workers=4,
)
MONITOR = "val/recall300"


def pick(a, b) -> dict:
    """What choosing a checkpoint is worth. `a`, `b`: recall at each check on the two halves of the validation fans.
    `gain`: the check that is best on one half, read on the other, minus the last check there (both ways, averaged): what
    a chosen checkpoint brings fans it was not chosen on. `on_itself`: the same read on the half that chose it, which is
    what a leaderboard row scored at its best checkpoint carries."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    return {"gain": float(((b[a.argmax()] - b[-1]) + (a[b.argmax()] - a[-1])) / 2), "on_itself": float(((a.max() - a[-1]) + (b.max() - b[-1])) / 2),
            "checks": len(a), "best_check": [int(a.argmax()), int(b.argmax())]}


def side(fan: int) -> bool:
    """Which of two halves a validation fan is in, for asking what choosing a checkpoint on one half buys on the other."""
    import hashlib
    return int(hashlib.md5(f"pick:{fan}".encode()).hexdigest(), 16) % 2 == 0


class Examples(Dataset):
    """A training example a fan a pass; the hidden cart is drawn anew each time unless `fixed` (the overfit check)."""
    def __init__(self, fans: D.Fans, cfg: dict, fixed: bool = False, hard: D.Hard | None = None):
        self.fans, self.cfg, self.fixed, self.hard = fans, cfg, fixed, hard

    def __len__(self): return len(self.fans)

    def __getitem__(self, i):
        rng = np.random.default_rng(i if self.fixed else int(torch.randint(0, 2**31 - 1, (1,))))
        c = self.cfg
        return D.example(self.fans, i, rng, hide="newest" if self.fixed else c["hide"], context=c["context"], max_len=c["max_len"], truncate=0.0 if self.fixed else c["truncate"],
                         hard=self.hard, hard_kind=c["hard"], hard_n=c["hard_n"], pool=c["pool"])


class Serving(Dataset):
    """Fans as they are met at serving: all they hold before the cutoff, the reference date the cutoff."""
    def __init__(self, fans: D.Fans, T: int, max_len: int):
        self.fans, self.T, self.max_len = fans, T, max_len

    def __len__(self): return len(self.fans)

    def __getitem__(self, i): return D.serving(self.fans, i, self.T, self.max_len)


class CG(L.LightningModule):
    """`cat`: the catalogue as of the cutoff. `val`: {"cases": bench.Cases, "fans": D.Fans of those fans, "base", "controls"}
    for the forward metric, or {"overfit": True} to score the training examples themselves."""
    def __init__(self, cfg: dict, cat: D.Catalog, val: dict):
        super().__init__()
        self.cfg, self.cat, self.val = cfg, cat, val
        self.halves, self.avg, self.avg_n = [], {}, 0         # each check's recall on the two halves; the tail's averaged weights
        self.m = M.Towers(cat.tensors(), cat.sizes, dim=cfg["dim"], depth=cfg["depth"], heads=cfg["heads"], k=cfg["k"], parts=tuple(cfg["parts"]), temperature=cfg["temperature"],
                          untied=cfg["untied"], fan_mlp=cfg["fan_mlp"], item_mix=cfg["item_mix"], tok_mlp=cfg["tok_mlp"], id_drop=cfg["id_drop"])
        every = np.arange(1, len(cat.count))                  # "thin": the albums with no id of their own, for scoring a list of them apart (never trained on: E5e)
        ids = torch.as_tensor({"id": cat.ids, "all": every, "thin": every[np.asarray(cat.id_of)[every] == 0]}[cfg["pool"]])
        p = torch.as_tensor(cat.count[ids], dtype=torch.float); p = p / p.sum()
        # How often a row is expected among a step's negatives: once a batch row whose positive it is, plus its share of the uniform draw.
        # `correction`: 1 is the full correction, 0 none (popular albums are then pushed down for being drawn often).
        logq = torch.full((len(cat.count),), float("nan")); logq[ids] = cfg["correction"] * torch.log(cfg["batch"] * p + cfg["uniform"] / len(ids))
        at = torch.full((len(cat.count),), -1, dtype=torch.long); at[ids] = torch.arange(len(ids))
        for k, v in (("ids", ids), ("logq", logq), ("at", at), ("logpop", torch.log(torch.as_tensor(cat.count[ids], dtype=torch.float)))):
            self.register_buffer(k, v, persistent=False)
        self._seen, self._snap = [], None

    # ---------- training ----------
    def _loss(self, b):
        u = self.m.fans(b["ctx"], b["age"])
        neg = torch.cat([b["pos"], self.ids[torch.randint(len(self.ids), (self.cfg["uniform"],), device=self.device)]])
        logits = self.m.score(u, self.m.items(neg))
        R = len(self.logq)                                    # a negative the fan holds, or hid in the same cart, is not a negative
        own = (torch.arange(len(u), device=self.device)[:, None] * R + torch.cat([b["ctx"], b["hidden"]], 1)).flatten()
        valid = ~torch.isin(torch.arange(len(u), device=self.device)[:, None] * R + neg[None], own)
        mine = neg[None] == b["pos"][:, None]
        pos = logits[torch.arange(len(u)), torch.arange(len(u))]
        logq, ok = self.logq[neg], valid & ~mine
        self._hard = None
        if "hard" in b:                                       # a fan's own negatives sit beside the shared ones, uncorrected: they were not drawn by popularity
            h = b["hard"]
            hl, hv = self.m.rows(u, self.m.items(h)), (h > 0) & (h != b["pos"][:, None])
            self._hard = (hl, hv)
            return M.sampled_softmax(pos, torch.cat([logits, hl], 1), torch.cat([logq, logq.new_zeros(h.shape[1])]), torch.cat([ok, hv], 1)), pos, logits, valid, mine
        return M.sampled_softmax(pos, logits, logq, ok), pos, logits, valid, mine

    def training_step(self, b, _):
        loss, pos, logits, valid, mine = self._loss(b)
        with torch.no_grad():
            beaten = (logits.masked_fill(~(valid & ~mine), float("-inf")) >= pos[:, None]).any(1)
            self.log_dict({"train/loss": loss, "train/temperature": self.m.log_temp.exp(), "train/positive_first": 1 - beaten.float().mean(),
                           "train/owned_negatives": 1 - (valid | mine).float().mean(), "train/context_len": (b["ctx"] > 0).sum(1).float().mean()},
                          batch_size=len(pos))
            if self._hard is not None:                        # how many of the chosen negatives are real, and how often one outranks the hidden album
                hl, hv = self._hard
                self.log_dict({"train/hard_found": hv.float().mean(), "train/hard_above_positive": ((hl >= pos[:, None]) & hv).any(1).float().mean()}, batch_size=len(pos))
        return loss

    def on_before_optimizer_step(self, _):
        """Who gets gradient: the norm of the gradient and of the weights by role, and their histograms for TensorBoard."""
        step = self.global_step + 1                           # Lightning writes a step's logs when (steps done + 1) divides: keep its beat
        if step % self.cfg["log_every"]:
            return
        self._snap = {}
        for name, ps in self.m.groups().items():
            g = torch.sqrt(sum((p.grad.detach() ** 2).sum() for p in ps if p.grad is not None) + 0.0)
            w = torch.sqrt(sum((p.detach() ** 2).sum() for p in ps))
            self.log_dict({f"grad/{name}": g, f"weight/{name}": w})
            self._snap[name] = [self._sample(p).clone() for p in ps]
            if self.cfg["hist_every"] and step % self.cfg["hist_every"] == 0:
                tb = self.loggers[0].experiment
                tb.add_histogram(f"weights/{name}", torch.cat([self._sample(p).flatten() for p in ps]), step)
                gs = [self._sample(p.grad).flatten() for p in ps if p.grad is not None]
                if gs: tb.add_histogram(f"gradients/{name}", torch.cat(gs), step)

    @staticmethod
    def _sample(p):
        """A table's first 4,096 rows stand for it: cloning a whole id table every few steps would cost more than the step."""
        return p.detach()[:4096] if p.dim() == 2 and p.shape[0] > 4096 else p.detach()

    def on_train_batch_end(self, *_):
        """How far one step moved each role's weights, relative to their size: the learning rate as the weights feel it."""
        if self._snap is None:
            return
        for name, ps in self.m.groups().items():
            old = self._snap[name]
            d = torch.sqrt(sum(((self._sample(p) - o) ** 2).sum() for p, o in zip(ps, old)))
            self.log(f"update/{name}", d / torch.sqrt(sum((o ** 2).sum() for o in old)).clamp(min=1e-12))
        self._snap = None

    def on_save_checkpoint(self, ck):                         # what a training that goes on needs and the weights do not hold
        ck["tail"] = {"halves": [[float(a), float(b)] for a, b in self.halves], "avg": self.avg, "avg_n": int(self.avg_n)}   # plain numbers and tensors: the checkpoint is read back as data, not as code

    def on_load_checkpoint(self, ck):
        t = ck.get("tail")
        if t: self.halves, self.avg, self.avg_n = [tuple(h) for h in t["halves"]], dict(t["avg"]), int(t["avg_n"])

    def configure_optimizers(self):
        c = self.cfg
        dense = self.m.dense(); mine = {id(p) for p in dense}
        groups = [{"params": [p for p in self.parameters() if id(p) not in mine], "lr": c["lr"]}]
        if dense:                                             # layers learn at their own, lower rate; the schedule scales both
            groups.append({"params": dense, "lr": c["lr_dense"] if c["lr_dense"] is not None else c["lr"] / 10})
        opt = torch.optim.AdamW(groups, weight_decay=c["weight_decay"])
        total = max(int(self.trainer.estimated_stepping_batches), c["warmup"] + 1)
        shape = lambda s: (s + 1) / c["warmup"] if s < c["warmup"] else 0.5 * (1 + math.cos(math.pi * min(1.0, (s - c["warmup"]) / (total - c["warmup"]))))
        return {"optimizer": opt, "lr_scheduler": {"scheduler": torch.optim.lr_scheduler.LambdaLR(opt, shape), "interval": "step"}}

    # ---------- validation: the forward metric, and the health of the representation ----------
    def validation_step(self, b, _):
        if "pos" in b:                                        # the overfit check: the training examples, scored as trained
            loss, _, _, _, _ = self._loss(b)
            self.log("val/masked_loss", loss, batch_size=len(b["ctx"]))
        self._seen.append((self.m.fans(b["ctx"], b["age"]), b["ctx"], b.get("pos")))

    def on_validation_epoch_end(self):
        V = self.m.items(self.ids)
        K = self.cfg["k"]
        tops, firsts, cosines, wins = [], [], [], torch.zeros(K)
        for u, ctx, pos in self._seen:
            s = self.m.score(u, V)
            held = self.at[ctx]                               # what the fan holds is never recommended (-1: no id, or padding)
            mine = torch.zeros_like(s).scatter_reduce_(1, held.clamp(min=0), (held >= 0).float(), "amax")
            s = s.masked_fill(mine > 0, float("-inf"))
            best, idx = s.topk(min(300, s.shape[1]), 1)
            rows, real = self.ids[idx].cpu().numpy(), torch.isfinite(best).cpu().numpy()
            tops += [r[k] for r, k in zip(rows, real)]        # in a catalogue smaller than the list, what the fan holds would fill its tail
            if pos is not None:
                firsts.append((s > s.gather(1, self.at[pos][:, None])).sum(1).cpu())
            if K > 1:                                         # do the K vectors differ, and does one of them win everything (R6, I12)
                un = torch.nn.functional.normalize(u, dim=-1)
                cosines.append(((torch.einsum("bkd,bjd->bkj", un, un).sum((1, 2)) - K) / (K * (K - 1))).cpu())
                won = torch.einsum("bkd,bnd->bkn", un, torch.nn.functional.normalize(V[idx], dim=-1)).argmax(1)
                wins += torch.bincount(won.flatten().cpu(), minlength=K)
        self._seen = []
        if firsts:                                            # overfit: where each example's own hidden album landed
            r = torch.cat(firsts)
            out = {MONITOR: (r < 300).float().mean(), "val/hidden_first": (r == 0).float().mean()}
        else:
            cs = self.val["cases"]
            ranked = self.ranked = {int(f): self.cat.albums[t - 1] for f, t in zip(self.val["fans"].fans, tops)}
            m = B.row("val", [(cs, ranked)])["metrics"]
            out = {MONITOR: m["all"]["recall@300"][0], "val/recall100": m["all"]["recall@100"][0], "val/recall300_new_band": m["new_band"]["recall@300"][0],
                   "val/recall300_old_new_band": m["old_new_band"]["recall@300"][0], "val/recall300_own_band": m["own_band"]["recall@300"][0]}
            if "base" in self.val:
                a = B.adds([(cs, self.val["base"], ranked, self.val["controls"])])
                out["val/adds300"], out["val/adds300_low"] = a["adds"][0], a["adds"][1]
            pf = B.per_fan(cs, B.ranks(cs, ranked) < 300)     # recall a fan, then by half: is the best check best for fans it was not chosen on
            a_side = np.array([side(f) for f in pf.index])
            out["val/recall300_a"], out["val/recall300_b"] = 100 * pf[a_side].mean(), 100 * pf[~a_side].mean()
            if self.trainer.state.fn == "fit":
                self.halves.append((out["val/recall300_a"], out["val/recall300_b"]))
                if self.cfg["avg_tail"] and self.trainer.global_step >= (1 - self.cfg["avg_tail"]) * self.trainer.estimated_stepping_batches:
                    self.avg_n += 1                           # a running mean of the tail checks' weights
                    for k, v in self.named_parameters():
                        w = v.detach()
                        self.avg[k] = w.clone() if self.avg_n == 1 else self.avg[k] + (w - self.avg[k]) / self.avg_n
        pick = torch.randperm(len(V), generator=torch.Generator().manual_seed(0))[:20_000].to(V.device)
        v = V[pick]; n = v.norm(dim=1)
        out |= {"health/item_effective_rank": M.effective_rank(v.float().cpu()), "health/item_norm_mean": n.mean(),
                "health/item_norm_by_popularity": torch.corrcoef(torch.stack([n, self.logpop[pick]]))[0, 1]}
        if K > 1:
            out |= {"health/vector_cosine": torch.cat(cosines).mean(), "health/vector_share_max": wins.max() / wins.sum().clamp(min=1)}
        self.log_dict({k: float(v) for k, v in out.items()})


def lists(cfg: dict, cat: D.Catalog, fans: D.Fans, weights: str, want: dict | None = None, k: int = 300):
    """A finished run's weights as a source for the ranker (R1). For each fan: the model's top `k` albums with an id of
    their own, its top `k` thin albums (no id: a list apart, D16), and its score for every album in `want` ({fan: album
    ids}, the ranker's own candidates) that the catalogue knows. One row a (fan, album): `cg` the score, `cg_top` and
    `thin_top` its place in the two lists (1 is first, 0 not in it). Nothing a fan holds is listed."""
    import pandas as pd
    cfg = {**DEFAULTS, **cfg, "pool": "all"}                  # every album sold before the cutoff can be scored; the two lists are cut from it
    model = CG(cfg, cat, {"overfit": True})
    if weights.endswith(".safetensors"):                      # the night's (spec 025): numbers only, read into a model built from this code
        from safetensors.torch import load_model
        load_model(model, weights)
    else:
        ck = torch.load(weights, map_location="cpu", weights_only=False)
        model.load_state_dict(ck.get("state_dict", ck))       # the research's own: a checkpoint, or a run's averaged weights (ckpt/avg.pt: the parameters alone)
    dev = "cuda" if torch.cuda.is_available() else "cpu"
    model.to(dev).eval()
    has_id = torch.as_tensor(cat.id_of[model.ids.cpu().numpy()] > 0, device=dev)
    parts, at = [], 0
    with torch.no_grad():
        V = model.m.items(model.ids)
        for b in DataLoader(Serving(fans, cat.T, cfg["max_len"]), batch_size=128, shuffle=False, collate_fn=D.collate):
            ctx = b["ctx"].to(dev)
            s = model.m.score(model.m.fans(ctx, b["age"].to(dev)), V)
            held = model.at[ctx]                              # as in validation: what the fan holds is never listed
            mine = torch.zeros_like(s).scatter_reduce_(1, held.clamp(min=0), (held >= 0).float(), "amax")
            s = s.masked_fill(mine > 0, float("-inf"))
            tops = [tuple(x.cpu().numpy() for x in s.masked_fill(~m, float("-inf")).topk(min(k, s.shape[1]), 1)) for m in (has_id, ~has_id)]
            pool = model.ids.cpu().numpy()
            for j in range(len(ctx)):
                fan = int(fans.fans[at + j])
                alb, sc, place = [], [], [[], []]
                for which, (best, idx) in enumerate(tops):
                    ok = np.isfinite(best[j])
                    alb.append(cat.albums[pool[idx[j][ok]] - 1]); sc.append(best[j][ok])
                    for w in (0, 1): place[w].append(np.arange(1, ok.sum() + 1) if w == which else np.zeros(ok.sum(), int))
                rows = cat.rows((want or {}).get(fan, []))
                rows = rows[rows > 0]
                got = s[j, model.at[torch.as_tensor(rows, device=dev)]].cpu().numpy() if len(rows) else np.zeros(0)
                ok = np.isfinite(got)
                alb.append(cat.albums[rows[ok] - 1]); sc.append(got[ok])
                for w in (0, 1): place[w].append(np.zeros(ok.sum(), int))
                parts.append(pd.DataFrame({"fan": fan, "album": np.concatenate(alb), "cg": np.concatenate(sc).astype(np.float32),
                                           "cg_top": np.concatenate(place[0]), "thin_top": np.concatenate(place[1])}))
            at += len(ctx)
    return pd.concat(parts, ignore_index=True).groupby(["fan", "album"], as_index=False).agg(cg=("cg", "max"), cg_top=("cg_top", "max"), thin_top=("thin_top", "max"))


class Kept(ModelCheckpoint):
    """The checkpoint a stopped training goes on from: the newest, one file written over, and `saved()` after each write (the
    volume's commit: a container taken back has thirty seconds, not enough to write one then)."""
    def __init__(self, *a, saved=None, **k):
        super().__init__(*a, **k); self.saved = saved
    def _save_checkpoint(self, trainer, filepath):
        super()._save_checkpoint(trainer, filepath)
        if self.saved: self.saved()


def fit(cfg: dict, cat: D.Catalog, train: D.Fans, val: dict, run_dir: str, card: dict | None = None, accelerator: str = "auto", weights: str | None = None,
        kept=None) -> dict:
    """Trains one configuration into `run_dir` and returns its card. `val` as CG's; with {"overfit": True} the run trains
    and scores on the same fixed examples and stops only at `epochs`. `weights`: a finished run's checkpoint, scored as this
    configuration lists it (its `pool`), with no training: the card says so and its steps are 0.
    A training keeps a checkpoint every `keep_every` epochs in `run_dir`/resume and calls `kept()` after each; started again
    in a folder that holds one, it goes on from it (the card's `resumed_at` is the step), and a finished run removes it.
    The caller decides whether a folder's checkpoint is this run's: one of another configuration must be removed first."""
    cfg = {**DEFAULTS, **cfg}
    plain = val is None                                       # the night's training (spec 025): there are no validation fans for today, and it keeps its last step
    if plain: cfg["hist_every"] = 0
    L.seed_everything(cfg["seed"], workers=True)
    over = bool(val and val.get("overfit"))
    os.makedirs(run_dir, exist_ok=True)
    # Scoring a fan against every album is [fans, albums] floats: validation goes 256 fans at a time whatever the training batch.
    loader = lambda ds, shuffle: DataLoader(ds, batch_size=cfg["batch"] if shuffle else min(cfg["batch"], 256), shuffle=shuffle, collate_fn=D.collate,
                                            num_workers=cfg["workers"], persistent_workers=cfg["workers"] > 0, drop_last=shuffle and len(ds) > cfg["batch"])
    hard = D.Hard(cat, train) if cfg["hard"] != "none" and cfg["hard_n"] else None
    tr = loader(Examples(train, cfg, fixed=over, hard=hard), True)
    va = None if plain else loader(Examples(train, cfg, fixed=True) if over else Serving(val["fans"], cat.T, cfg["max_len"]), False)
    model = CG(cfg, cat, val or {"overfit": True})
    stop = [] if over or plain else [EarlyStopping(MONITOR, mode="max", patience=cfg["patience"])]
    resume = os.path.join(run_dir, "resume"); last = os.path.join(resume, "last.ckpt")
    keeper = [Kept(resume, filename="last", every_n_epochs=cfg["keep_every"], save_top_k=1, save_on_train_epoch_end=True, enable_version_counter=False, saved=kept)] if cfg["keep_every"] and not weights else []
    from_step = int(torch.load(last, map_location="cpu", weights_only=False)["global_step"]) if keeper and os.path.exists(last) else None
    t0 = time.time()
    trainer = L.Trainer(
        max_epochs=cfg["epochs"], accelerator=accelerator, devices=1, gradient_clip_val=cfg["clip"], log_every_n_steps=cfg["log_every"],
        val_check_interval=cfg["val_every"] if len(tr) * cfg["val_every"] >= 1 else 1.0, num_sanity_val_steps=0,
        logger=[CSVLogger(run_dir, name="", version="csv")] if plain else [TensorBoardLogger(run_dir, name="", version="tb"), CSVLogger(run_dir, name="", version="csv")],
        callbacks=[*stop, *([] if plain else [ModelCheckpoint(os.path.join(run_dir, "ckpt"), monitor=MONITOR, mode="max")]), *keeper, LearningRateMonitor("step")],   # the forward metric's checkpoint first: it is `trainer.checkpoint_callback`
        enable_checkpointing=not plain or bool(keeper), enable_progress_bar=False, deterministic=False,
    )
    if weights:
        ck = torch.load(weights, map_location="cpu", weights_only=False)
        model.load_state_dict(ck["state_dict"])
    elif plain:
        trainer.fit(model, tr, ckpt_path=last if from_step is not None else None)
        from safetensors.torch import save_model               # numbers only: a file carried between runs must not be code (spec 025 AC-3)
        save_model(model, os.path.join(run_dir, "weights.safetensors"))
    else:
        trainer.fit(model, tr, va, ckpt_path=last if from_step is not None else None)
        # The last step's weights, written here: Lightning's `save_last` copies the newest checkpoint it saved, which is the
        # best one, so no run before 2026-12-01 kept its last step (their last.ckpt is the best checkpoint again).
        trainer.save_checkpoint(os.path.join(run_dir, "ckpt", "last.ckpt"))
    best = None if plain else trainer.checkpoint_callback.best_model_score
    out = {**(card or {}), "config": {k: (list(v) if isinstance(v, tuple) else v) for k, v in cfg.items()}, "cutoff": str(np.datetime64(int(cat.T), "ms"))[:10],
           "sizes": cat.sizes, "train_fans": len(train), "parameters": sum(p.numel() for p in model.parameters()),
           "device": torch.cuda.get_device_name(0) if torch.cuda.is_available() else "cpu", "minutes": round((time.time() - t0) / 60, 2),
           "steps": trainer.global_step, "epochs_run": trainer.current_epoch, "stopped_early": bool(stop and stop[0].stopped_epoch),
           "best": {MONITOR: None if best is None else round(float(best), 4)}, "last": {k: round(float(v), 4) for k, v in trainer.callback_metrics.items()}}
    if weights:
        out["weights"], out["weights_step"] = weights, int(ck["global_step"])
    else:
        out["last_saved"], out["resumed_at"] = True, from_step
        import shutil
        shutil.rmtree(resume, ignore_errors=True)             # the run is whole: nothing is left to go on from
    if not over and not plain:                                # the lists, kept for the leaderboard and for unions later: the best checkpoint's, or the last step's (`list_from`)
        if not weights and cfg["list_from"] == "best": model.load_state_dict(torch.load(trainer.checkpoint_callback.best_model_path, map_location=model.device, weights_only=False)["state_dict"])
        L.Trainer(accelerator=accelerator, devices=1, logger=False, enable_progress_bar=False, enable_checkpointing=False).validate(model, va, verbose=False)
        import pickle
        with open(os.path.join(run_dir, "ranked.pkl"), "wb") as f:
            pickle.dump(model.ranked, f)
        out["row"] = B.row(cfg["name"], [(val["cases"], model.ranked)])["metrics"]["all"]
        if len(model.halves) > 1:
            out["pick"] = pick(*zip(*model.halves))
        if model.avg_n:                                       # the tail's averaged weights: kept, listed and scored beside the run's own list
            torch.save({k: v.cpu() for k, v in model.avg.items()}, os.path.join(run_dir, "ckpt", "avg.pt"))
            model.load_state_dict(model.avg, strict=False)
            L.Trainer(accelerator=accelerator, devices=1, logger=False, enable_progress_bar=False, enable_checkpointing=False).validate(model, va, verbose=False)
            with open(os.path.join(run_dir, "ranked_avg.pkl"), "wb") as f:
                pickle.dump(model.ranked, f)
            m = B.row(cfg["name"], [(val["cases"], model.ranked)])["metrics"]
            out["avg"] = {"checks": model.avg_n, "row": {k: m[k] for k in ("all", "buyers_5_49", "buyers_50+", "new_band", "own_band")}}
    with open(os.path.join(run_dir, "card.json"), "w") as f:
        json.dump(out, f, indent=1)
    return out
