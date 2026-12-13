// The adaptive rate: starts at a call a second, speeds up every fifteen quiet minutes, backs off hard on
// trouble and never again goes past 80 % of the rate that failed. Run: node --test ml/
import { test } from "node:test";
import assert from "node:assert/strict";
import { RateController } from "./rate.mjs";

const MIN = 60_000;
const work = (r, from, to, every = 1_000, ms = 200) => { for (let t = from; t < to; t += every) { r.began(t); r.record({ outcome: "ok", ms }, t); r.tick(t); } };

test("starts at one call a second and spaces calls by the interval; the ramp's floor is 4 calls/s (limit being retested 2026-10-18)", () => {
  const r = new RateController();
  assert.equal(r.intervalMs, 1_000);
  assert.equal(r.floorMs, 250);
  assert.equal(r.dueIn(0), 0);
  r.began(0);
  assert.equal(r.dueIn(400), 600);
  assert.equal(r.dueIn(1_000), 0);
});

test("fifteen quiet working minutes make it 15 % faster, down to the floor; idle minutes do not count", () => {
  const r = new RateController({ floorMs: 200, rampFloorMs: 0 });
  r.tick(20 * MIN); // idle: no calls, no ramp
  assert.equal(r.intervalMs, 1_000);
  work(r, 20 * MIN, 35 * MIN + 1_000);
  assert.equal(r.intervalMs, 850);
  const s = new RateController({ intervalMs: 210, floorMs: 200, rampFloorMs: 0 });
  work(s, 0, 16 * MIN, 210);
  assert.equal(s.intervalMs, 200);
});

test("a 429 or a challenge pauses thirty minutes (or the Retry-After), halves the speed and sets a ceiling at 80 % of the failing rate", () => {
  const r = new RateController({ intervalMs: 400, floorMs: 200, rampFloorMs: 0 });
  r.began(0);
  r.record({ outcome: "rate", ms: 100, retryAfterMs: 45 * MIN }, 0);
  assert.equal(r.dueIn(MIN), 44 * MIN);
  assert.equal(r.intervalMs, 800);
  assert.equal(r.ceilingMs, 500);
  assert.equal(r.events.at(-1).type, "trouble");
  assert.equal(r.events.at(-1).reason, "rate");
  // Ramping back never goes under the ceiling.
  work(r, 45 * MIN, 200 * MIN, 800);
  assert.equal(r.intervalMs, 500);
  const c = new RateController();
  c.record({ outcome: "challenge", ms: 100 }, 0);
  assert.equal(c.dueIn(0), 30 * MIN);
});

test("five failures in the last fifty calls, or a median three times slower than the start, is trouble too", () => {
  const r = new RateController();
  for (let i = 0; i < 45; i++) r.record({ outcome: "ok", ms: 200 }, i * 1_000);
  for (let i = 0; i < 4; i++) r.record({ outcome: "server", ms: 200 }, 50_000 + i);
  assert.equal(r.events.length, 0);
  r.record({ outcome: "network", ms: 200 }, 60_000);
  assert.equal(r.events.at(-1).reason, "errors");
  const s = new RateController();
  for (let i = 0; i < 50; i++) s.record({ outcome: "ok", ms: 300 }, i * 1_000);
  for (let i = 0; i < 30; i++) s.record({ outcome: "ok", ms: 2_500 }, 100_000 + i * 1_000);
  assert.equal(s.events.at(-1).reason, "slow");
});

test("network errors alone (the Mac asleep, the tunnel down) pause the crawl and leave its speed and ceiling as they were", () => {
  // 2026-11-20 to 23: the lid shut, dark wakes failed a call or two each; slowed to 30 s with a 5 s ceiling, the crawl
  // came back crippled until a hand reset it.
  const r = new RateController();
  for (let round = 0; round < 20; round++) {
    const t = r.pausedUntil + 1;
    for (let i = 0; i < 5; i++) { r.began(t); r.record({ outcome: "network", ms: 200 }, t); }
  }
  assert.equal(r.events.filter((e) => e.type === "trouble" && e.reason === "network").length, 20);
  assert.equal(r.dueIn(r.pausedUntil - 30 * MIN), 30 * MIN);
  assert.equal(r.intervalMs, 1_000);
  assert.equal(r.ceilingMs, null);
});

