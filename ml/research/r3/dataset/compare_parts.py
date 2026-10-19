"""D2: the incrementally built parts (to id 40,000, then extended) against a one-shot parse, chunk by chunk, every column."""
import os, sys
import pandas as pd
A, B = sys.argv[1], sys.argv[2]
diff, n = [], 0
for t in sorted(os.listdir(B)):
    if not os.path.isdir(os.path.join(B, t)):
        continue
    fa, fb = sorted(os.listdir(os.path.join(A, t))), sorted(os.listdir(os.path.join(B, t)))
    if fa != fb:
        diff.append((t, "chunk lists differ")); continue
    for f in fb:
        a, b = pd.read_parquet(os.path.join(A, t, f)), pd.read_parquet(os.path.join(B, t, f))
        n += len(b)
        if not a.equals(b):
            diff.append((t, f, len(a), len(b)))
print("rows compared", n, "differences", len(diff), diff[:10])
