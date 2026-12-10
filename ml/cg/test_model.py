"""The model's self-check: `python ml/research/v2-models/train/test_model.py` (torch)."""
import os, sys
import torch
import torch.nn.functional as F

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import model as M  # noqa: E402

torch.manual_seed(0)
CAT = {"id": [0, 1, 2, 0, 3], "band": [0, 1, 1, 2, 2], "label": [0, 0, 0, 0, 0], "genre": [0, 1, 1, 1, 2]}   # rows 1..4; row 3 has no id
SIZES = {"id": 3, "band": 2, "label": 0, "genre": 2}


def test_loss_is_the_full_softmax_when_every_item_is_a_negative_once():
    logits = torch.randn(4, 7); target = torch.tensor([0, 3, 6, 2])
    pos = logits.gather(1, target[:, None]).squeeze(1)
    valid = torch.ones(4, 7, dtype=torch.bool).scatter(1, target[:, None], False)      # the positive is not its own negative
    got = M.sampled_softmax(pos, logits, torch.zeros(7), valid)
    assert torch.allclose(got, F.cross_entropy(logits, target), atol=1e-6), (got, F.cross_entropy(logits, target))


def test_correction_undoes_oversampling():
    logits = torch.randn(3, 5); target = torch.tensor([0, 0, 0])
    pos = logits[:, 0]
    times = torch.tensor([1, 3, 1, 5])                                                  # items 1..4 drawn this many times
    idx = torch.repeat_interleave(torch.arange(1, 5), times)
    got = M.sampled_softmax(pos, logits[:, idx], torch.log(times.float())[idx - 1], torch.ones(3, len(idx), dtype=torch.bool))
    assert torch.allclose(got, F.cross_entropy(logits, target), atol=1e-5)
    raw = M.sampled_softmax(pos, logits[:, idx], torch.zeros(len(idx)), torch.ones(3, len(idx), dtype=torch.bool))
    assert not torch.allclose(raw, got, atol=1e-3)                                      # without it the popular negatives count too much


def test_masked_negative_is_gone():
    logits = torch.randn(2, 4); pos = logits[:, 0]
    valid = torch.tensor([[False, True, False, True], [False, True, True, True]])
    got = M.sampled_softmax(pos, logits, torch.zeros(4), valid)
    want = torch.stack([F.cross_entropy(logits[0, [0, 1, 3]][None], torch.tensor([0])), F.cross_entropy(logits[1][None], torch.tensor([0]))]).mean()
    assert torch.allclose(got, want, atol=1e-6)


def test_item_is_the_sum_of_its_parts():
    m = M.Towers(CAT, SIZES, dim=8)
    v = m.items(torch.tensor([0, 1, 3]))
    assert torch.equal(v[0], torch.zeros(8))                                            # padding
    assert torch.allclose(v[1], m.emb["id"].weight[1] + m.emb["band"].weight[1] + m.emb["genre"].weight[1])
    assert torch.allclose(v[2], m.emb["band"].weight[2] + m.emb["genre"].weight[1])     # no id of its own: band and genre carry it
    only = M.Towers(CAT, SIZES, dim=8, parts=("band",))
    assert torch.allclose(only.items(torch.tensor([1])), only.items(torch.tensor([2])))  # two albums of one band are one vector


def test_fan_is_a_mean_and_ignores_padding():
    m = M.Towers(CAT, SIZES, dim=8)
    ctx, age = torch.tensor([[1, 2, 4]]), torch.tensor([[14, 15, 20]])
    u = m.fans(ctx, age)
    assert u.shape == (1, 1, 8)
    assert torch.allclose(u[0, 0], (m.items(ctx[0]) + m.age(age[0])).mean(0), atol=1e-6)
    padded = m.fans(torch.tensor([[1, 2, 4, 0, 0]]), torch.tensor([[14, 15, 20, 0, 0]]))
    assert torch.allclose(u, padded, atol=1e-6)
    deep = M.Towers(CAT, SIZES, dim=8, depth=2, heads=2).eval()
    assert torch.allclose(deep.fans(ctx, age), deep.fans(torch.tensor([[1, 2, 4, 0, 0]]), torch.tensor([[14, 15, 20, 0, 0]])), atol=1e-5)


