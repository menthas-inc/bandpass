"""Metadata bought per call: release dates and labels on page albums (all, and held by 5+ fans) per 1,000 band_details and
tralbum_details calls, from v1 alone. 0 calls."""
import sys; sys.path.insert(0, "/work/dataset")
import pandas as pd, bench
D = bench.load("/work/data/dataset/v1", verify=False)
A, R = D.t("albums"), D.t("responses")
n = R.endpoint.value_counts()
A5 = A[A.fans >= 5]
for src, ep in (("discography", "band_details"), ("details", "tralbum_details"), ("discover", "discover")):
    a, a5 = int((A.release_date_src == src).sum()), int((A5.release_date_src == src).sum())
    print(f"{ep}: {n.get(ep, 0)} calls; page albums dated by it {a} ({1000 * a / n.get(ep, 1):,.0f} per 1,000 calls), held by 5+ {a5} ({1000 * a5 / n.get(ep, 1):,.0f} per 1,000)")
d = D.t("discography")
print("discography rows", len(d), "distinct releases", d[["item_type", "item_id"]].drop_duplicates().shape[0], "per band_details call", round(len(d) / n["band_details"], 1))
print("albums", len(A), "dated", int(A.release_date.notna().sum()), "5+:", len(A5), "dated", int(A5.release_date.notna().sum()), "labelled", int(A5.label_id.notna().sum()))
