"""The planner's state, out of its pickle and into files the server's planner reads (spec 024 task B.1).

    python3 -B ml/policies/ring1/export_state.py <state.pkl> <out folder>
    node server/planner-run.mjs import <out folder> <state.bin>

One JSON value a line, a file a field: a mapping as [key, value], a set as its members, `taken` as [kind, key, page].
`meta.json` holds the single values. Prints how many entries each field has; the import prints the same, and the two are
compared before the state is used. Reads the pickle and writes the folder; changes nothing else. Standard library only.

    python3 -B ml/policies/ring1/export_state.py --self-check <out folder>     a small state in the pickle's own shapes, for the test
"""
import json, os, pickle, sys
from array import array
from collections import Counter

MAPS = ("paged", "appear", "ring1", "holders", "supporters", "members", "bands")
SETS = ("own", "mine", "listed", "taken", "ingested", "detailed")
SINGLE = ("snapshot", "since", "last_id", "day", "today", "sampled", "rates_seeded", "person")


def plain(v):
    if isinstance(v, (set, frozenset, tuple, array)):
        return [plain(x) for x in v]
    if isinstance(v, dict):
        return {k: plain(x) for k, x in v.items()}
    return v


def export(st: dict, out: str) -> dict:
    os.makedirs(out, exist_ok=True)
    counts = {}
    for f in MAPS:
        m = st.get(f) or {}
        with open(os.path.join(out, f + ".jsonl"), "w") as fh:
            for k, v in m.items():
                fh.write(json.dumps([k, plain(v)], separators=(",", ":")) + "\n")
        counts[f] = len(m)
    for f in SETS:
        s = st.get(f) or ()
        with open(os.path.join(out, f + ".jsonl"), "w") as fh:
            for v in s:
                fh.write(json.dumps(plain(v), separators=(",", ":")) + "\n")
        counts[f] = len(s)
    with open(os.path.join(out, "meta.json"), "w") as fh:
        json.dump({f: st.get(f) for f in SINGLE if f in st}, fh)
    return counts


def small() -> dict:
    return {"snapshot": "crawl-x.db", "since": 5, "last_id": 99, "day": "2026-12-02", "today": 3, "sampled": 1, "rates_seeded": True, "person": 7,
            "paged": {100: {"pages": 2, "token": "1:2:a::", "more": True, "first_at": 11, "deep_tokens": {"t1"}, "rate": 0.5},
                      101: {"pages": 1, "token": None, "more": False, "first_at": 12, "deep_tokens": set()}},
            "appear": Counter({200: 2, 201: 1}), "ring1": Counter({200: 3}), "holders": Counter({"a1": 4, "t2": 1}), "supporters": {"a1": 9, "t2": None},
            "members": {"a1": array("q", [200, 201])}, "bands": {"a1": 55}, "own": {"a1"}, "mine": {"a1"}, "listed": {"a1"},
            "taken": {("page", 200, 0), ("details", "a1", 0)}, "ingested": set(), "detailed": {"t2"}}


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--self-check":
        tmp = os.path.join(sys.argv[2], "state.pkl"); os.makedirs(sys.argv[2], exist_ok=True)
        pickle.dump(small(), open(tmp, "wb"))
        print(json.dumps(export(pickle.load(open(tmp, "rb")), sys.argv[2]), sort_keys=True))
    elif len(sys.argv) == 3:
        print(json.dumps(export(pickle.load(open(sys.argv[1], "rb")), sys.argv[2]), sort_keys=True))
    else:
        sys.exit("usage: export_state.py <state.pkl> <out folder>")
