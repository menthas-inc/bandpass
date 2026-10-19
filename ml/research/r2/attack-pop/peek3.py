import sys; sys.path.insert(0, "/work")
import json
from lib.bpdata import load_export
x = load_export(); st = x.raw["storage"]
for k in st:
    if k.split(":")[0] in ("seen", "heard", "selection", "walk", "diag", "fancoll", "recommend", "pass", "cart", "session"):
        v = st[k]; s = json.dumps(v)
        print("==", k, len(s)); print(s[:700])
