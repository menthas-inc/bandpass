import sys
sys.path.insert(0, "/work/research/r1/crawl")
import pandas as pd, numpy as np
from common import origin_boot, fmt
d = pd.read_csv("/work/research/r1/crawl/critic1/h18_clean.csv")
g = d.groupby(["i", "N", "arm"])[["r100", "ceil", "boosted", "sT"]].mean()
for N in (100, 200):
    s = g.xs(N, level="N").unstack("arm")
    for a in ("shared_hash", "shared_pi"):
        print(f"N {N} {a} - random R@100 {fmt(*origin_boot(s['r100'][a] - s['r100']['random']))} ceiling {fmt(*origin_boot(s['ceil'][a] - s['ceil']['random']))} boosted {s['boosted'][a].mean():.2f} (random {s['boosted']['random'].mean():.2f}) sT {s['sT'][a].mean():.2f}")
    print(f"N {N} shared_hash - shared_pi {fmt(*origin_boot(s['r100']['shared_hash'] - s['r100']['shared_pi']))}")
