// 006 AC-9, AC-19: the Sync section of the development build's options page. A field for the token, one status line,
// Disconnect this device. The token is handed to the worker in one message and never drawn again.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/preact";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { SyncSection } from "./Sync";
import { SYNC_STATE } from "../sync/client";

const TOKEN = `bp_${"a".repeat(43)}`;
const NOW = 1_000_000_000;
describe("options: sync (006)", () => {
  beforeEach(() => { fakeBrowser.reset(); });
  afterEach(cleanup);
  /** The whole status line: the standing, which is announced, and how long ago, which is not. */
  const line = () => screen.getByRole("status").parentElement!.textContent;
  const draw = (send: (m: unknown) => Promise<unknown>, server: string | null = "https://server.test") => render(<SyncSection server={server} send={send} now={() => NOW} />);

  it("a build with no server says so and offers no field", async () => {
    draw(vi.fn(), null);
    expect(await screen.findByText(/No server is set for this build/)).toBeTruthy();
    expect(screen.queryByLabelText("Paste your token")).toBeNull();
  });

  it("the field is labelled, sends the token once, and gives way to the status line; the token is not drawn again", async () => {
    let finish: (v: unknown) => void = () => undefined;
    const send = vi.fn(() => new Promise<unknown>((r) => { finish = r; }));
    draw(send);
    const field = await screen.findByLabelText("Paste your token") as HTMLInputElement;
    expect(field.type).toBe("password"); expect(field.getAttribute("autocomplete")).toBe("off");
    expect(line()).toBe("Not connected");
    fireEvent.input(field, { target: { value: `  ${TOKEN} ` } });
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(send).toHaveBeenCalledWith({ type: "sync/connect", token: TOKEN });
    await waitFor(() => expect(line()).toBe("Checking that token"));
    fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(send).toHaveBeenCalledTimes(1);                                    // one press while it runs
    await fakeBrowser.storage.local.set({ [SYNC_STATE]: { fanId: 9, heardSeq: 0, pushedAt: 0, syncedAt: 0 } });
    await waitFor(() => expect(line()).toBe("First sync running"));
    await fakeBrowser.storage.local.set({ [SYNC_STATE]: { fanId: 9, heardSeq: 2, pushedAt: NOW, syncedAt: NOW } });
    finish({ ok: true, fanId: 9 });
    await waitFor(() => expect(line()).toBe("Synced just now"));
    expect(screen.getByRole("status").textContent).toBe("Synced");            // the elapsed time is outside the live region
    expect(screen.queryByLabelText("Paste your token")).toBeNull();
    expect(document.body.innerHTML).not.toContain(TOKEN);
    const off = screen.getByRole("button", { name: "Disconnect this device" });
    await waitFor(() => expect(document.activeElement).toBe(off));            // focus follows the control that replaced the field
  });

  it("a token the server does not take, and a server that does not answer, each say so and keep the field", async () => {
    const send = vi.fn().mockResolvedValueOnce({ ok: false, why: "refused" }).mockResolvedValueOnce({ ok: false, why: "unreachable" }).mockRejectedValueOnce(new Error("no worker"));
    draw(send);
    const field = await screen.findByLabelText("Paste your token") as HTMLInputElement;
    for (const text of ["That token was not accepted. Check it and paste it again.", "Cannot reach the server. The token was not saved.", "Cannot reach the server. The token was not saved."]) {
      fireEvent.input(field, { target: { value: TOKEN } }); fireEvent.click(screen.getByRole("button", { name: "Connect" }));
      await waitFor(() => expect(line()).toBe(text));
      expect(screen.getByLabelText("Paste your token")).toBeTruthy();
    }
    fireEvent.input(field, { target: { value: "   " } }); fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(send).toHaveBeenCalledTimes(3);                                    // an empty field sends nothing
  });

  it("each standing has its line, and what waits is counted from the marks made since the last push", async () => {
    await fakeBrowser.storage.local.set({ "heard:9": { writtenAt: 1, keys: { a1: NOW / 1000 - 500, a2: NOW / 1000 + 5, t3: NOW / 1000 + 6 } } });
    draw(vi.fn());
    const shows = async (state: object, text: string) => { await fakeBrowser.storage.local.set({ [SYNC_STATE]: state }); await waitFor(() => expect(line()).toBe(text)); };
    const base = { fanId: 9, heardSeq: 2, pushedAt: NOW, syncedAt: NOW - 120_000 };
    await shows(base, "Synced 2 min ago");
    await shows({ ...base, error: "unreachable" }, "2 changes waiting. Cannot reach the server.");
    await shows({ ...base, error: "refused", refusedIn: "s1" }, "Not connected. That token no longer works.");
    await shows({ ...base, error: "other-account" }, "This token belongs to another Bandcamp account.");
    await shows({ ...base, syncedAt: 0 }, "First sync running");
  });

  it("a replaced token, or one for another account, brings the field back beside Disconnect, so the new token can be pasted", async () => {
    const send = vi.fn(async () => ({ ok: true, fanId: 9 }));
    draw(send);
    for (const error of ["refused", "other-account"]) {
      await fakeBrowser.storage.local.set({ [SYNC_STATE]: { fanId: 9, heardSeq: 2, pushedAt: NOW, syncedAt: NOW, error } });
      expect(await screen.findByLabelText("Paste your token")).toBeTruthy();
      expect(screen.getByRole("button", { name: "Disconnect this device" })).toBeTruthy();
    }
    fireEvent.input(screen.getByLabelText("Paste your token"), { target: { value: TOKEN } }); fireEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(send).toHaveBeenCalledWith({ type: "sync/connect", token: TOKEN });
    await fakeBrowser.storage.local.set({ [SYNC_STATE]: { fanId: 9, heardSeq: 2, pushedAt: NOW, syncedAt: NOW } });
    await waitFor(() => expect(screen.queryByLabelText("Paste your token")).toBeNull());
  });

  it("Disconnect this device asks the worker, and the field comes back; no mark is touched", async () => {
    await fakeBrowser.storage.local.set({ [SYNC_STATE]: { fanId: 9, heardSeq: 2, pushedAt: NOW, syncedAt: NOW }, "heard:9": { writtenAt: 1, keys: { a1: 5 } } });
    const send = vi.fn(async (m: unknown) => { if ((m as { type: string }).type === "sync/disconnect") await fakeBrowser.storage.local.remove(SYNC_STATE); return { ok: true }; });
    draw(send);
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect this device" }));
    expect(send).toHaveBeenCalledWith({ type: "sync/disconnect" });
    const field = await screen.findByLabelText("Paste your token");
    expect(line()).toBe("Not connected");
    await waitFor(() => expect(document.activeElement).toBe(field));
    expect((await fakeBrowser.storage.local.get("heard:9"))["heard:9"]).toEqual({ writtenAt: 1, keys: { a1: 5 } });
  });

  it("rows keep a 44 px hit area", async () => {
    draw(vi.fn());
    const b = await screen.findByRole("button", { name: "Connect" });
    expect(b.style.minHeight).toBe("44px"); expect((screen.getByLabelText("Paste your token") as HTMLElement).style.minHeight).toBe("44px");
  });
});
