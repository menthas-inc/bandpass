"""Stored crawl answers as text (ml/AFTER-R3.md): the crawl service stores bodies deflated since 2026-10-19; older rows are
plain text. Every reader goes through here. Stdlib only, so host scripts can use it too.

    from lib.body import text, connect
    con = connect(path)                       # read-only; SQL gets unz(body) for json_extract / json_each
    for (b,) in con.execute("select body from responses"): json.loads(text(b))
"""
import sqlite3, zlib


def text(b):
    """A stored body as str, deflated (bytes) or plain (str)."""
    return zlib.decompress(b).decode("utf-8") if isinstance(b, (bytes, bytearray, memoryview)) else b


def connect(path: str, uri_args: str = "mode=ro") -> sqlite3.Connection:
    con = sqlite3.connect(f"file:{path}?{uri_args}", uri=True)
    con.create_function("unz", 1, text, deterministic=True)
    return con


if __name__ == "__main__":
    con = sqlite3.connect(":memory:"); con.create_function("unz", 1, text, deterministic=True)
    con.execute("create table responses(body text)")
    con.executemany("insert into responses values (?)", [('{"a":1}',), (zlib.compress(b'{"a":2}'),)])
    assert [r[0] for r in con.execute("select json_extract(unz(body), '$.a') from responses")] == [1, 2]
    assert text(zlib.compress("é".encode())) == "é" and text("x") == "x"
    print("self-check ok")
