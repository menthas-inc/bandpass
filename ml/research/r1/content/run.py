"""Zero-call test (prereg.md H1 to H4): text and band transfer for cold albums, fan task at T1-T3 and the person.

Writes out/rows_<pop>.parquet: evalkit rows for every variant, with columns `pop` (fan|person), `T`, `scope` (all|cold).
"""
import sys, os, pickle, time
sys.path.insert(0, "/work")
import numpy as np, pandas as pd, scipy.sparse as sp
from lib import evalkit as ek
from lib.baselines import popularity, rp3beta

OUT = "/work/research/r1/content/out"
W = pickle.load(open(f"{OUT}/world.pkl", "rb"))
src = pd.read_parquet(f"{OUT}/page_sources.parquet")
R0 = set(src[src.requester == "round0-pages100"].fan.astype(int))
to = ek.unit_of(W, "album")
BAND = W.meta.band.to_dict()

# ---------------------------------------------------------------- album text and embeddings
def album_text():
    kt = pd.read_parquet(f"{OUT}/keytext.parquet")
    title, bname = {}, {}
    for r in kt.itertuples():
        e = to(r.key)
        bn = r.band_name if isinstance(r.band_name, str) else None
        if bn: bname.setdefault(e, bn)
        t = r.item_title if r.key[0] == "a" else r.album_title
        if isinstance(t, str) and t:
            if r.key[0] == "a" or e not in title: title[e] = t
        elif r.key == e and isinstance(r.item_title, str):
            title.setdefault(e, r.item_title)
    from lib.bpdata import load_export
    for r in load_export().items.itertuples():   # 20-item page items for keys the snapshot lacks
        e = to(r.key)
        if isinstance(r.artist, str): bname.setdefault(e, r.artist)
        if r.key == e and isinstance(r.title, str): title.setdefault(e, r.title)
    ents = sorted(set(title) | set(bname))
    full = [f"{bname.get(e, '')} - {title.get(e, '')}".strip(" -") for e in ents]
    tonly = [title.get(e, "") or bname.get(e, "") for e in ents]
    return ents, full, tonly

emb_path = f"{OUT}/emb.npz"
if not os.path.exists(emb_path):
    from sentence_transformers import SentenceTransformer
    ents, full, tonly = album_text()
    m = SentenceTransformer("sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2", device="cpu")
    t0 = time.time()
    Ef = m.encode(full, batch_size=256, normalize_embeddings=True, show_progress_bar=False).astype(np.float32)
    Et = m.encode(tonly, batch_size=256, normalize_embeddings=True, show_progress_bar=False).astype(np.float32)
    print("encoded", len(ents), "albums in", round(time.time() - t0), "s")
    np.savez(emb_path, ents=np.array(ents), Ef=Ef, Et=Et)
Z = np.load(emb_path)
EMB_I = {e: i for i, e in enumerate(Z["ents"])}
EF, ET = Z["Ef"], Z["Et"]

# ---------------------------------------------------------------- extended universe
ALL_ALBUMS = sorted({to(k) for k in W.meta.index})

def extend(G):
    """G plus the cold-band supply C(T): snapshot albums not in G whose band has an album in G. Returns G2, cold mask."""
    gb = set(G.attrs.band)
    cold = [a for a in ALL_ALBUMS if a not in G.ent_index and BAND.get(a, "?") in gb]
    ents = G.ents + cold
    n0, n = len(G.ents), len(ents)
    pad = lambda M: sp.hstack([M, sp.csr_matrix((M.shape[0], n - n0))]).tocsr()
    attrs = pd.concat([G.attrs, pd.DataFrame({"band": [BAND.get(a, "") for a in cold], "label": "", "genre": ""}, index=cold)])
    G2 = ek.Graph(G.T, "album", ents, {e: i for i, e in enumerate(ents)}, G.fans, G.fan_index, pad(G.X), pad(G.Tm), np.concatenate([G.pop, np.zeros(n - n0)]), attrs)
    m = np.zeros(n, bool); m[n0:] = True
    return G2, m

def profiles(cases, E):
    P = np.zeros((len(cases), E.shape[1]), np.float32)
    for i, c in enumerate(cases):
        idx = [EMB_I[h] for h in c.history if h in EMB_I]
        if idx:
            v = E[idx].mean(0); P[i] = v / max(np.linalg.norm(v), 1e-9)
    return P

def ent_emb(G2, E):
    M = np.zeros((len(G2.ents), E.shape[1]), np.float32)
    for j, e in enumerate(G2.ents):
        i = EMB_I.get(e)
        if i is not None: M[j] = E[i]
    return M

WINDOWS = {"60": 60, "120": 120, "365": 365, "all": None}
LAMS = (0.25, 0.5, 1.0)
GAMMAS = (0.25, 0.5, 1.0, 2.0)

