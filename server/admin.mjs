// The operator's commands (spec 006): the list of fans and their tokens, and the archive's checksum for the restore drill.
// There is no admin route; these run by hand inside the container, beside the data, and never as a deploy or start command
// (a token is printed once, and a platform keeps what a deploy prints):
//   railway ssh, then: node server/admin.mjs add-fan <username> <fanId> | replace-token <fanId> | delete-fan <fanId> | list | fans | misfits | check [from to] | check-bucket
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { fromEnv } from "./bucket.mjs";
import { CHUNK, compareCopy } from "./seal.mjs";
import { State } from "./state.mjs";
import { Ask } from "./ask.mjs";
import { FOLDER, Links } from "./serve.mjs";

const USAGE = "usage: node server/admin.mjs add-fan <username> <fanId> | replace-token <fanId> | delete-fan <fanId> | list | fans | misfits | check [from to] | check-bucket | ask night|train | back lists|scenes|like|vectors";
const id = (v) => (/^\d{1,15}$/.test(v ?? "") ? Number(v) : null);

/** One command; the exit code. `out` gets the lines: a token is printed once, here, and nowhere else. */
export function run(argv, { state, archive, out = console.log, dataDir = null, bucket = null, ask = null }) {
  const [cmd, a, b] = argv;
  try {
    if (cmd === "add-fan" && a && id(b) !== null && argv.length === 3) {
      const token = state.addFan(a, id(b));
      out(`Listed ${a} (${id(b)}). The token, shown this once:`); out(token);
    } else if (cmd === "replace-token" && id(a) !== null && argv.length === 2) {
      const token = state.replaceToken(id(a));
      out(`The old token for ${id(a)} no longer works. The new one, shown this once:`); out(token);
    } else if (cmd === "delete-fan" && id(a) !== null && argv.length === 2) {
      const gone = state.deleteFan(id(a));
      // Every kept folder (AC-22): the server's own, through its link or not, and every run taken; nothing puts them back.
      if (dataDir) for (const dir of ["recs", "scenes", "recs.own", "scenes.own", ...["lists", "scenes"].flatMap((k) => { try { return fs.readdirSync(path.join(dataDir, "taken", k)).map((r) => path.join("taken", k, r)); } catch { return []; } })]) fs.rmSync(path.join(dataDir, dir, `${id(a)}.json`), { force: true });
      out(`Removed fan ${id(a)}: the token, ${gone.heard} heard marks, their list and scene scores. The crawl's copy of their public collection is not touched.`);
    } else if (cmd === "list" && argv.length === 1) {
      for (const f of state.fans()) out(`${f.fanId}\t${f.username}\t${new Date(f.createdAt).toISOString().slice(0, 10)}`);
    } else if (cmd === "fans" && argv.length === 1) {
      out(state.fanIds().join(","));   // for the nightly (ml/service/nightly-server.sh)
    } else if (cmd === "misfits" && argv.length === 1) {
      for (const m of state.misfits()) out(JSON.stringify(m));   // spec 034 AC-7: a line each, for the atlas's next build
    } else if (cmd === "check" && (argv.length === 1 || (argv.length === 3 && id(a) !== null && id(b) !== null))) {
      const c = archive.check(...(argv.length === 3 ? [id(a), id(b)] : []));
      out(`${c.count} answers, ids ${c.minId} to ${c.maxId}, checksum ${c.sha}`);
    } else if (cmd === "check-bucket" && argv.length === 1) {
      // Spec 022 AC-2: the bucket's figure beside the archive's (the Mac's own check against its ledger went with its tools, 2026-12-03). Asynchronous, unlike the rest.
      if (!bucket) { out("No bucket is set."); return 2; }
      return compareCopy(bucket, "The server", (c) => { const r = archive.check(c * CHUNK, c * CHUNK + CHUNK - 1); return { count: r.count, rollup: r.sha }; })
        .then((r) => { r.lines.forEach((l) => out(l)); return r.ok ? 0 : 1; }, (e) => { out(String(e.message ?? e)); return 2; });
    } else if (cmd === "ask" && ["night", "train"].includes(a) && argv.length === 2) {
      if (!ask) { out("The jobs are not on (BANDPASS_JOBS)."); return 2; }
      return ask.write(a).then((x) => { out(`Asked ${x.run}, up to answer ${x.upto}.`); return 0; }, (e) => { out(String(e.message ?? e)); return 2; });
    } else if (cmd === "back" && Object.hasOwn(FOLDER, a ?? "") && argv.length === 2 && dataDir) {
      // A kind nothing was ever taken of has no folder yet: then there is nothing before, said as that.
      const taken = (() => { try { return fs.readdirSync(path.join(dataDir, "taken", a), { withFileTypes: true }); } catch { return []; } })();
      const order = taken.filter((e) => e.isDirectory()).map((e) => state.run(e.name)).filter(Boolean).sort((x, y) => y.askedAt - x.askedAt).map((r) => r.id);
      out(`${a}: ${new Links(dataDir).back(a, order)} is in service again.`);
    } else { out(USAGE); return 2; }
    return 0;
  } catch (e) { out(String(e.message ?? e)); return 2; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const DATA = process.env.DATA_DIR ?? "/data";
  const state = new State(new DatabaseSync(path.join(DATA, "state.db"))), bucket = fromEnv(process.env, process.env.BANDPASS_R2_ARCHIVE ?? "bandpass-archive");
  const mode = process.env.BANDPASS_JOBS === "serve" ? "serve" : "off", work = fromEnv(process.env, process.env.BANDPASS_R2_WORK ?? "bandpass-work");
  const ask = bucket && work && mode !== "off" ? new Ask({ state, archive: bucket, work, dataDir: DATA, mode }) : null;
  process.exit(await run(process.argv.slice(2), { state, archive: new Archive(new DatabaseSync(path.join(DATA, "archive.db"))), dataDir: DATA, bucket, ask }));
}
