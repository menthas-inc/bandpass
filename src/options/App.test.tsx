import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { App } from "./App";
import { DEFAULT_SHORTCUTS, getShortcuts } from "../storage/shortcuts";
import { getSettings } from "../storage/settings";

describe("options: the keyboard shortcuts (2026-09-09)", () => {
  beforeEach(() => fakeBrowser.reset());
  afterEach(cleanup);

  it("lists the seven actions with their keys, the digits row and the switch", async () => {
    render(<App />);
    expect(await screen.findByText("Play / pause")).toBeTruthy();
    for (const label of ["Next track", "Previous track", "Next release in the run", "Previous release in the run", "Seek forward 15 s", "Seek back 15 s"]) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Play / pause: Space" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Seek forward 15 s: Shift + →" })).toBeTruthy();
    expect((screen.getByRole("switch", { name: "Keyboard shortcuts on" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("checkbox", { name: "0 to 9 seek to 0 % to 90 % of the track" }) as HTMLInputElement).checked).toBe(true);
    expect(parseInt((screen.getByRole("button", { name: "Play / pause: Space" }) as HTMLElement).style.minHeight)).toBeGreaterThanOrEqual(44);
    expect(screen.getByText("Seek back or forward 20 s")).toBeTruthy(); // < and >, fixed keys (2026-11-10)
    expect(screen.getByText("< >")).toBeTruthy();
    expect(screen.getByText("Play the album from its first track")).toBeTruthy(); // `, fixed (2026-11-11)
  });
  it("rebinds an action from a key press, refuses a bare modifier, cancels on Escape, flags a clash", async () => {
    render(<App />);
    const next = await screen.findByRole("button", { name: "Next track: →" });
    fireEvent.click(next);
    expect(screen.getByText("Press a key…")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Shift", shiftKey: true });
    expect(screen.getByText("Press a key…")).toBeTruthy();
    fireEvent.keyDown(window, { key: "j" });
    await waitFor(async () => expect((await getShortcuts()).keys.nextTrack).toBe("J"));
    expect(screen.getByRole("button", { name: "Next track: J" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Previous track: ←" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText("Press a key…")).toBeNull();
    expect((await getShortcuts()).keys.prevTrack).toBe("ArrowLeft");
    // The same key on two actions is shown, not forbidden: the first in the list wins on the page.
    fireEvent.click(screen.getByRole("button", { name: "Previous track: ←" }));
    fireEvent.keyDown(window, { key: "j" });
    await waitFor(async () => expect((await getShortcuts()).keys.prevTrack).toBe("J"));
    expect(screen.getAllByText("Also bound to another action").length).toBe(2);
  });
  it("switches, the digits row and reset write to storage", async () => {
    await fakeBrowser.storage.local.set({ shortcuts: { keys: { toggle: "K" } } });
    render(<App />);
    fireEvent.click(await screen.findByRole("switch", { name: "Keyboard shortcuts on" }));
    await waitFor(async () => expect((await getShortcuts()).enabled).toBe(false));
    fireEvent.click(screen.getByRole("checkbox", { name: "0 to 9 seek to 0 % to 90 % of the track" }));
    await waitFor(async () => expect((await getShortcuts()).digitsSeek).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Reset to defaults" }));
    await waitFor(async () => expect(await getShortcuts()).toEqual(DEFAULT_SHORTCUTS));
    expect(screen.getByRole("button", { name: "Play / pause: Space" })).toBeTruthy();
  });
});

describe("options: Exploration (009 AC-3a)", () => {
  beforeEach(() => fakeBrowser.reset());
  afterEach(cleanup);
  it("renders the three levels at Normal with a cost line each, writes the level on press, and reads a stored level back", async () => {
    render(<App />);
    expect(await screen.findByText("Recommendations")).toBeTruthy();
    const normal = screen.getByRole("radio", { name: /^Normal/ });
    expect((normal as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/^5,000 fans/)).toBeTruthy();
    expect(screen.getByText(/^1,000 fans/)).toBeTruthy();
    expect(screen.getByText(/^15,000 fans/)).toBeTruthy();
    // 012: the hop keeps follow lists only, and Normal and Wide give a fifth of the cap to exploration fans.
    expect(screen.getByText("5,000 fans, 15 buyers per item, the follow lists of fans sharing 3 or more, a fifth of them read for breadth")).toBeTruthy();
    expect(screen.getByText("1,000 fans, 5 buyers per item, no follow lists")).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /^Wide/ }));
    await waitFor(async () => expect((await getSettings()).recommendExplore).toBe("wide"));
    cleanup();
    render(<App />);
    await waitFor(() => expect((screen.getByRole("radio", { name: /^Wide/ }) as HTMLInputElement).checked).toBe(true));
    expect(parseInt((screen.getByRole("radio", { name: /^Wide/ }).closest("label") as HTMLElement).style.minHeight)).toBeGreaterThanOrEqual(44);
  });
});
