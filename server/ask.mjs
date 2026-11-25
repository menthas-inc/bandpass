// The ask (spec 022 slice B): what a run reads, named by the server before it starts. The night and the training on the jobs'
// side begin from `asks/<kind>.json` and from nothing else, and the server takes back only the run it named here.
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { CHUNK, inBucket, lists, rollups } from "./seal.mjs";

const MINUTE = 60_000, DAY = 86_400_000;
const AT = (8 * 60 + 50) * MINUTE, NIGHT = 9 * 60 * MINUTE;   // 08:50 UTC; at 09:00 both nights begin, and an ask past it is for nobody
const STALE = 2 * 60 * MINUTE;                                // the jobs' own rule for an old ask
/** What a night leaves for the next, in the shadow sent along so that both nights start from the same: name -> under the data folder. */
const CARRIED = [["gammas.json", "scenes/gammas.json"], ["levels.npz", "scenes/levels.npz"], ["ranker.txt", "recs/model/ranker.txt"], ["eval.json", "recs/model/eval.json"]];

export class Ask {
  constructor({ state, archive, work, dataDir, mode, now = Date.now, log = console.log }) { Object.assign(this, { state, archive, work, dataDir, mode, now, log, running: false }); }

  /** Called every minute: the morning's ask, and on Sundays the training's, each once. Never throws. */
  async tick() {
    const now = this.now(), day = now - now % DAY;
    if (this.mode === "off" || this.running || now < day + AT || now >= day + NIGHT) return;
    this.running = true;
    try {
      for (const kind of new Date(now).getUTCDay() === 0 ? ["night", "train"] : ["night"]) {
        if (this.state.runs().some((r) => r.kind === kind && r.askedAt >= day + AT)) continue;
        try { const a = await this.write(kind); this.log(`ask ${a.run} upto=${a.upto}`); }
        catch (e) { this.log(`ask failed ${/^(bucket|ask): /.test(e?.message) ? e.message : String(e?.code ?? e?.name ?? "error")}`); }
      }
    } finally { this.running = false; }
  }

  /** One ask, by the clock or by hand. Nothing is asked of a copy that is not whole up to the backlog's mark. */
  async write(kind) {
    if (kind !== "night" && kind !== "train") throw new Error("ask: night or train");
    const { through, chunks } = await inBucket(this.archive);
    let last = -1; while (chunks.has(last + 1)) last++;
    if (!Number.isInteger(through) || last < through) throw new Error("ask: the backlog is not whole in the bucket");
    const held = await lists(this.archive, last);
    const at = this.now(); const run = `${kind[0]}-${new Date(at).toISOString().slice(0, 10).replaceAll("-", "")}-${randomBytes(4).toString("hex")}`;
    const ask = { run, kind, asked_at: at, upto: last * CHUNK + CHUNK - 1, count: held.reduce((n, l) => n + l.count, 0), rollups: rollups(held.map((l) => l.rollup)) };
    if (kind === "night") Object.assign(ask, { fans: this.state.fanIds(), version: this.#version() });
    if (kind === "night" && this.mode === "shadow") ask.state = await this.#carry(run);
    await this.work.put(`asks/${kind}.json`, Buffer.from(JSON.stringify(ask)));
    // Last: a run is here once its ask is there. A server killed before this has asked nothing, and asks again; the newer ask is the one read.
    this.state.addRun({ id: run, kind, version: ask.version ?? null, askedAt: at, upto: ask.upto, fans: ask.fans });
    return ask;
  }

  /** In the shadow, the ask the server's own night runs on; null when there is none it should (nightly.mjs then runs as it always did). */
  today() {
    if (this.mode !== "shadow") return null;
    const r = this.state.runs().find((x) => x.kind === "night" && x.outcome === null && this.now() - x.askedAt < STALE);
    return r ? { run: r.id, upto: r.upto, version: r.version } : null;
  }

  async #carry(run) {
    const sent = [];
    for (const [name, rel] of CARRIED) {
      const file = path.join(this.dataDir, rel);
      let body, at; try { body = fs.readFileSync(file); at = Math.round(fs.statSync(file).mtimeMs); } catch (e) { if (e.code === "ENOENT") continue; throw e; }
      await this.work.put(`asks/${run}/state/${name}`, body);
      sent.push({ name, size: body.length, sha256: createHash("sha256").update(body).digest("hex"), at });
    }
    return sent;
  }
  /** One past the greatest release number any run was given and any folder holds, so a number is never used twice. */
  #version() {
    let held = []; try { held = fs.readdirSync(path.join(this.dataDir, "dataset")); } catch { /* none yet */ }
    return Math.max(0, this.state.maxVersion(), ...held.map((n) => Number(/^v(\d{1,9})$/.exec(n)?.[1] ?? 0))) + 1;
  }
}
