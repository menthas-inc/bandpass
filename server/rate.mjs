// The crawl's adaptive rate (one call at a time). Starts at a call a second; after fifteen quiet minutes of
// work it is 15 % faster, down to a floor; trouble (a 429, a client challenge, a run of errors, answers three
// times slower than at the start) pauses it thirty minutes or the Retry-After, halves the speed, and sets a
// ceiling at 80 % of the rate that failed, which the ramp never crosses again. Errors that are all the network's (the Mac
// asleep, the tunnel down; no answer from Bandcamp at all) only pause it: they say nothing about the speed. Pure: every
// method takes `now`.
const MIN = 60_000;
const WINDOW = 50;
// Backoff stops at a call every 30 s, and the ceiling at 5 s: a failure slower than that is the host, not our rate.
const MAX_INTERVAL_MS = 30_000;
const MAX_CEILING_MS = 5_000;

const median = (xs) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

export class RateController {
  constructor(o = {}) {
    this.intervalMs = o.intervalMs ?? 1_000;
    /** Retesting the limit (2026-10-18): the earlier 429s under ~1 call/s looked like a daily cap, not a per-second one. Floor lowered to 4 calls/s to probe; trouble still pauses and caps. */
    this.floorMs = o.floorMs ?? 250;
    /** The ramp alone stops here (the person's call: 0.6 s on 2026-10-18, 1 s on 2026-10-19); a hand on the slider may go to the floor. */
    this.rampFloorMs = o.rampFloorMs ?? 1_000;
    this.stepMs = o.stepMs ?? 15 * MIN;
    this.stepFactor = o.stepFactor ?? 0.85;
    this.pauseMs = o.pauseMs ?? 30 * MIN;
    /** The smallest interval allowed since a failure: 80 % of the failing rate. */
    this.ceilingMs = o.ceilingMs ?? null;
    this.pausedUntil = o.pausedUntil ?? 0;
    this.lastCallAt = o.lastCallAt ?? null;
    this.lastStepAt = o.lastStepAt ?? null;
    this.callsSinceStep = o.callsSinceStep ?? 0;
    this.baselineMs = o.baselineMs ?? null;
    this.recent = o.recent ?? [];
    this.okTimes = o.okTimes ?? [];
    this.events = o.events ?? [];
    /** Off (the person's call, 2026-12-13): the speed is the hand's alone; trouble still pauses, but neither slows it nor sets a ceiling. */
    this.auto = o.auto ?? true;
  }
  static from(json) { return new RateController(json); }
  toJSON() { const { auto, intervalMs, floorMs, stepMs, stepFactor, pauseMs, ceilingMs, pausedUntil, lastCallAt, lastStepAt, callsSinceStep, baselineMs, recent, okTimes } = this; return { auto, intervalMs, floorMs, stepMs, stepFactor, pauseMs, ceilingMs, pausedUntil, lastCallAt, lastStepAt, callsSinceStep, baselineMs, recent, okTimes, events: this.events.slice(-50) }; }

  paused(now) { return now < this.pausedUntil; }
  /** Milliseconds until the next call may start. */
  dueIn(now) { if (this.paused(now)) return this.pausedUntil - now; return this.lastCallAt === null ? 0 : Math.max(0, this.lastCallAt + this.intervalMs - now); }
  began(now) { this.lastCallAt = now; this.lastStepAt ??= now; this.callsSinceStep++; }

  /** One answer: `outcome` ok | client (a 4xx that is an answer) | server | network | rate (429) | challenge. */
  record(r, now) {
    this.recent.push({ at: now, outcome: r.outcome, ms: r.ms });
    if (this.recent.length > WINDOW) this.recent.shift();
    if (r.outcome === "ok" && this.baselineMs === null) { this.okTimes.push(r.ms); if (this.okTimes.length >= WINDOW) this.baselineMs = median(this.okTimes); }
    if (this.paused(now)) return;
    if (r.outcome === "rate" || r.outcome === "challenge") return this.trouble(r.outcome, now, r.retryAfterMs);
    const failed = this.recent.filter((x) => x.outcome === "server" || x.outcome === "network");
    if (failed.length >= 5) return this.trouble(failed.every((x) => x.outcome === "network") ? "network" : "errors", now);
    const last = this.recent.slice(-30);
    if (this.baselineMs !== null && last.length === 30 && median(last.map((x) => x.ms)) > Math.max(3 * this.baselineMs, 2_000)) return this.trouble("slow", now);
  }
  trouble(reason, now, retryAfterMs = 0) {
    const failing = this.intervalMs;
    if (reason !== "network" && this.auto) {
      this.ceilingMs = Math.min(MAX_CEILING_MS, Math.max(this.ceilingMs ?? 0, failing / 0.8));
      this.intervalMs = Math.min(MAX_INTERVAL_MS, Math.max(this.intervalMs * 2, this.ceilingMs));
    }
    this.pausedUntil = now + Math.max(this.pauseMs, retryAfterMs);
    this.lastStepAt = this.pausedUntil; this.callsSinceStep = 0; this.recent = [];
    this.events.push({ at: now, type: "trouble", reason, failingMs: failing, intervalMs: this.intervalMs, ceilingMs: this.ceilingMs, until: this.pausedUntil });
  }
  /** The ramp: fifteen quiet minutes with at least ten calls make it faster, never past the floor or the ceiling. */
  tick(now) {
    if (!this.auto || this.paused(now) || this.lastStepAt === null || now - this.lastStepAt < this.stepMs || this.callsSinceStep < 10) return;
    const next = Math.max(this.intervalMs * this.stepFactor, this.floorMs, this.rampFloorMs, this.ceilingMs ?? 0);
    this.lastStepAt = now; this.callsSinceStep = 0;
    if (next < this.intervalMs) { this.events.push({ at: now, type: "ramp", from: this.intervalMs, intervalMs: next }); this.intervalMs = next; }
  }

  // The dashboard's hands: a manual change also restarts the ramp's clock.
  set(ms, now) { if (!Number.isFinite(ms)) return; this.intervalMs = Math.max(this.floorMs, Math.round(ms)); this.lastStepAt = now; this.callsSinceStep = 0; this.events.push({ at: now, type: "manual", intervalMs: this.intervalMs }); }
  faster(now) { this.set(this.intervalMs * 0.8, now); }
  slower(now) { this.set(this.intervalMs * 1.25, now); }
  pause(now, ms = 60 * MIN) { this.pausedUntil = now + ms; this.events.push({ at: now, type: "paused", until: this.pausedUntil }); }
  resume(now) { this.pausedUntil = 0; this.lastStepAt = now; this.events.push({ at: now, type: "resumed" }); }
  setAuto(on, now) { this.auto = on; this.lastStepAt = now; this.callsSinceStep = 0; this.events.push({ at: now, type: on ? "auto-on" : "auto-off" }); }
  resetCeiling(now) { this.ceilingMs = null; this.events.push({ at: now, type: "ceiling-reset" }); }
}
