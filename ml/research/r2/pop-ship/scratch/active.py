import pickle, sys
sys.path.insert(0,"/work"); sys.path.insert(0,"/work/research/r2/pop-ship")
from lib import evalkit as ek
import pops
W=pickle.load(open("/work/research/r2/pop-ship/world.pkl","rb")); P=pops.page_edges(W)
for T in ek.cart_origins(W,"2026-01-01"):
    G=ek.as_of(W,T,"album",strict=True); e=P[(P.t<T)&P.fan.isin(G.fan_index)]
    print(ek.pd.Timestamp(T,unit="ms").date(), "fans", len(G.fans), "active 60d", e[e.t>=T-60*ek.DAY].fan.nunique(), "active 14d", e[e.t>=T-14*ek.DAY].fan.nunique())
