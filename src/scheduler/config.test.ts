import { describe, expect, it } from "vitest";
import { SCHEDULER } from "./config";

describe("scheduler defaults (docs/tech/decisions.md, tightened for 003)", () => {
  it("pins the numbers the decision names (002 AC-10, 003 AC-13)", () => {
    expect(SCHEDULER.minIntervalMs).toBe(2_000);
    expect(SCHEDULER.hourlyBudget).toBe(2000); // 2026-09-14, the person's call: no rate limit observed in two weeks at 1,000
    expect(SCHEDULER.leaseMs).toBe(15_000);
    expect(SCHEDULER.maxQueue).toBe(1_500);
    expect(SCHEDULER.maxAttempts).toBe(3);
    expect(SCHEDULER.backoffBaseMs).toBe(30_000);
    expect(SCHEDULER.backoffMaxMs).toBe(15 * 60_000);
    expect(SCHEDULER.releaseTtlMs).toBe(30 * 24 * 3_600_000);
    expect(SCHEDULER.releaseCap).toBe(2_000); // raised for the grids (005, decisions.md 2026-09-09)
    expect(SCHEDULER.collectionTtlMs).toBe(6 * 3_600_000);
  });
  it("pins the 003 windows and caps (AC-6, AC-12, AC-15)", () => {
    expect(SCHEDULER.walkWindowMs).toBe(30 * 24 * 3_600_000);
    expect(SCHEDULER.walkCap).toBe(5_000);
    expect(SCHEDULER.collectorsIdsCap).toBe(5_000);
    expect(SCHEDULER.collectorsPageCap).toBe(2); // was 10; tweak 2026-09-09
    expect(SCHEDULER.userIntervalMs).toBe(1_000);
    expect(SCHEDULER.collectorsPageSize).toBe(500);
    expect(SCHEDULER.collectorsBudgetBytes).toBe(20 * 1024 * 1024);
    expect(SCHEDULER.seenCap).toBe(20_000);
    expect(SCHEDULER.renderCap).toBe(800);
    expect(SCHEDULER.loadStallMs).toBe(15_000);
    expect(SCHEDULER.seenAfterSeconds).toBe(3); // was 10; the person, 2026-09-09
  });
});

describe("009 recommendations defaults", () => {
  it("pins the listen log's bounds and the band store's (027: the collection pass's own numbers are gone with it)", () => {
    expect(SCHEDULER.listenCap).toBe(5_000);
    expect(SCHEDULER.listenMaxAgeMs).toBe(180 * 24 * 3_600_000);
    for (const gone of ["recommendIntervalMs", "passReserve", "fanFreshMs", "fanNoDataMs", "recommendEarlyFans", "graphBudgetBytes", "fanPageCount", "ownFreshMs", "bandInterleave", "recommendExplore"]) expect(SCHEDULER).not.toHaveProperty(gone);
    // 010: the band phase and the band store (2026-09-14).
    expect(SCHEDULER.bandDailyCap).toBe(300);
    expect(SCHEDULER.bandKeep).toBe(20);
    expect(SCHEDULER.bandCap).toBe(2_000);
    expect(SCHEDULER.bandBudgetBytes).toBe(10 * 1024 * 1024);
    expect(SCHEDULER.bandFreshActiveMs).toBe(24 * 3_600_000);
    expect(SCHEDULER.bandFreshQuietMs).toBe(7 * 24 * 3_600_000);
    expect(SCHEDULER.bandActiveWindowMs).toBe(90 * 24 * 3_600_000);
  });
});
