"""E3: name the ranker on fan validation (R0 val fans, T1-T3) in the clean universe at full size; then the same grid on the
person (carts, quarters) for transfer only. 0 calls.

    ml/bin/py research/r2/crawl-clean/e3_tune.py fan|person
"""
import os, sys, pickle
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from clean import *
from world import OUT

TS = {"T1": "2026-07-01", "T2": "2026-04-01", "T3": "2026-01-01"}


def fan():
    X = ctx(); W = X["W"]; R0 = set(X["C"]["world_s"])
    rows = []
    for tag, t in TS.items():
        T = ek.ms(t)
        fans = admissible_fans(T, X["S"])
        G = graph_at(T, fans)
        cases = [c for c in ek.fan_cases(W, G, buckets=("val",)) if c.fan in R0]
        out = score(G, cases, GRID, drop_rows=[c.self_row for c in cases])
        for n, rr in out.items():
            r, h = r100(rr)
            rows.append((tag, n, len(cases), r.mean(), h, len(rr)))
        print(tag, len(fans), "fans", len(cases), "cases", flush=True)
    d = pd.DataFrame(rows, columns=["T", "ranker", "cases", "r100", "hits", "targets"])
    d.to_csv(os.path.join(OUT, "e3-fan.csv"), index=False)
    m = d.groupby("ranker").r100.mean().sort_values(ascending=False)
    print(d.pivot_table(index="ranker", columns="T", values="r100").assign(mean=m).sort_values("mean", ascending=False).mul(100).round(2).to_string())
    open(os.path.join(OUT, "e3-named.txt"), "w").write(m.index[0] + "\n")
    print("NAMED", m.index[0])


def person():
    X = ctx()
    allrows = {}
    for kind in ("cart", "quarter"):
        for c in X[kind]:
            fans = admissible_fans(c.origin, X["S"])
            G = graph_at(c.origin, fans)
            for n, rr in score(G, [c], GRID).items():
                allrows[(kind, c.origin, n)] = rr
            print(kind, pd.Timestamp(c.origin, unit="ms").date(), len(fans), flush=True)
    pickle.dump(allrows, open(os.path.join(OUT, "e3-person.pkl"), "wb"))


if __name__ == "__main__":
    {"fan": fan, "person": person}[sys.argv[1]]()
