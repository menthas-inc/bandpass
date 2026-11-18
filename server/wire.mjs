// The upload's checksums (spec 006, impl-spec "The crawl upload"), shared by the server and the Mac's uploader
// (ml/crawler/upload.mjs). A row's checksum is of its stripped text, never of the deflated bytes: deflate's output
// can differ between zlib versions, the text cannot.
import { createHash } from "node:crypto";

/** A request this server will not act on: the status to answer with, and words that name ids and fields, never a body. */
export class Refused extends Error { constructor(status, message) { super(message); this.status = status; } }

export const sha = (text) => createHash("sha256").update(text, "utf8").digest("hex");
/** One checksum for a batch: the lines `id:sha`, in id order. */
export const batchSha = (rows) => sha([...rows].sort((a, b) => a.id - b.id).map((r) => `${r.id}:${r.sha}\n`).join(""));
