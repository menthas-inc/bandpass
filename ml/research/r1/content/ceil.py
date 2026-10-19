import sys; sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
P = pd.read_parquet("/work/research/r1/content/out/rows_person.parquet")
for tag in ("pre", "post"):
    x = P[(P.tag == tag) & (P.scope == "all") & (P.ranker == "pop|w=all")]
    s = ek.summary(x, 1000); print(tag, "warm ceiling", [round(100 * v, 2) for v in s["reached"]], "extended", [round(100 * v, 2) for v in s["ceiling"]], s["targets"])
