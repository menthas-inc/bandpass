"""The parity check (spec 024 AC-18): this and server/planner.parity.mjs build the same state, take in the same answers in
three batches and print plan(st, 1000, now, LEVERS) after each, one pick a line. The two outputs are the same bytes:

    python3 -B ml/policies/ring1/parity.py > py.txt; node server/planner.parity.mjs > js.txt; diff py.txt js.txt

Standard library only (run.py's imports are), so it runs on the Mac without the research image. Between batches both do
what the loop does with a cycle's picks (taken, sampled), and after the second an unask with every other pick's key still
waiting. The fixture is synthetic (server/planner.parity.mjs --write-fixture); another file takes its place as the argument.
"""
import json, math, os, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import run   # its main() runs only as a script; importing reads two environment names and nothing else

fx = json.load(open(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "../../../server/__fixtures__/planner-parity.json")))
st = run.empty()
st["own"] = set(fx["state"]["own"])
(st["person"],) = fx["state"]["person"]      # run.py knows one person; the port takes a set of listed fans
st["ring1"] = run.ring1_of(st)
size = math.ceil(len(fx["answers"]) / 3)
for b in range(3):
    lost = sum(not run.ingest(st, a) for a in fx["answers"][b * size:(b + 1) * size])
    picks = run.plan(st, 1000, fx["now"], run.LEVERS)
    print(f"# batch {b + 1}: last_id {st['last_id']}, lost {lost}, picks {len(picks)}")
    for p in picks:
        print(json.dumps(p))
    st["taken"] |= {p[:3] for p in picks}
    st["sampled"] = st.get("sampled", 0) + sum(p[4] == "S" for p in picks)
    if b == 1:
        run.unask(st, {p[1] for p in picks[::2]})
