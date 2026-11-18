// The Sync section of the development build's options page (006 AC-9, AC-19): a field for the token the operator made,
// one status line, Disconnect this device. The token goes to the worker in one message and is never drawn again; this
// page reads only the sync's standing, never the token.
import { useEffect, useRef, useState } from "react";
import { browser } from "wxt/browser";
import { BP } from "@kit/theme";
import { readHeard } from "../feed/heardStore";
import { SYNC_STATE, SyncStateSchema, serverOrigin, statusLine, type SyncState } from "../sync/client";

const RULE = `1px solid ${BP.ruleOchre}`;
type Note = "busy" | "refused" | "unreachable" | null;
const NOTE: Record<Exclude<Note, null>, string> = { busy: "Checking that token", refused: "That token was not accepted. Check it and paste it again.", unreachable: "Cannot reach the server. The token was not saved." };

export function SyncSection({ server = serverOrigin(), send = (m: unknown) => browser.runtime.sendMessage(m) as Promise<unknown>, now = Date.now }: { server?: string | null; send?: (m: unknown) => Promise<unknown>; now?: () => number }) {
  const [state, setState] = useState<SyncState | null>(null);
  const [waiting, setWaiting] = useState(0);
  const [draft, setDraft] = useState("");
  const [note, setNote] = useState<Note>(null);
  const [, tick] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const off = useRef<HTMLButtonElement>(null);
  /** The control the person just used went away: focus goes to the one that took its place, never to the page. */
  const follow = useRef<"field" | "off" | null>(null);

  useEffect(() => {
    let alive = true;
    const read = async () => {
      const p = SyncStateSchema.safeParse((await browser.storage.local.get(SYNC_STATE))[SYNC_STATE]);
      const s = p.success ? p.data : null;
      // What waits: the marks made here since the last push (the same rule the worker pushes by).
      const n = s ? Object.values(await readHeard(s.fanId)).filter((at) => at * 1000 > s.pushedAt - 1000).length : 0;
      if (alive) { setState(s); setWaiting(n); if (s) setNote(null); }
    };
    void read().catch(() => undefined);
    const listener = (changes: Record<string, unknown>, area: string) => { if (area === "local" && Object.keys(changes).some((k) => k === SYNC_STATE || k.startsWith("heard:"))) void read().catch(() => undefined); };
    browser.storage.onChanged.addListener(listener);
    const timer = setInterval(() => tick((n) => n + 1), 30_000);   // "2 min ago" moves on
    return () => { alive = false; browser.storage.onChanged.removeListener(listener); clearInterval(timer); };
  }, []);

  // A replaced token, or one for another account, is put right by pasting another: the field is there for it (AC-12).
  const asking = !state || state.error === "refused" || state.error === "other-account";
  useEffect(() => {
    if (follow.current === "off" && state && !asking) { off.current?.focus(); follow.current = null; }
    if (follow.current === "field" && !state) { field.current?.focus(); follow.current = null; }
  }, [state, asking]);

  const connect = async () => {
    const token = draft.trim();
    if (!token || note === "busy") return;
    setNote("busy");
    try {
      const r = await send({ type: "sync/connect", token }) as { ok?: boolean; why?: string } | undefined;
      if (r?.ok) { setDraft(""); setNote(null); follow.current = "off"; } else setNote(r?.why === "refused" ? "refused" : "unreachable");
    } catch { setNote("unreachable"); }
  };
  const disconnect = () => { follow.current = "field"; void send({ type: "sync/disconnect" }).catch(() => undefined); };

  const row = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 } as const;
  // Drawn at the page's 32 px like its other buttons, inside a 44 px hit area.
  const hit = { display: "inline-flex", alignItems: "center", minHeight: 44, padding: 0, background: "transparent", border: 0, cursor: "pointer", flex: "none" } as const;
  const face = { display: "inline-flex", alignItems: "center", minHeight: 32, padding: "0 10px", font: `500 12px/1 ${BP.ui}`, color: BP.ink, boxShadow: `inset 0 0 0 1px ${BP.hairline}` } as const;
  // The standing is announced; how long ago is not (it changes every minute, and would be read out each time).
  const full = note ? NOTE[note] : statusLine(state, waiting, now());
  const ago = /^(Synced)( .+)$/.exec(full);
  return (
    <section aria-label="Sync">
      <h1 style={{ margin: "28px 0 4px", font: `500 20px/1.3 ${BP.ui}` }}>Sync</h1>
      <p style={{ margin: "0 0 12px", font: `400 13px/1.45 ${BP.ui}`, color: BP.muted }}>
        Bandpass keeps what you have heard the same on every device that has your token. It sends item ids and times to the Bandpass server; nothing from your Bandcamp login leaves this browser.
      </p>
      <div style={{ background: BP.ground, border: `1px solid ${BP.hairline}`, borderTop: `3px solid ${BP.ochre}`, padding: "0 14px" }}>
        {!server ? (
          <p style={{ margin: 0, padding: "10px 0", font: `400 13px/1.45 ${BP.ui}`, color: BP.muted }}>No server is set for this build. Put WXT_BANDPASS_SERVER in .env.local and start the build again.</p>
        ) : (
          <>
            {asking ? (
              <form onSubmit={(e) => { e.preventDefault(); void connect(); }} style={{ ...row, alignItems: "flex-end", borderBottom: RULE, padding: "8px 0" }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1, minWidth: 0, font: `400 12px/1.4 ${BP.ui}`, color: BP.muted }}>
                  Paste your token
                  <input ref={field} type="password" autoComplete="off" spellCheck={false} value={draft} onInput={(e) => setDraft((e.target as HTMLInputElement).value)}
                    style={{ boxSizing: "border-box", width: "100%", minHeight: 44, padding: "0 10px", font: `400 13px/1.4 ${BP.ui}`, color: BP.ink, background: BP.ground, border: `1px solid ${BP.ochre}`, borderRadius: 0 }} />
                </label>
                <button type="submit" aria-disabled={note === "busy" ? true : undefined} style={hit}><span style={face}>Connect</span></button>
              </form>
            ) : null}
            <div style={row}>
              <span style={{ font: `400 13px/1.45 ${BP.ui}`, color: BP.muted }}><span role="status" aria-live="polite">{ago ? ago[1] : full}</span>{ago ? ago[2] : null}</span>
              {state ? <button ref={off} type="button" onClick={disconnect} style={hit}><span style={face}>Disconnect this device</span></button> : null}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
