// 006: how the worker hears about sync. The token arrives in one message from this extension's own page, and from nowhere else.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { helloFan, syncListener } from "./wire";
import { syncOrigin } from "./origin";

const OWN = "ext-id"; const ROOT = "chrome-extension://ext-id/";
function fakeSync() { return { connect: vi.fn(async () => ({ ok: true as const, fanId: 9 })), disconnect: vi.fn(async () => undefined) }; }
const ask = (l: ReturnType<typeof syncListener>, m: unknown, sender: { id?: string; url?: string }) => new Promise<unknown>((resolve) => { if (l(m, sender, resolve) !== true) resolve("ignored"); });

describe("006: sync messages in the worker", () => {
  let sync: ReturnType<typeof fakeSync>; let l: ReturnType<typeof syncListener>;
  beforeEach(() => { sync = fakeSync(); l = syncListener(sync, OWN, ROOT); });
  it("the options page connects and disconnects", async () => {
    expect(await ask(l, { type: "sync/connect", token: "bp_x" }, { id: OWN, url: `${ROOT}options.html` })).toEqual({ ok: true, fanId: 9 });
    expect(sync.connect).toHaveBeenCalledWith("bp_x");
    expect(await ask(l, { type: "sync/disconnect" }, { id: OWN, url: `${ROOT}options.html` })).toEqual({ ok: true });
    expect(sync.disconnect).toHaveBeenCalledTimes(1);
  });
  it("a content script, another extension and a message of another shape are ignored", async () => {
    expect(await ask(l, { type: "sync/disconnect" }, { id: OWN, url: "https://bandcamp.com/fan/feed" })).toBe("ignored");
    expect(await ask(l, { type: "sync/connect", token: "bp_x" }, { id: "other", url: `${ROOT}options.html` })).toBe("ignored");
    expect(await ask(l, { type: "sync/connect", token: "bp_x" }, { id: OWN, url: "chrome-extension://ext-id.evil/options.html" })).toBe("ignored");
    expect(await ask(l, { type: "sync/connect", token: "bp_x" }, { id: OWN })).toBe("ignored");
    expect(await ask(l, { type: "play" }, { id: OWN, url: `${ROOT}options.html` })).toBe("ignored");
    expect(sync.connect).not.toHaveBeenCalled(); expect(sync.disconnect).not.toHaveBeenCalled();
  });
  it("a failure in the sync answers unreachable", async () => {
    sync.connect.mockRejectedValueOnce(new Error("boom"));
    expect(await ask(l, { type: "sync/connect", token: "bp_x" }, { id: OWN, url: `${ROOT}options.html` })).toEqual({ ok: false, why: "unreachable" });
  });
  it("reads the fan from a page's hello and from nothing else", () => {
    expect(helloFan({ type: "hello", fanId: 9 })).toBe(9);
    for (const m of [{ type: "hello" }, { type: "hello", fanId: "9" }, { type: "hello", fanId: 0 }, { type: "hello", fanId: 1.5 }, { type: "play", fanId: 9 }, null, "hello"]) expect(helloFan(m)).toBeNull();
  });
});

describe("006: the server's address for this build", () => {
  it("is an https origin, or nothing", () => {
    expect(syncOrigin("https://example.test/")).toBe("https://example.test");
    expect(syncOrigin("https://example.test:8443/path?x=1")).toBe("https://example.test:8443");
    for (const bad of [undefined, "", "http://example.test", "example.test", "javascript:alert(1)", "https://", 5, "https://*.example.test"]) expect(syncOrigin(bad)).toBeNull();
  });
  it("takes plain http only for this machine, for a server run locally while developing", () => {
    expect(syncOrigin("http://127.0.0.1:18080")).toBe("http://127.0.0.1:18080");
    expect(syncOrigin("http://localhost:18080/")).toBe("http://localhost:18080");
    for (const bad of ["http://127.0.0.1.example.test:18080", "http://192.168.1.5:18080", "http://localhost.example.test", "http://0.0.0.0:18080"]) expect(syncOrigin(bad)).toBeNull();
  });
});
