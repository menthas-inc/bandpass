"""strata_full.parquet: every case fan's strata (uniform train + val, R0 and ooe val), as run.py writes it at frac 1."""
import pickle, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/age-route")
import pandas as pd
from lib import evalkit as ek
import run
W = pickle.load(open(run.D + "W.pkl", "rb"))
ST = run.strata(W)
ok = lambda f, v: any(s == "uniform" for s, _ in v) and ek.bucket(f) in ("train", "val") or ek.bucket(f) == "val"
pd.DataFrame([(f, s, pi, ek.bucket(f)) for f, v in ST.items() for s, pi in v if ok(f, v)], columns=["fan", "stratum", "pi", "bucket"]).to_parquet(run.D + "strata_full.parquet")
print(pd.read_parquet(run.D + "strata_full.parquet").groupby(["stratum", "bucket"]).size())
