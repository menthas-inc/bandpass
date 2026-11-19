// Test rows for the server's tests. Placeholder ids and text only.
import fs from "node:fs";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { sha } from "./wire.mjs";

/** A wire row as the Mac sends it: the text deflated and base64, the checksum of the text. */
export const row = (id, text = JSON.stringify({ n: id }), o = {}) => ({
  id, endpoint: "band_details", key: `band_details {"band_id":${id}}`, params: JSON.stringify({ band_id: id }), fetched_at: 1_000 + id, status: 200, ms: 120,
  outcome: "ok", requesters: ["ring1"], priority: 3, body: deflateSync(text).toString("base64"), sha: sha(text), ...o,
});

/**
 * A Like this index (spec 020) as the night writes it, under another name and renamed. The schema is read out of
 * ml/dataset/like_index.py, so the route's tests and the step that builds the real file cannot drift apart.
 * `ents`: { id, type = "a", item = id * 10, title = "T<id>", artist, band, label, art, released, track }; `buys`: [ent, fan, day].
 */
export function likeIndex(file, { ents, buys, tracks = [], builtAt = 20_000 * 86_400 }) {
  const schema = /SCHEMA = """([\s\S]*?)"""/.exec(fs.readFileSync(new URL("../ml/dataset/like_index.py", import.meta.url), "utf8"))[1];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`; fs.rmSync(tmp, { force: true });
  const db = new DatabaseSync(tmp); db.exec(schema); db.exec("begin");
  const fans = new Map(); for (const [e] of buys) fans.set(e, (fans.get(e) ?? 0) + 1);
  const ent = db.prepare("insert into ent values (?,?,?,?,?,?,?,?,?,?,?)");
  for (const e of ents) ent.run(e.id, e.type ?? "a", e.item ?? e.id * 10, e.title === undefined ? `T${e.id}` : e.title, e.artist ?? null, e.band ?? null, e.label ?? null, e.art ?? null, e.released ?? null, fans.get(e.id) ?? 0, e.track ?? null);
  const b = db.prepare("insert into buys values (?,?,?)"); const o = db.prepare("insert into owns values (?,?,?)");
  for (const [e, fan, at] of buys) { b.run(e, fan, at); o.run(fan, at, e); }
  const tr = db.prepare("insert into track values (?,?)"); for (const [id, e] of tracks) tr.run(id, e);
  db.prepare("insert into meta values (?,?,?)").run(builtAt, "like@020.1", new Set(buys.map((x) => x[1])).size);
  db.exec("commit"); db.close();
  fs.renameSync(tmp, file);
}
