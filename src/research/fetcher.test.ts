// The research fetcher in a bandcamp.com tab (dev only): takes a job over its port, makes the call, sends the raw
// answer back; reconnects when the worker goes away.
import { describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { RESEARCH_SWITCH, runResearchFetcher, startResearchFetcher } from "./fetcher";

function port() {
  const p = { sent: [] as unknown[], msg: [] as Array<(m: unknown) => void>, gone: [] as Array<() => void>, disconnected: false,
    onMessage: { addListener: (cb: (m: unknown) => void) => { p.msg.push(cb); } }, onDisconnect: { addListener: (cb: () => void) => { p.gone.push(cb); } },
    postMessage: (m: unknown) => { p.sent.push(m); }, disconnect: () => { p.disconnected = true; } };
  return p;
}

describe("runResearchFetcher", () => {
  it("answers a job with the call's raw result, and reconnects after the worker goes away; stop disconnects", async () => {
    vi.useFakeTimers();
    const ports = [port(), port()]; let i = 0;
    const fetchJob = vi.fn(async () => ({ status: 200, ms: 50, body: "{}" }));
    const stop = runResearchFetcher({ connect: () => ports[i++] ?? null, fetchJob });
    ports[0]!.msg[0]!({ type: "job", job: { id: 2, endpoint: "band_details", params: { band_id: 1 } } });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchJob).toHaveBeenCalledWith("band_details", { band_id: 1 });
    expect(ports[0]!.sent).toEqual([{ type: "result", id: 2, status: 200, ms: 50, body: "{}" }]);
    ports[0]!.gone[0]!();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(i).toBe(2);
    stop();
    expect(ports[1]!.disconnected).toBe(true);
    vi.useRealTimers();
  });
  it("a call that throws is reported as no answer, never left hanging", async () => {
    const p = port();
    runResearchFetcher({ connect: () => p, fetchJob: async () => { throw new Error("apex only"); } });
    p.msg[0]!({ type: "job", job: { id: 3, endpoint: "band_details", params: { band_id: 1 } } });
    await vi.waitFor(() => expect(p.sent).toEqual([{ type: "result", id: 3, status: 0, ms: 0, body: "" }]));
  });
  it("runs only on the apex and only while this profile's switch is on; the switch turns it on and off live", async () => {
    fakeBrowser.reset();
    const connect = vi.fn(() => port());
    const off = startResearchFetcher(new URL("https://someband.bandcamp.com/"), connect);
    await fakeBrowser.storage.local.set({ [RESEARCH_SWITCH]: true });
    await new Promise((r) => setTimeout(r, 0));
    expect(connect).not.toHaveBeenCalled(); off();
    await fakeBrowser.storage.local.set({ [RESEARCH_SWITCH]: false });
    const stop = startResearchFetcher(new URL("https://bandcamp.com/someone/feed"), connect);
    await new Promise((r) => setTimeout(r, 0));
    expect(connect).not.toHaveBeenCalled();
    await fakeBrowser.storage.local.set({ [RESEARCH_SWITCH]: true });
    await vi.waitFor(() => expect(connect).toHaveBeenCalledTimes(1));
    const p = connect.mock.results[0]!.value as ReturnType<typeof port>;
    await fakeBrowser.storage.local.set({ [RESEARCH_SWITCH]: false });
    await vi.waitFor(() => expect(p.disconnected).toBe(true));
    stop();
  });
});
