// Test rows for the server's tests. Placeholder ids and text only.
import { deflateSync } from "node:zlib";
import { sha } from "./wire.mjs";

/** A wire row as the Mac sends it: the text deflated and base64, the checksum of the text. */
export const row = (id, text = JSON.stringify({ n: id }), o = {}) => ({
  id, endpoint: "band_details", key: `band_details {"band_id":${id}}`, params: JSON.stringify({ band_id: id }), fetched_at: 1_000 + id, status: 200, ms: 120,
  outcome: "ok", requesters: ["ring1"], priority: 3, body: deflateSync(text).toString("base64"), sha: sha(text), ...o,
});
