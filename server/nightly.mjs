// The nightly job's clock and runner (spec 006 slice C): the dataset, the lists and the scene scores, built beside the
// archive by one child process a day. A cron service cannot mount this service's volume, so the clock is here. A night
// that fails leaves yesterday's files where they are (the job writes each to a temporary name and renames it).
import fs from "node:fs";
import path from "node:path";
import { spawn as spawnChild } from "node:child_process";

const SCHEMA = "create table if not exists job_run(name text not null, started_at integer not null, ms integer, outcome text, primary key(name, started_at));";
const day = (ms) => Math.floor(ms / 86_400_000);
const LIMIT_MS = 6 * 3_600_000;
/** What the job is given: the data folder and a path, not the server's keys (it needs none), and in the shadow the ask both nights run on (spec 022); its output to a file, not the platform's log (BP-6). */
export const childOptions = (env, fd, ask = null) => ({ env: { ...Object.fromEntries(["PATH", "DATA_DIR", "HOME"].filter((k) => env[k] !== undefined).map((k) => [k, env[k]])),
  ...(ask ? { UPTO: String(ask.upto), VERSION: String(ask.version), PARITY: "1" } : {}) }, stdio: ["ignore", fd, fd] });
/** `sh -c command`, its output appended to <DATA_DIR>/logs/nightly.log on the volume. */
const shell = (command, ask) => {
  const dir = path.join(process.env.DATA_DIR ?? "/data", "logs"); fs.mkdirSync(dir, { recursive: true });
  const fd = fs.openSync(path.join(dir, "nightly.log"), "a");
  const c = spawnChild("sh", ["-c", command], childOptions(process.env, fd, ask)); fs.closeSync(fd);
  return { onExit: (cb) => { c.on("exit", (code) => cb(code ?? 1)); c.on("error", () => cb(1)); }, kill: () => { c.kill("SIGKILL"); } };
};

export class Nightly {
  constructor({ db, command, spawn = shell, now = Date.now, hourUtc = 9, name = "nightly", ask = () => null }) {
    Object.assign(this, { db, command, spawn, now, hourUtc, name, ask });
    this.current = null;
    db.exec(SCHEMA);
    // A run with no outcome was running when the process died (a deploy, an out-of-memory kill): closed, and not run again that day.
    db.prepare("update job_run set outcome = 'crashed' where outcome is null").run();
  }

  /** Called every minute: starts the day's run at its hour, once, and never beside another; ends one that has run past its limit. */
  tick() {
    const now = this.now();
    if (this.current) {
      if (now - this.current.at <= LIMIT_MS) return;
      const hung = this.current; this.current = null;
      this.db.prepare("update job_run set ms = ?, outcome = 'timeout' where name = ? and started_at = ?").run(now - hung.at, this.name, hung.at);
      try { hung.child?.kill?.(); } catch { /* already gone */ }
      return;
    }
    if (new Date(now).getUTCHours() < this.hourUtc) return;
    const last = this.db.prepare("select max(started_at) at from job_run where name = ?").get(this.name).at;
    if (last !== null && day(last) === day(now)) return;
    const run = { at: now, child: null }; this.current = run;
    this.db.prepare("insert into job_run(name, started_at) values (?, ?)").run(this.name, now);
    // Only the run that is still the current one records its end: a killed job's late exit changes nothing.
    const done = (code) => {
      if (this.current !== run) return;
      this.current = null;
      this.db.prepare("update job_run set ms = ?, outcome = ? where name = ? and started_at = ?").run(this.now() - now, code === 0 ? "ok" : `exit ${code}`, this.name, now);
    };
    let ask = null; try { ask = this.ask() ?? null; } catch { /* a night without an ask runs as it always did */ }
    try { run.child = this.spawn(this.command, ask); run.child.onExit(done); } catch { done(1); }
  }

  /** The newest runs, for the operator (AC-25). */
  runs() { return this.db.prepare("select name, started_at startedAt, ms, outcome from job_run order by started_at desc limit 10").all().map((r) => ({ ...r })); }
}
