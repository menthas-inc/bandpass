import sys, time; sys.path.insert(0, "/work/dataset")
import bench
t = time.time()
D = bench.load(sys.argv[1])
for p in ("RH", "RHC", "TC"):
    s = D.split(p, population=sys.argv[2] if len(sys.argv) > 2 else "R0")
    X, fans, ents = s.matrix()
    print(p, X.shape, X.nnz, "cases", len(s.cases), "targets", int(s.cases.targets.map(len).sum()), "rows>=0", int((s.cases.row >= 0).sum()), f"{time.time()-t:.0f}s")
print(s.cases.head(3))
try:
    D.split("RH", bucket="locked"); print("LOCKED OPENED: bug")
except PermissionError as e:
    print("locked raises:", e)
