import sys, json; sys.path.insert(0, "/work")
from lib.bpdata import load_export
x = load_export()
st = x.raw["storage"]
bands = [k for k in st if k.startswith("band:")]
print("band keys", len(bands))
b = st[bands[0]]
print(json.dumps(b)[:1500])
rel = [k for k in st if k.startswith("release:")]
print("release keys", len(rel)); print(json.dumps(st[rel[0]])[:1500])
c = st[f"collection:{x.fan_id}"]
print(list(c.keys()))
for k in c: 
    v = c[k]; print(k, type(v).__name__, (len(v) if hasattr(v, '__len__') else v))
print(json.dumps({k: (list(v.items())[:3] if isinstance(v, dict) else v[:3] if isinstance(v, list) else v) for k, v in c.items()})[:2000])
print(x.owned.head(), len(x.owned), x.owned.key.str[0].value_counts())
