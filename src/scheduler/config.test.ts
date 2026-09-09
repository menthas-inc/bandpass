import { describe, expect, it } from "vitest";
import { SCHEDULER } from "./config";

describe("scheduler defaults (docs/tech/decisions.md, tightened for 003)", () => {
  it("pins the numbers the decision names (002 AC-10, 003 AC-13)", () => {
    expect(SCHEDULER.minIntervalMs).toBe(2_000);
    expect(SCHEDULER.hourlyBudget).toBe(600);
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