test("a long run of the host's own errors backs off to a call every 30 s at most, and its ceiling stops at 5 s", () => {
  const r = new RateController();
  for (let round = 0; round < 20; round++) {
    const t = r.pausedUntil + 1;
    for (let i = 0; i < 5; i++) { r.began(t); r.record({ outcome: "server", ms: 200 }, t); }
  }
  assert.equal(r.intervalMs, 30_000);
  assert.equal(r.ceilingMs, 5_000);
  work(r, r.pausedUntil, r.pausedUntil + 5 * 60 * MIN, 30_000);
  assert.equal(r.intervalMs, 5_000);
});

test("a 404 is an answer, not trouble", () => {
  const r = new RateController();
  for (let i = 0; i < 60; i++) r.record({ outcome: "client", ms: 200 }, i * 1_000);
  assert.equal(r.events.length, 0);
});

test("manual controls: faster, slower, set, pause, resume, reset the ceiling; the state survives a restart", () => {
  const r = new RateController({ floorMs: 100 });
  r.faster(0); assert.equal(r.intervalMs, 800);
  r.slower(0); assert.equal(r.intervalMs, 1_000);
  r.set(300, 0); assert.equal(r.intervalMs, 300);
  r.set(10, 0); assert.equal(r.intervalMs, 100);
  r.pause(0, 10 * MIN); assert.equal(r.dueIn(0), 10 * MIN);
  r.resume(0); assert.equal(r.dueIn(0), 0);
  r.record({ outcome: "rate", ms: 1 }, 0);
  assert.ok(r.ceilingMs);
  r.resetCeiling(0); assert.equal(r.ceilingMs, null);
  const again = RateController.from(JSON.parse(JSON.stringify(r.toJSON())));
  assert.equal(again.intervalMs, r.intervalMs);
  assert.equal(again.dueIn(0), r.dueIn(0));
});

test("a manual speed never goes under the floor, and a value that is not a number is ignored", () => {
  const r = new RateController();
  r.set(100, 0); assert.equal(r.intervalMs, r.floorMs);
  r.set(2_000, 0); r.set(Number(undefined), 0); assert.equal(r.intervalMs, 2_000);
});

test("the ramp stops at 1 s (the person's call, 2026-10-19; 0.6 s on 2026-10-18); a faster speed set by hand is kept", () => {
  const r = new RateController({ intervalMs: 1_100 });
  work(r, 0, 16 * MIN, 1_200);
  assert.equal(r.intervalMs, 1_000);
  work(r, 16 * MIN, 32 * MIN, 1_200);
  assert.equal(r.intervalMs, 1_000);
  r.set(400, 32 * MIN);
  work(r, 32 * MIN, 48 * MIN, 1_000);
  assert.equal(r.intervalMs, 400);
});

test("auto-adjust off: the ramp holds the speed, trouble pauses but neither slows it nor sets a ceiling; the switch survives a restart", () => {
  const r = new RateController({ intervalMs: 2_500 });
  r.setAuto(false, 0); assert.equal(r.auto, false);
  work(r, 0, 32 * MIN, 2_500);
  assert.equal(r.intervalMs, 2_500);
  r.record({ outcome: "challenge", ms: 1 }, 32 * MIN);
  assert.ok(r.paused(32 * MIN + 1));
  assert.equal(r.intervalMs, 2_500); assert.equal(r.ceilingMs, null);
  const again = RateController.from(JSON.parse(JSON.stringify(r.toJSON())));
  assert.equal(again.auto, false);
  r.setAuto(true, 40 * MIN); r.resume(40 * MIN); work(r, 40 * MIN, 56 * MIN, 2_500);
  assert.ok(r.intervalMs < 2_500);
});
