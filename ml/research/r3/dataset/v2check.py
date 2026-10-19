"""v2 (exploration snapshot with the person's re-crawl): the person's owned set against the export's, and the RH split's size."""
import pickle, sys; sys.path.insert(0, "/work/dataset")
import bench
fans, OWNED, WISHED = pickle.load(open("/work/research/r3/dataset/out/harness_aux.pkl", "rb"))
for v in ("v1", "v2"):
    D = bench.load(f"/work/data/dataset/{v}")
    owned, wished, mine = D.mine()
    s = D.split("RH")
    print(v, D.manifest["source_snapshot"], "owned", len(owned), "in export", len(set(owned) & set(OWNED)), "export not here", len(set(OWNED) - set(owned)),
          "| RH graph fans", s.train.fan.nunique(), "edges", len(s.train), "cases", len(s.cases), "targets", int(s.cases.targets.map(len).sum()), flush=True)
    del D, s
