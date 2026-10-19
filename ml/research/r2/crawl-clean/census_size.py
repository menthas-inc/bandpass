"""Size of v2's census on the newest snapshot: unpaged list buyers by band of current shared (for the calls-per-week plan)."""
import importlib.util, glob, os
spec = importlib.util.spec_from_file_location("v2", "/work/research/r2/crawl-clean/policy/run.py"); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
snap = max(glob.glob("/work/data/snapshots/crawl-*.db"), key=os.path.getmtime)
shared, paged = m.frontier(snap)
for lo, hi in ((20, 10**9), (10, 19), (5, 9), (2, 4), (1, 1)):
    n = [f for f, s in shared.items() if lo <= s <= hi]
    print(f"s {lo}-{hi}: {len(n)} buyers, {sum(f in paged for f in n)} paged, {sum(f not in paged for f in n)} to page")
print(os.path.basename(snap))
