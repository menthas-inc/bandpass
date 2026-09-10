import { beforeEach, describe, expect, it } from "vitest";
import { fanIdOf, rememberFans, resetFanDirectory, slugOf } from "./fanDirectory";

describe("the page session's fan directory (2026-09-10)", () => {
  beforeEach(() => resetFanDirectory());
  it("maps a fan's slug to their id, case-insensitively, refuses junk, and is cleared on reset", () => {
    rememberFans([{ id: 7, slug: "SomeFan" }, { id: 8, slug: "other-fan_1" }, { id: 9, slug: "not a slug!" }, { id: -1, slug: "neg" }]);
    expect(fanIdOf("somefan")).toBe(7);
    expect(fanIdOf("SOMEFAN")).toBe(7);
    expect(fanIdOf("other-fan_1")).toBe(8);
    expect(fanIdOf("not a slug!")).toBeUndefined();
    expect(fanIdOf("neg")).toBeUndefined();
    expect(fanIdOf(null)).toBeUndefined();
    resetFanDirectory();
    expect(fanIdOf("somefan")).toBeUndefined();
  });
});

describe("slugOf (009)", () => {
  it("answers the slug for a remembered id and nothing for an unknown one", () => {
    resetFanDirectory();
    rememberFans([{ id: 5, slug: "Five" }]);
    expect(slugOf(5)).toBe("five");
    expect(slugOf(6)).toBeUndefined();
  });
});
