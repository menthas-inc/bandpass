"""Successive halving (task 5). Run:
uv run --no-project --python 3.12 --with numpy==2.5.4 python ml/research/scenes2/test_halving.py"""
import os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import halving  # noqa: E402

R = lambda name, lift, kill=(): {"cfg": {"name": name}, "lift": lift, "kill": list(kill)}
results = [R("a", 0.9), R("b", 1.4, ["band blobs"]), R("c", 1.2), R("d", 0.3), R("e", 1.0), R("f", 0.8), R("g", 1.1), R("h", 0.5)]

# 1. The top quarter by lift is kept (rounded up), best first; an arm a kill rule broke is out whatever its lift.
kept = halving.survivors(results, 0.25)
assert [r["cfg"]["name"] for r in kept] == ["c", "g"], kept
assert [r["cfg"]["name"] for r in halving.survivors(results, 0.5)] == ["c", "g", "e", "a"]
# ... and never none while one arm lives.
assert [r["cfg"]["name"] for r in halving.survivors([R("x", 0.1), R("y", 2.0, ["largest leaf"])], 0.25)] == ["x"]

# 2. A round runs its arms and keeps its winners.
calls = []
run_many = lambda arms: calls.append(arms) or [R(a["name"], a["lift"]) for a in arms]
arms = [{"name": "p", "lift": 1.0}, {"name": "q", "lift": 2.0}, {"name": "r", "lift": 0.5}, {"name": "s", "lift": 0.1}]
out = halving.round_(arms, run_many, spent=lambda: 10.0, line=50.0)
assert len(calls) == 1 and [r["cfg"]["name"] for r in out["kept"]] == ["q"] and len(out["results"]) == 4, out

# 3. A round over its line, or whose spend cannot be read, does not start.
calls.clear()
for spent in (lambda: 50.0, lambda: None):
    out = halving.round_(arms, run_many, spent=spent, line=50.0)
    assert out["refused"] and not calls, out

# 4. The month's metered cost is read from Modal's summary text.
assert halving.metered("Workspace: x\nMetered Cost: 12.34\nCredits: 0") == 12.34
assert halving.metered("nothing here") is None
print("halving: all passed")
