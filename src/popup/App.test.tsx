import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { App, describeTab } from "./App";
import { getSettings } from "../storage/settings";

describe("describeTab", () => {
  it.each([
    [{ kind: "feed", stories: 12, mounted: true }, "Feed · 12 stories"],
    [{ kind: "feed", stories: 1, mounted: true }, "Feed · 1 story"],
    [{ kind: "feed", stories: 12, mounted: false }, "Feed · Bandpass is off"],
    [{ kind: "feed-unreadable" }, "Feed · can't read this page"],
    [{ kind: "bandcamp" }, "Bandcamp · not the feed"],
    [undefined, "Not Bandcamp"],
  ] as const)("%j → %s", (state, text) => {
    expect(describeTab(state as never, true)).toBe(text);
  });
  it("says off when the switch is off even if a stale mount is reported", () => {
    expect(describeTab({ kind: "feed", stories: 3, mounted: true }, false)).toBe("Feed · Bandpass is off");
  });
});

describe("App", () => {
  beforeEach(() => fakeBrowser.reset());
  afterEach(cleanup);

  it("renders the switch on by default and a subordinate status line", async () => {
    render(<App queryPageState={async () => ({ kind: "feed", stories: 4, mounted: true })} />);
    const sw = await screen.findByRole("switch");
    expect((sw as HTMLInputElement).checked).toBe(true);
    await waitFor(() => expect(screen.getByText("Feed · 4 stories")).toBeTruthy());
    const row = sw.closest("label")!;
    expect(parseInt(row.style.minHeight)).toBeGreaterThanOrEqual(44);
  });
  it("writes the setting when toggled", async () => {
    render(<App queryPageState={async () => undefined} />);
    const sw = await screen.findByRole("switch");
    fireEvent.click(sw);
    await waitFor(async () => expect(await getSettings()).toEqual({ enabled: false }));
    expect(screen.getByText("Not Bandcamp")).toBeTruthy();
  });
  it("treats a rejected query as not Bandcamp", async () => {
    render(<App queryPageState={() => Promise.reject(new Error("no receiver"))} />);
    await waitFor(() => expect(screen.getByText("Not Bandcamp")).toBeTruthy());
  });
  it("never shows a name, id or url", async () => {
    render(<App queryPageState={async () => ({ kind: "feed", stories: 2, mounted: true, username: "examplefan" } as never)} />);
    await waitFor(() => expect(screen.getByText("Feed · 2 stories")).toBeTruthy());
    expect(document.body.textContent).not.toContain("examplefan");
    vi.restoreAllMocks();
  });
});

describe("App while loading", () => {
  afterEach(cleanup);
  it("shows no status line and no switch until settings and the tab have answered", async () => {
    let resolve!: (s: never) => void;
    const never = new Promise<never>((r) => { resolve = r; });
    render(<App queryPageState={() => never} />);
    await screen.findByRole("switch");
    expect(document.body.textContent).not.toContain("Not Bandcamp");
    resolve(undefined as never);
    await waitFor(() => expect(screen.getByText("Not Bandcamp")).toBeTruthy());
  });
});
