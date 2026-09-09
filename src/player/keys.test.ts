import { describe, expect, it } from "vitest";
import { describeKey, labelKey } from "./keys";

const ev = (key: string, mods: Partial<Pick<KeyboardEvent, "shiftKey" | "ctrlKey" | "altKey" | "metaKey">> = {}) => ({ key, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, ...mods }) as KeyboardEvent;

describe("describeKey: one string per key press (2026-09-09)", () => {
  it.each([
    [ev(" "), "Space"],
    [ev("ArrowLeft"), "ArrowLeft"],
    [ev("ArrowLeft", { shiftKey: true }), "Shift+ArrowLeft"],
    [ev("a"), "A"],
    [ev("A", { shiftKey: true }), "Shift+A"],
    [ev("5"), "5"],
    [ev("a", { metaKey: true }), "Meta+A"],
    [ev("k", { ctrlKey: true, altKey: true }), "Ctrl+Alt+K"],
    [ev("Escape"), "Escape"],
  ])("%j → %s", (e, expected) => {
    expect(describeKey(e)).toBe(expected);
  });
  it("names no bare modifier and nothing unprintable", () => {
    expect(describeKey(ev("Shift", { shiftKey: true }))).toBeNull();
    expect(describeKey(ev("Meta", { metaKey: true }))).toBeNull();
    expect(describeKey(ev("Dead"))).toBeNull();
    expect(describeKey(ev("Unidentified"))).toBeNull();
  });
});

describe("labelKey: how a binding reads", () => {
  it.each([
    ["Space", "Space"],
    ["ArrowLeft", "←"],
    ["ArrowRight", "→"],
    ["ArrowUp", "↑"],
    ["ArrowDown", "↓"],
    ["Shift+ArrowRight", "Shift + →"],
    ["Meta+K", "⌘ + K"],
    ["Ctrl+Alt+K", "Ctrl + Alt + K"],
  ])("%s → %s", (binding, label) => {
    expect(labelKey(binding)).toBe(label);
  });
});