def test_k_vectors_score_by_their_best():
    m = M.Towers(CAT, SIZES, dim=8, k=4, heads=2)
    u = m.fans(torch.tensor([[1, 2, 4], [2, 4, 0]]), torch.tensor([[14, 15, 20], [14, 14, 0]]))
    assert u.shape == (2, 4, 8)
    v = m.items(torch.tensor([1, 2, 4]))
    each = torch.einsum("bkd,nd->bkn", F.normalize(u, dim=-1), F.normalize(v, dim=-1)) / m.log_temp.exp()
    assert torch.allclose(m.score(u, v), each.amax(1), atol=1e-6)
    assert torch.allclose(m.pair(u, v[:2]), m.score(u, v)[torch.arange(2), torch.arange(2)], atol=1e-6)
    own = torch.tensor([[1, 4], [2, 1]])                                                # each fan's own two albums
    assert torch.allclose(m.rows(u, m.items(own)), m.score(u, m.items(torch.tensor([1, 2, 4])))[[[0, 0], [1, 1]], [[0, 2], [1, 0]]], atol=1e-6)
    assert set(m.groups()) == {"emb_id", "emb_band", "emb_label", "emb_genre", "age", "temperature", "queries"}


def test_time_tables_score_as_the_summed_vector_without_building_it():
    m = M.Towers(CAT, SIZES, dim=8, k=2, heads=2, album_age=5, album_vel=4)
    assert torch.equal(m.alb_age.weight, torch.zeros(5, 8)) and torch.equal(m.alb_vel.weight, torch.zeros(4, 8))   # starts as the plain model
    with torch.no_grad(): m.alb_age.weight.normal_(); m.alb_vel.weight.normal_()
    u = m.fans(torch.tensor([[1, 2, 4], [2, 4, 0], [1, 0, 0]]), torch.tensor([[14, 15, 20], [14, 14, 0], [14, 0, 0]]))
    rows = torch.tensor([1, 2, 3, 4]); v = m.items(rows)
    a = torch.randint(0, 5, (3, 4)); s = torch.randint(0, 4, (3, 4))            # each (fan, album) its own buckets
    got = m.score_time(u, v, [(m.alb_age.weight, a), (m.alb_vel.weight, s)])
    whole = v[None] + m.alb_age.weight[a] + m.alb_vel.weight[s]                # [B, N, d], what training never builds
    want = torch.einsum("bkd,bnd->bkn", F.normalize(u, dim=-1), F.normalize(whole, dim=-1)).amax(1) / m.log_temp.exp()
    assert torch.allclose(got, want, atol=1e-5), (got, want)
    same = m.score_time(u, v, [(m.alb_age.weight, a[:1].expand(3, 4)), (m.alb_vel.weight, s[:1].expand(3, 4))])
    assert torch.allclose(same, m.score(u, v + m.alb_age.weight[a[0]] + m.alb_vel.weight[s[0]]), atol=1e-5)   # one date for all: one vector an album
    assert {"album_age", "album_vel"} <= set(m.groups())


def test_untied_tables_separate_held_from_scored():
    m = M.Towers(CAT, SIZES, dim=8, untied=True)
    ctx, age = torch.tensor([[1, 2, 4]]), torch.tensor([[14, 15, 20]])
    u, v = m.fans(ctx, age).clone(), m.items(torch.tensor([1, 2, 4])).clone()
    assert not torch.allclose(m.items(torch.tensor([1])), m.items(torch.tensor([1]), held=True))      # two vectors an album
    with torch.no_grad(): m.emb["id"].weight[1] += 1.0
    assert torch.allclose(m.fans(ctx, age), u) and not torch.allclose(m.items(torch.tensor([1, 2, 4])), v)   # the scored table does not move a fan
    with torch.no_grad(): m.held["id"].weight[1] += 1.0
    assert not torch.allclose(m.fans(ctx, age), u)
    tied = M.Towers(CAT, SIZES, dim=8)
    assert torch.allclose(tied.items(torch.tensor([1])), tied.items(torch.tensor([1]), held=True))    # tied: one vector
    assert {"held_id", "held_band"} <= set(m.groups()) and not m.dense()


def test_hidden_layer_starts_as_the_plain_average():
    m = M.Towers(CAT, SIZES, dim=8, fan_mlp=16)
    ctx, age = torch.tensor([[1, 2, 4]]), torch.tensor([[14, 15, 20]])
    plain = (m.items(ctx[0], held=True) + m.age(age[0])).mean(0)
    assert torch.allclose(m.fans(ctx, age)[0, 0], plain, atol=1e-6)                                    # a residual that starts at zero
    with torch.no_grad(): m.mlp[-1].weight.normal_()
    assert not torch.allclose(m.fans(ctx, age)[0, 0], plain, atol=1e-4)
    assert isinstance(m.mlp[2], torch.nn.GELU) and "mlp" in m.groups() and len(m.dense()) == 6           # norm, two linears: weights and biases


