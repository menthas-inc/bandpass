// The folders the devices read (spec 022 slice C). `recs`, `scenes` and `like` in the data folder are links: to the server's own
// night's folders (`recs.own`, …) while it makes the lists, to a run's taken folder while the jobs do. A swap is one rename of a
// new link over the old, so a reader sees one folder or the other, never half; nothing that reads these paths knows.
import fs from "node:fs";
import path from "node:path";

/** What the jobs call a kind, and the folder the devices read it from. */
/** `vectors` (spec 025): the candidate model's vectors, one SQLite file a night, which /taste reads.
 *  `atlas` (spec 031): the scenes atlas, one SQLite file a week's placement, read by server/scenes.mjs.
 *  `picks` (spec 036): the week's track picks, one SQLite file, read by server/picks.mjs. */
export const FOLDER = { lists: "recs", scenes: "scenes", like: "like", vectors: "vectors", atlas: "scenes2", picks: "picks" };
const RUN = /^n-\d{8}-[0-9a-f]{8}$/;

export class Links {
  constructor(dataDir, log = console.log) { this.data = dataDir; this.log = log; }
  #at(kind) { return path.join(this.data, FOLDER[kind]); }
  #own(kind) { return `${FOLDER[kind]}.own`; }
  #place(kind, target) {
    const tmp = path.join(this.data, `.${FOLDER[kind]}.link`); fs.rmSync(tmp, { force: true });
    fs.symlinkSync(target, tmp); fs.renameSync(tmp, this.#at(kind));
  }
  /** Where a kind's link leads, as a run id or `own`; a link that leads anywhere else is none of these. */
  current(kind) {
    let t; try { t = fs.readlinkSync(this.#at(kind)); } catch { return null; }
    if (t === this.#own(kind)) return "own";
    const run = t.startsWith(`taken/${kind}/`) ? t.slice(`taken/${kind}/`.length) : null;
    return RUN.test(run ?? "") ? run : null;
  }

  /** Once: today's real folders become `.own` behind a link. Run again it changes nothing; a link leading elsewhere is put back. */
  migrate() {
    for (const kind of Object.keys(FOLDER)) {
      const at = this.#at(kind), own = path.join(this.data, this.#own(kind)); let st = null;
      try { st = fs.lstatSync(at); } catch { /* none yet */ }
      if (st?.isDirectory()) { if (fs.existsSync(own)) throw new Error(`links: ${FOLDER[kind]} and ${this.#own(kind)} are both folders`); fs.renameSync(at, own); }
      fs.mkdirSync(own, { recursive: true });
      if (st?.isSymbolicLink() && this.current(kind) === null) this.log(`links: ${FOLDER[kind]} led elsewhere, and leads to ${this.#own(kind)} again`);
      if (!st?.isSymbolicLink() || this.current(kind) === null) this.#place(kind, this.#own(kind));
    }
  }
  /** At start: in serve the newest run taken of each kind (`order(kind)`, newest first), otherwise the server's own. */
  start(mode, order) {
    for (const kind of Object.keys(FOLDER)) { const run = mode === "serve" ? order(kind)[0] : null; if (run) this.swap(kind, run); else this.#place(kind, this.#own(kind)); }
  }
  swap(kind, run) {
    if (!RUN.test(run)) throw new Error("links: not a run");
    if (!fs.statSync(path.join(this.data, "taken", kind, run), { throwIfNoEntry: false })?.isDirectory()) throw new Error(`links: ${run} is not taken`);
    this.#place(kind, `taken/${kind}/${run}`);
  }
  /** The one taken before the one in service (`order`: newest first). */
  back(kind, order) {
    const i = order.indexOf(this.current(kind)), prev = i >= 0 ? order[i + 1] : undefined;
    if (!prev) throw new Error(`links: nothing before what serves ${kind}`);
    this.swap(kind, prev); return prev;
  }
}
