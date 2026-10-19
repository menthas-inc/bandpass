"""A6 (prereg amendment 1): direction 2's corrections. Ranker-exposure bound from the as-of SHIP universe; first-play
timing against the listen log's left boundary; what is known of the 4 unexposed albums."""
import sys, pickle, json, collections
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import lib.evalkit as ek
from lib.bpdata import load_export
W = pickle.load(open("/work/research/r1/loop/world.pkl", "rb"))
P = pd.read_csv("/work/research/r1/loop/e1_purchases.csv")
x = load_export(); L = x.listens
G = ek.as_of(W, ek.SHIP, "album")
A = P.groupby("album").agg(exposed=("exposed", "any"), ff=("followed_fan", "any"), t=("t", "min"), h=("first_play_h", "max"), seen_bulk=("seen_bulk", "any"))
A["in_U"] = [a in G.ent_index for a in A.index]
ex = A[A.exposed]
print(f"exposed albums {len(ex)}; in the as-of SHIP universe (the ranker could have shown them) {int(ex.in_U.sum())}; not in it {int((~ex.in_U).sum())}")
print("so ranker exposure is between 0 and", int(ex.in_U.sum()), "of", len(A), "albums")
start = L["at"].min(); cart = P.t.min()
print(f"listen log starts {(cart - start)/3.6e6:.1f} h before the first post-ship purchase")
print("first play to purchase, hours (albums):", pd.cut(ex.h, [0, 1, 3, 6, 12, 18, 24.3]).value_counts().sort_index().to_dict())
print("share of exposed albums first played in the log's first 6 h (could have been played earlier):", round(float((ex.h > (cart - start)/3.6e6 - 6).mean()), 2))
un = A[~A.exposed]
print("unexposed albums:", len(un), "in universe", int(un.in_U.sum()), "seen in bulk", int(un.seen_bulk.sum()), "followed-fan route", int(un.ff.sum()))
