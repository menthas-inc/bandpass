import pandas as pd, sys
for f in sys.argv[1:]:
    d = pd.read_parquet(f); print(f, d.shape, list(d.columns)[:20]); print(d.head(2).to_string()[:600]); 
    for c in ("ranker","tag","case"):
        if c in d: print(c, d[c].nunique(), list(d[c].unique()[:12]))
