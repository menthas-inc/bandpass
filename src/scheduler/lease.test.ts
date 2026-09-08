import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { SCHEDULER } from "./config";
import { claimLease, releaseLease } from "./lease";
import { readState, writeState } from "./store";
import { emptyState } from "./queue";

describe("lease helpers (003 AC-5, shared by the executor and the walk)", () => {
  beforeEach(() => fakeBrowser.reset());
  it("claims a free lease and confirms it, refuses a live foreign lease, takes an expired one", async () => {
    expect(await claimLease("a", 1_000)).toBe(true);
    expect((await readState()).lease).toEqual({ holder: "a", until: 1_000 + SCHEDULER.leaseMs });
    expect(await claimLease("b", 2_000)).toBe(false);
    expect(await claimLease("a", 2_000)).toBe(true); // renew own
    expect(await claimLease("b", 2_000 + SCHEDULER.leaseMs + 1)).toBe(true); // a renewed at 2 000
  });
  it("releases only its own lease", async () => {
    await writeState({ ...emptyState(), lease: { holder: "a", until: 10_000 } });
    await releaseLease("b");
    expect((await readState()).lease?.holder).toBe("a");
    await releaseLease("a");
    expect((await readState()).lease).toBeNull();
  });
});
