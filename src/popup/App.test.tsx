import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { App, describeModel, describeTab } from "./App";
import { getSettings, setEnabled, setRecommend } from "../storage/settings";
import { SCHEDULER } from "../scheduler/config";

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
    render(<App queryPageState={async () => ({ kind: "feed", stories: 4, mounted: true })} connectPlayer={() => null} />);
    const sw = await screen.findByRole("switch", { name: "Bandpass on" });
    expect((sw as HTMLInputElement).checked).toBe(true);
    await waitFor(() => expect(screen.getByText("Feed · 4 stories")).toBeTruthy());
    const row = sw.closest("label")!;
    expect(parseInt(row.style.minHeight)).toBeGreaterThanOrEqual(44);
  });
  it("writes the setting when toggled", async () => {
    render(<App queryPageState={async () => undefined} connectPlayer={() => null} />);
    const sw = await screen.findByRole("switch", { name: "Bandpass on" });
    fireEvent.click(sw);
    await waitFor(async () => expect((await getSettings()).enabled).toBe(false));
    expect((screen.getByRole("switch", { name: "Background fetching" }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("Not Bandcamp")).toBeTruthy();
  });
  it("treats a rejected query as not Bandcamp", async () => {
    render(<App queryPageState={() => Promise.reject(new Error("no receiver"))} connectPlayer={() => null} />);
    await waitFor(() => expect(screen.getByText("Not Bandcamp")).toBeTruthy());
  });
  it("never shows a name, id or url", async () => {
    render(<App queryPageState={async () => ({ kind: "feed", stories: 2, mounted: true, username: "examplefan" } as never)} connectPlayer={() => null} />);
    await waitFor(() => expect(screen.getByText("Feed · 2 stories")).toBeTruthy());
    expect(document.body.textContent).not.toContain("examplefan");
    vi.restoreAllMocks();
  });
});

describe("App storage line (2026-09-10)", () => {
  afterEach(cleanup);
  it("says how much the extension stores and how long the queue is", async () => {
    render(<App queryPageState={async () => undefined} querySchedulerStatus={async () => ({ kind: "waiting", count: 84 })} queryQueueLength={async () => 84} queryStorageBytes={async () => 1_234_567} queryHasTab={async () => true} connectPlayer={() => null} />);
    await waitFor(() => expect(screen.getByText("Storage · 1.2 MB · 84 tasks in the queue")).toBeTruthy());
  });
});

describe("App shortcuts link (2026-09-09)", () => {
  afterEach(cleanup);
  it("offers the options page for the keyboard shortcuts", async () => {
    const openOptions = vi.fn();
    render(<App queryPageState={async () => undefined} connectPlayer={() => null} openOptions={openOptions} />);
    fireEvent.click(await screen.findByRole("button", { name: "Keyboard shortcuts" }));
    expect(openOptions).toHaveBeenCalled();
  });
  it("012: in the development build, a link to the per-algorithm metrics on the options page", async () => {
    const openOptions = vi.fn();
    render(<App queryPageState={async () => undefined} connectPlayer={() => null} openOptions={openOptions} />);
    fireEvent.click(await screen.findByRole("button", { name: "Recommendation metrics" }));
    expect(openOptions).toHaveBeenCalled();
  });
});

describe("App while loading", () => {
  afterEach(cleanup);
  it("shows no status line and no switch until settings and the tab have answered", async () => {
    let resolve!: (s: never) => void;
    const never = new Promise<never>((r) => { resolve = r; });
    render(<App queryPageState={() => never} connectPlayer={() => null} />);
    await screen.findByRole("switch", { name: "Bandpass on" });
    expect(document.body.textContent).not.toContain("Not Bandcamp");
    resolve(undefined as never);
    await waitFor(() => expect(screen.getByText("Not Bandcamp")).toBeTruthy());
  });
});

describe("App mini player (004 AC-9, AC-10)", () => {
  afterEach(cleanup);
  it("subscribes over the popup port, shows what is playing without any url, and sends pause", async () => {
    fakeBrowser.reset();
    const sent: unknown[] = []; let cb: ((m: unknown) => void) | null = null;
    const port = { postMessage: (m: unknown) => sent.push(m), onMessage: { addListener: (c: (m: unknown) => void) => { cb = c; } }, disconnect: () => undefined };
    render(<App queryPageState={async () => undefined} connectPlayer={() => port} />);
    await screen.findByRole("switch", { name: "Bandpass on" });
    expect(sent).toEqual([{ type: "subscribe" }]);
    cb!({ type: "state", view: { title: "Song", artist: "Band", artId: 5, playing: true, needsFeed: false } });
    await waitFor(() => expect(screen.getByText("Song")).toBeTruthy());
    expect(document.querySelector("img")!.getAttribute("src")).toBe("https://f4.bcbits.com/img/a5_3.jpg");
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(sent.at(-1)).toEqual({ type: "command", command: "pause" });
    cb!({ type: "state", view: { title: "Song", artist: "Band", artId: 5, playing: false, needsFeed: true } });
    await waitFor(() => expect(screen.getByText("Open the feed or your wishlist to resume")).toBeTruthy());
    expect(document.body.textContent).not.toContain("bcbits.com/stream");
  });
  it("shows nothing of the player when Bandpass is off", async () => {
    fakeBrowser.reset();
    await setEnabled(false);
    let cb: ((m: unknown) => void) | null = null;
    render(<App queryPageState={async () => undefined} connectPlayer={() => ({ postMessage: () => undefined, onMessage: { addListener: (c: (m: unknown) => void) => { cb = c; } } })} />);
    await screen.findByRole("switch", { name: "Bandpass on" });
    cb!({ type: "state", view: { title: "Song", artist: "Band", artId: 5, playing: true, needsFeed: false } });
    await new Promise((r) => setTimeout(r, 0));
    expect(document.body.textContent).not.toContain("Song");
  });
});