def run(G2, cold, cases, band_graph, tag, T):
    """Every variant on one extended graph; rows for scope all (U(T)) and cold (C(T) only, cold targets only)."""
    H = G2.hist([c.history for c in cases]); selves = [c.self_row for c in cases]
    bands = G2.attrs.band.values
    codes, uniq = pd.factorize(bands); uniq = pd.Index(uniq)
    warm = ~cold
    Mf, Mt = ent_emb(G2, EF), ent_emb(G2, ET)
    cos_f = profiles(cases, EF) @ Mf.T + 1   # in [0, 2]
    cos_t = profiles(cases, ET) @ Mt.T + 1
    out = []
    excl_all = set(G2.excluded)
    cold_cases = [ek.Case(c.fan, c.history, [t for t in c.targets if t in G2.ent_index and cold[G2.ent_index[t]]], c.self_row, c.origin, c.tag) for c in cases]
    keep = [i for i, c in enumerate(cold_cases) if c.targets]
    def emit(name, S, scopes=("all", "cold")):
        if "all" in scopes:
            G2.excluded = excl_all
            out.append(ek.evaluate(G2, cases, S, name).assign(scope="all"))
        if "cold" in scopes and keep:
            G2.excluded = excl_all | set(np.flatnonzero(warm))
            out.append(ek.evaluate(G2, [cold_cases[i] for i in keep], S[keep], name).assign(scope="cold"))
            G2.excluded = excl_all
    rnd = np.random.default_rng(0).random(cos_f.shape).astype(np.float32) + 1e-6
    emit("random", rnd)
    emit("text", cos_f)
    emit("text_noband", cos_t)
    # ctl|own: history albums of the same band, popularity tie-break
    hb = np.zeros((len(cases), len(uniq)), np.float32)
    for i, c in enumerate(cases):
        for h in c.history:
            j = G2.ent_index.get(h)
            b = bands[j] if j is not None else BAND.get(h)
            k = uniq.get_loc(b) if b in uniq else None
            if k is not None: hb[i, k] += 1
    own = hb[:, codes] + (np.log1p(G2.pop) / (10 * np.log1p(G2.pop.max() + 1)))[None, :] + 1e-6
    emit("ctl|own", own.astype(np.float32))
    # band-unit RP3beta, each album scored by its band
    Gb = band_graph
    Hb = Gb.hist([[G2.attrs.band.get(h, BAND.get(h, "")) if h in G2.ent_index else BAND.get(h, "") for h in c.history] for c in cases])
    sb = rp3beta(Gb, Hb, [Gb.fan_index.get(c.fan, -1) if c.fan != W.person else -1 for c in cases], 0.5, 0.25)
    bi = np.array([Gb.ent_index.get(b, -1) for b in bands])
    br = np.where(bi[None, :] >= 0, sb[:, np.maximum(bi, 0)], 0).astype(np.float32)
    emit("bandrp3", br, ("cold",))
    for wn, w in WINDOWS.items():
        p = np.asarray(popularity(G2, H[:1], selves[:1], w)[0], np.float64)
        emit(f"pop|w={wn}", np.broadcast_to(p.astype(np.float32), cos_f.shape), ("all",))
        bsum = np.bincount(codes, weights=p * warm, minlength=len(uniq)); bcnt = np.bincount(codes, weights=warm.astype(float), minlength=len(uniq))
        bmean = np.where(bcnt > 0, bsum / np.maximum(bcnt, 1), 0)[codes]
        for lam in LAMS:
            bt = np.where(warm, p, lam * bmean)
            if lam == 1.0:
                emit(f"bandpop|w={wn}", np.broadcast_to(bt.astype(np.float32), cos_f.shape), ("cold",))
            emit(f"bt|w={wn},lam={lam}", np.broadcast_to(bt.astype(np.float32), cos_f.shape), ("all",))
            for g in GAMMAS:
                emit(f"bt+text|w={wn},lam={lam},g={g}", (np.log1p(bt)[None, :] + g * cos_f + 1e-6).astype(np.float32), ("all", "cold") if lam == 1.0 else ("all",))
    r = pd.concat(out); r["T"] = T; r["pop"] = tag
    return r

if __name__ == "__main__":
    which = sys.argv[1] if len(sys.argv) > 1 else "fan"
    allrows = []
    if which == "fan":
        for name, T in (("T1", "2026-07-01"), ("T2", "2026-04-01"), ("T3", "2026-01-01")):
            t0 = time.time()
            T = ek.ms(T)
            G2, cold = extend(ek.as_of(W, T, "album"))
            cases = ek.fan_cases(W, G2)
            Gb = ek.as_of(W, T, "band")
            r = pd.concat([run(G2, cold, cases[i:i + 60], Gb, "fan", name) for i in range(0, len(cases), 60)])
            r["r0"] = r.fan.isin(R0)
            allrows.append(r)
            print(name, len(cases), "cases,", cold.sum(), "cold candidates,", len(G2.ents) - cold.sum(), "warm;", round(time.time() - t0), "s", flush=True)
    else:
        strict = which == "person_strict"
        bands = {}
        for G, c in ek.person_cases(W, "album", strict=strict):
            G2, cold = extend(G)
            r = run(G2, cold, [c], ek.as_of(W, c.origin, "band", strict=strict), "person", str(pd.Timestamp(c.origin, unit="ms").date()))
            allrows.append(r)
            print(pd.Timestamp(c.origin, unit="ms").date(), c.tag, len(c.targets), "targets", cold.sum(), "cold candidates", flush=True)
    pd.concat(allrows).to_parquet(f"{OUT}/rows_{which}.parquet")
