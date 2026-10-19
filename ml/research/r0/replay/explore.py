import sys, os; sys.path.insert(0, "/work"); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sim, run, datetime as dt
W = sim.world_from_export()
ev = run.eval_fans(W); fc = sim.fan_cases(W, ev, run.FAN_T)
print("world fans", len(W.pages), "lists", len(W.lists), "eval close fans", len(ev), "fan cases", len(fc), "mean targets", sum(len(c.targets) for c in fc)/max(1,len(fc)))
Wr = W.without(ev)
for T, seeds, c in sim.person_cases(Wr, run.origins(), ship_ms=run.SHIP_MS):
    mT = sim.month_of(T); U = sim.universe(Wr, mT)
    # full-world reach ceiling: every page fetched
    print(dt.datetime.utcfromtimestamp(T/1000).date(), "seeds", len(seeds), "lists", sum(1 for s in seeds if s in W.lists), "targets", len(c.targets), "U", len(U), "reach@U(full world)", round(sum(t in U for t in c.targets)/len(c.targets), 3))