describe("App background row", () => {
  afterEach(cleanup);
  it("shows the background line from the scheduler status and toggles the second switch", async () => {
    fakeBrowser.reset();
    render(<App queryPageState={async () => undefined} querySchedulerStatus={async () => ({ kind: "waiting", count: 3 })} queryHasTab={async () => true} connectPlayer={() => null} />);
    await waitFor(() => expect(screen.getByText("Background · 3 waiting")).toBeTruthy());
    const sw = screen.getByRole("switch", { name: "Background fetching" }) as HTMLInputElement;
    expect(sw.disabled).toBe(false);
    fireEvent.click(sw);
    await waitFor(async () => expect((await getSettings()).background).toBe(false));
    await waitFor(() => expect(screen.getByText("Background · off")).toBeTruthy());
  });
});

describe("App recommendations (009 AC-1, AC-5, AC-13)", () => {
  beforeEach(() => fakeBrowser.reset());
  afterEach(cleanup);
  it("renders one Recommendations switch, off by default, and writes it; the storage line carries the pass's progress", async () => {
    await fakeBrowser.storage.local.set({ pass: { holder: "a", heartbeatAt: Date.now(), startedAt: 1, fanId: 9, kind: "recommend", progress: { phase: "buyers", calls: 84, fans: 0, buyers: { done: 312, of: 1916 } } } });
    render(<App queryPageState={async () => undefined} querySchedulerStatus={async () => ({ kind: "idle" })} queryQueueLength={async () => 0} queryStorageBytes={async () => 1_234_567} queryHasTab={async () => true} connectPlayer={() => null} />);
    const sw = await screen.findByRole("switch", { name: "Recommendations" });
    expect((sw as HTMLInputElement).checked).toBe(false);
    expect(screen.queryByRole("switch", { name: "Show recommendations" })).toBeNull();
    fireEvent.click(sw);
    await waitFor(async () => expect(await getSettings()).toMatchObject({ recommend: true }));
    await waitFor(() => expect(screen.getByText("Recommendations · collecting buyer lists · 312 of 1,916")).toBeTruthy());
  });
  it("Forget asks inline with the size, sends the command on confirm, and says what it freed; Cancel keeps everything", async () => {
    const forgotten: Array<() => void> = [];
    const port = { postMessage: vi.fn(), onMessage: { addListener: (cb: (m: unknown) => void) => { forgotten.push(() => cb({ type: "forgotten", bytes: 12_400_000 })); } }, disconnect: () => undefined };
    // Forget is offered only once Recommendations has been on (UX review 2026-09-10 night).
    await setRecommend({ on: true, explore: "normal" });
    render(<App queryPageState={async () => undefined} connectPlayer={() => port as never} queryGraphBytes={async () => 12_400_000} />);
    fireEvent.click(await screen.findByRole("button", { name: "Forget collected data" }));
    expect(await screen.findByText("Forget 11.8 MB of collected data?")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("Forget 11.8 MB of collected data?")).toBeNull();
    expect(port.postMessage).not.toHaveBeenCalledWith({ type: "forget" });
    fireEvent.click(screen.getByRole("button", { name: "Forget collected data" }));
    fireEvent.click(screen.getByRole("button", { name: "Forget" }));
    expect(port.postMessage).toHaveBeenCalledWith({ type: "forget" });
    for (const f of forgotten) f();
    await waitFor(() => expect(screen.getByText("Freed 11.8 MB")).toBeTruthy());
  });
  it("has its own Recommendations line: the limit when reached, the progress while running, nothing while off", async () => {
    await fakeBrowser.storage.local.set({ settings: { enabled: true, background: true, recommend: true, recommendExplore: "normal" }, "recommend:driver": { state: "waiting", reason: "budget", until: Date.now() + 3_600_000, at: Date.now() } });
    const { unmount } = render(<App queryPageState={async () => undefined} querySchedulerStatus={async () => ({ kind: "idle" })} queryQueueLength={async () => 0} queryStorageBytes={async () => 1_234_567} queryHasTab={async () => true} connectPlayer={() => null} />);
    await waitFor(() => expect(screen.getByText(new RegExp(`^Recommendations · limit reached: the hour's ${SCHEDULER.hourlyBudget - SCHEDULER.passReserve} calls are spent; collecting resumes at \\d\\d:\\d\\d$`))).toBeTruthy());
    expect(screen.getByText("Storage · 1.2 MB · queue empty")).toBeTruthy();
    unmount();
    await fakeBrowser.storage.local.set({ "recommend:driver": { state: "running", at: Date.now() }, pass: { holder: "a", heartbeatAt: Date.now(), startedAt: 1, fanId: 9, kind: "recommend", progress: { phase: "fans", calls: 40, fans: 7 } } });
    render(<App queryPageState={async () => undefined} connectPlayer={() => null} />);
    await waitFor(() => expect(screen.getByText("Recommendations · collecting fan pages · 7 so far")).toBeTruthy());
  });
  it("012: the last build's model score under the Recommendations line: the test fans, the close ones, the person (trained on), the reach", async () => {
    const metric = (r20: number) => ({ cases: 600, recall20: r20, recall100: 0.41, ndcg20: 0.12, se20: 0.012, reached: 0.72 });
    const score = { model: "albums", test: metric(0.183), close: { ...metric(0.24), cases: 80 }, person: { ...metric(0.31), cases: 1 }, train: 1500, weights: [{ name: "walk", w: 0.9 }] };
    await fakeBrowser.storage.local.set({ settings: { enabled: true, background: true, recommend: true, recommendExplore: "normal" }, "recommend:result:9": { v: 3, generatedAt: Date.now() - 60_000, settings: { what: "albums", taste: 1, seed: "all" }, graph: { fans: 5_000, items: 1, extendedAt: 1 }, score, releases: [], fans: [] } });
    render(<App queryPageState={async () => undefined} connectPlayer={() => null} />);
    await waitFor(() => expect(screen.getByText("Albums model · recall@20 0.18 ±0.01 · @100 0.41 · 600 test fans")).toBeTruthy());
    expect(screen.getByText("close fans 0.24 · you 0.31 (trained on) · reached 72 %")).toBeTruthy();
  });
  it("012: describeModel says when there is no score yet, and names the source", () => {
    expect(describeModel({ settings: { what: "labels", taste: 1, seed: "all" }, score: null })).toEqual(["Labels model · not scored yet"]);
    expect(describeModel({ settings: { what: "fans", taste: 1, seed: "all" }, score: null })).toEqual(["Fans · ranked by closeness, no learned score"]);
    expect(describeModel(null)).toEqual([]);
  });
  it("shows the last rate-limit event until dismissed", async () => {
    await fakeBrowser.storage.local.set({ ratelimit: { events: [{ at: Date.UTC(2026, 8, 10, 17, 42), kind: "429", runsInHour: 412, intervalMs: 5_000, pass: "recommend" }] } });
    render(<App queryPageState={async () => undefined} connectPlayer={() => null} />);
    const line = await screen.findByText(/Bandcamp asked us to slow down/);
    expect(line.textContent).toContain("412 calls that hour");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.queryByText(/Bandcamp asked us to slow down/)).toBeNull());
  });
  it("the model pipeline's stage marker stays in storage for debugging but is not drawn in the popup (the person, 2026-09-14 evening)", async () => {
    await fakeBrowser.storage.local.set({ settings: { enabled: true, background: true, recommend: true, recommendExplore: "normal" }, "diag:model": { stage: "spawning the model worker", note: "820 fans, 16000 items, 1300 lists", at: Date.now() - 4_000 } });
    const { unmount } = render(<App queryPageState={async () => undefined} querySchedulerStatus={async () => ({ kind: "idle" })} queryQueueLength={async () => 0} queryStorageBytes={async () => 0} />);
    await screen.findByRole("switch", { name: "Recommendations" });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText(/^Model:/)).toBeNull();
    unmount();
  });
  it("Buy at the minimum is a switch in the popup, on by default; off asks a price before every cart add (2026-09-14)", async () => {
    const { unmount } = render(<App queryPageState={async () => undefined} querySchedulerStatus={async () => ({ kind: "idle" })} queryQueueLength={async () => 0} queryStorageBytes={async () => 0} />);
    const sw = await screen.findByRole("switch", { name: "Buy at the minimum" }) as HTMLInputElement;
    expect(screen.queryByText(/price picker opens/)).toBeNull(); // the explainer read as a debug line (the person, 2026-09-15)
    expect(sw.checked).toBe(true);
    fireEvent.click(sw);
    await waitFor(async () => expect((await getSettings()).buyAtMinimum).toBe(false));
    // The popup's own state follows the press; a rerender (another switch pressed) must not snap it back (bug 2026-09-14 evening).
    fireEvent.click(screen.getByRole("switch", { name: "Recommendations" }));
    await new Promise((r) => setTimeout(r, 0));
    expect((screen.getByRole("switch", { name: "Buy at the minimum" }) as HTMLInputElement).checked).toBe(false);
    unmount();
  });
});
