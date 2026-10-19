"""Critic 2: reproduce the research-graph headline rows (frozen 012 fusion vs 012f and vs EASE). 0 calls."""
import sys
sys.path.insert(0, "/work/research/r3/embed/rev")
from common import *
for mode, lam in (("rhc", 1000), ("rh", 1000)):
    A = cms(pd.read_parquet(RO + f"{mode}_rrf012.parquet")); E = cms(pd.read_parquet(RO + f"{mode}_ease{lam}.parquet"))
    for st, bk, cl in POPS:
        ff = [f for f in fans(A, "012f", st, bk, cl) if f in E[f"ease{lam}"].index]
        print(mode, lab(st, bk, cl), len(ff), "fz-012f", fmt(delta(A, "rrf012_k10_w0.5", A, "012f", ff)), "fz-EASE", fmt(delta(A, "rrf012_k10_w0.5", E, f"ease{lam}", ff)),
              "EASE-012f", fmt(delta(E, f"ease{lam}", A, "012f", ff)))
