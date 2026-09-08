import { describe, expect, it } from "vitest";
import { SCHEDULER } from "./config";

describe("scheduler defaults (docs/tech/decisions.md, moderate preset)", () => {
  it("pins the numbers the decision names", () => {
    expect(SCHEDULER.minIntervalMs).toBe(5_000);
    expect(SCHEDULER.hourlyBudget).toBe(120);
    expect(SCHEDULER.leaseMs).toBe(15_000);
    expect(SCHEDULER.maxQueue).toBe(200);
    expect(SCHEDULER.maxAttempts).toBe(3);
    expect(SCHEDULER.backoffBaseMs).toBe(30_000);
    expect(SCHEDULER.backoffMaxMs).toBe(15 * 60_000);
    expect(SCHEDULER.releaseTtlMs).toBe(30 * 24 * 3_600_000);
    expect(SCHEDULER.releaseCap).toBe(500);
    expect(SCHEDULER.collectionTtlMs).toBe(6 * 3_600_000);
  });
});
