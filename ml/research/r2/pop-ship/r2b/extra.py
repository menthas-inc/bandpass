"""Round-2b inputs read once from the pin (0 calls), cached in out/extra.pkl:
sup[key]  Bandcamp supporter totals as the extension stores them (learned.ts: max(item.supporters, buyer count)), read Oct 2026
rel[key]  release date ms (tralbum_details, then band_details discographies)"""
import os, pickle, sqlite3, sys
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
from lib.bpdata import responses
PIN = "/work/data/snapshots/crawl-20261017T222218.db"
P = "/work/research/r2/pop-ship/out/extra.pkl"


def load(W):
    if os.path.exists(P):
        return pickle.load(open(P, "rb"))
    con = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
    sup, rel = {}, {}
    for _, b, _ in responses(con, "collection_items"):
        for it in b.get("items", []):
            k = f"{it['tralbum_type']}{it['tralbum_id']}"
            sup[k] = max(sup.get(k, 0), int(it.get("also_collected_count") or 0))
    for k, n in W.edges[W.edges.src == "list"].key.value_counts().items():
        sup[k] = max(sup.get(k, 0), int(n))
    for q, b, _ in responses(con, "tralbum_details"):
        rd = b.get("release_date") if isinstance(b, dict) else None
        if rd and str(rd).isdigit():
            rel.setdefault(f"{q['tralbum_type']}{q['tralbum_id']}", int(rd) * 1000)
    for _, b, _ in responses(con, "band_details"):
        for d in (b.get("discography") or []) if isinstance(b, dict) else []:
            if d.get("release_date") and d.get("item_id"):
                try:
                    rel.setdefault(f"{'a' if d.get('item_type') == 'album' else 't'}{d['item_id']}", ek.ms(pd.Timestamp(d["release_date"])))
                except Exception:
                    pass
    out = (sup, rel)
    pickle.dump(out, open(P, "wb"))
    return out


def ent_sup(W, G, sup, asof=False):
    """Supporter totals summed over the keys folding to each entity (learned.ts); asof scales by the entity's share of
    in-sample edges dated before T (critique 1's proxy)."""
    import numpy as np
    to = ek.unit_of(W, G.unit)
    s = pd.Series(sup)
    s = s.groupby(s.index.map(to)).sum().reindex(G.ents).fillna(0).values.astype(float)
    if asof:
        e = W.edges.assign(ent=W.edges.key.map(to))
        e = e[e.ent.isin(G.ent_index)]
        tot = e.groupby("ent").size().reindex(G.ents).fillna(0).values
        bef = e[e.t < G.T].groupby("ent").size().reindex(G.ents).fillna(0).values
        s = s * np.where(tot > 0, bef / np.maximum(tot, 1), 0)
    return s