def test_purchase_layer_starts_as_the_plain_average_and_acts_before_it():
    m = M.Towers(CAT, SIZES, dim=8, tok_mlp=16)
    ctx, age = torch.tensor([[1, 2, 4, 0]]), torch.tensor([[14, 15, 20, 0]])
    x = m.items(ctx[0, :3], held=True) + m.age(age[0, :3])
    assert torch.allclose(m.fans(ctx, age)[0, 0], x.mean(0), atol=1e-6)                                # a residual that starts at zero
    with torch.no_grad(): m.tok[-1].weight.normal_()
    assert torch.allclose(m.fans(ctx, age)[0, 0], (x + m.tok(x)).mean(0), atol=1e-6)                   # each purchase through the layer, then the average; the pad left out
    assert not torch.allclose(m.fans(ctx, age)[0, 0], x.mean(0), atol=1e-4)
    assert "tok" in m.groups() and len(m.dense()) == 6


def test_hidden_ids_leave_an_album_its_other_parts_in_training_only():
    rows = torch.tensor([[1, 2, 4, 0]])
    m = M.Towers(CAT, SIZES, dim=8, id_drop=1.0)
    rest = sum(m.emb[p](torch.tensor(CAT[p])[rows]) for p in ("band", "label", "genre"))
    full = rest + m.emb["id"](torch.tensor(CAT["id"])[rows])
    m.train(); assert torch.allclose(m.items(rows), rest) and not torch.allclose(m.items(rows), full)      # every id hidden: band, label, genre alone
    assert torch.equal(m.items(rows)[0, 3], torch.zeros(8))                                                  # padding stays nothing
    m.eval(); assert torch.allclose(m.items(rows), full)                                                     # a list is always scored with the ids
    half = M.Towers(CAT, SIZES, dim=8, id_drop=0.5).train()
    many = torch.ones(4000, dtype=torch.long)                                                                # album 1, four thousand times
    hid = torch.isclose(half.items(many), half.emb["band"].weight[1] + half.emb["genre"].weight[1]).all(1).float().mean()
    assert 0.45 < hid < 0.55, hid                                                                            # each occurrence on its own
    m.id_drop = 0.0; m.train(); assert torch.allclose(m.items(rows), full)                                   # off: training sees every id


def test_gate_starts_as_the_plain_sum_and_weighs_per_album():
    m = M.Towers(CAT, SIZES, dim=8, item_mix="gate")
    rows = torch.tensor([0, 1, 3])
    summed = sum(m.emb[p](getattr(m, f"{p}_of")[rows]) for p in m.parts)
    assert torch.allclose(m.items(rows), summed, atol=1e-6) and torch.equal(m.items(rows)[0], torch.zeros(8))
    with torch.no_grad(): m.gate.weight[1] = torch.tensor([3.0, 0.0, 0.0, 0.0])                          # album 1 leans on its own id
    w = torch.softmax(m.gate.weight[1], -1) * 4
    want = sum(w[i] * m.emb[p].weight[CAT[p][1]] for i, p in enumerate(m.parts))
    assert torch.allclose(m.items(torch.tensor([1]))[0], want, atol=1e-6) and abs(float(w.sum()) - 4) < 1e-6
    assert torch.allclose(m.items(torch.tensor([3])), summed[2:3], atol=1e-6)                           # an album with no id keeps the shared row, untouched
    assert "gate" in m.groups()


def test_effective_rank():
    one = torch.outer(torch.randn(50), torch.randn(8))
    assert M.effective_rank(one + torch.arange(8.0)) < 1.5                              # one direction, whatever the offset
    assert M.effective_rank(torch.randn(500, 8)) > 7


def test_overfits_ten_fans():
    n = 40
    cat = {"id": list(range(n + 1)), "band": [0] + [1 + i % 7 for i in range(n)], "label": [0] * (n + 1), "genre": [0] * (n + 1)}
    m = M.Towers(cat, {"id": n, "band": 7, "label": 0, "genre": 0}, dim=16)
    g = torch.Generator().manual_seed(0)
    ctx = torch.randint(1, n + 1, (10, 6), generator=g); age = torch.randint(14, 27, (10, 6), generator=g)
    pos = torch.randperm(n, generator=g)[:10] + 1
    every = torch.arange(1, n + 1)
    opt = torch.optim.Adam(m.parameters(), lr=0.05)
    for _ in range(300):
        u = m.fans(ctx, age)
        loss = M.sampled_softmax(m.pair(u, m.items(pos)), m.score(u, m.items(every)), torch.zeros(n), every[None] != pos[:, None])
        opt.zero_grad(); loss.backward(); opt.step()
    assert loss.item() < 0.05, loss.item()
    assert (m.score(m.fans(ctx, age), m.items(every)).argmax(1) + 1 == pos).all()       # every fan's hidden album is first


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn(); print("ok", name)
