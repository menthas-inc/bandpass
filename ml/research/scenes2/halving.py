"""Successive halving for the scenes round (task 5; ml/research/README.md "A search over models or settings is
successive halving"): one pass over the arms, keep the top quarter by lift among those no kill rule broke, run those
again on harder ground, drop the rest. A round reads the month's metered spend first and does not start at its line."""
from __future__ import annotations
import math, re, subprocess


def survivors(results, keep: float) -> list:
    alive = sorted((r for r in results if not r["kill"]), key=lambda r: -r["lift"])
    return alive[:max(1, math.ceil(keep * len(results)))] if alive else []


def round_(arms, run_many, spent, line: float, keep: float = 0.25) -> dict:
    usd = spent()
    if usd is None: return {"refused": "could not read the month's spend", "kept": [], "results": []}
    if usd >= line: return {"refused": f"spend ${usd} at or past the line ${line}", "kept": [], "results": []}
    results = run_many(arms)
    return {"refused": False, "spent_before": usd, "results": results, "kept": survivors(results, keep)}


def metered(text: str):
    m = re.search(r"Metered Cost:\s+([0-9.]+)", text or "")
    return float(m.group(1)) if m else None


def spend():
    """The month's metered cost, as `ml/research/watch.py` reads it; None when Modal cannot be asked."""
    try:
        r = subprocess.run(["uvx", "modal", "billing", "summary"], capture_output=True, text=True, timeout=150)
        return metered(r.stdout) if r.returncode == 0 else None
    except Exception:
        return None
