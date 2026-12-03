"""uv run -q --with torch --with lightning --with pandas --with tensorboard --with scipy python ml/research/v2-models/train/test_surfaces.py"""
import os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "bench"), os.path.join(HERE, "..", "..", "..", "local"), os.path.join(HERE, "..", "..", "..", "cg")]
import surfaces as S  # noqa: E402


def test_auc_is_the_chance_a_bought_album_is_above_one_that_was_not():
    assert S.auc([3, 2, 1], [True, False, False]) == 1.0 and S.auc([1, 2, 3], [True, False, False]) == 0.0
    assert S.auc([2, 2, 1, 0], [True, False, False, False]) == (0.5 + 1 + 1) / 3      # a tie counts half
    assert S.auc([5, 1, 4, 2], [True, True, False, False]) == 0.5                      # one above both, one below both
    assert np.isnan(S.auc([1, 2], [True, True])) and np.isnan(S.auc([1, 2], [False, False]))


def test_rrf_adds_each_scorers_reciprocal_rank_and_nothing_for_what_it_does_not_list():
    a, b = np.array([3.0, 2.0, 0.0, 1.0]), np.array([0.0, 5.0, 4.0, 0.0])
    f = S.rrf(a, b, k=1)
    assert np.allclose(f, [1 / 2, 1 / 3 + 1 / 2, 1 / 3, 1 / 4])                         # ranks 1, 2, -, 3 by a; -, 1, 2, - by b
    assert f.argmax() == 1                                                              # listed high by both wins


if __name__ == "__main__":
    for name, fn in sorted(globals().items()):
        if name.startswith("test_"):
            fn(); print("ok", name)
