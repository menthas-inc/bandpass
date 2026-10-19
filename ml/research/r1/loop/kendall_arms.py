"""Transfer: Kendall tau between the fan task's and the person's (pre-ship) ordering of the four arms, R@100 and AUC."""
import sys, pickle
sys.path.insert(0, "/work")
import lib.evalkit as ek
F, P = pickle.load(open("/work/research/r1/loop/arms_rows.pkl", "rb"))
Pp = {k: v[v.tag == "pre"] for k, v in P.items()}
for m in ("recall@100", "auc"):
    print(m, [round(x, 2) for x in ek.kendall_boot(F, Pp, m, boot=500)])
