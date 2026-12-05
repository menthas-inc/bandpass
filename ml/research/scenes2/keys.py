"""An arm's keys on disk, importable without numpy: the round's driver runs in the Mac's Modal client."""
import hashlib, json


def _h(x) -> str: return hashlib.sha1(json.dumps(x, sort_keys=True).encode()).hexdigest()[:12]
def key(cfg, sample) -> str: return _h([cfg, sample])
def leaves_key(cfg) -> str: return _h([cfg["graph"], cfg["k"], cfg["leaves"]])
