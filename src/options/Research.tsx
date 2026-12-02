// The research section of the development build's options page (012): an export of everything Bandpass keeps locally,
// for the research harness (ml/README.md). The file is saved on this device; nothing is sent anywhere. The research
// fetcher's switch left with spec 024: the crawl's calls are made off this machine.
import { useState } from "react";
import { browser } from "wxt/browser";
import { BP } from "@kit/theme";

export async function buildExport(now = Date.now()) {
  const storage = await browser.storage.local.get(null);
  // 006: the sync's token and cursor are not data and never go into a file (the export lands in the research dataset).
  for (const k of Object.keys(storage)) if (k.startsWith("sync:")) delete storage[k];
  const { GraphStore } = await import("../recommend/graphStore");
  const s = await GraphStore.open();
  try {
    const [fans, items, listen, follows, fetches] = await Promise.all([s.allFans(), s.allItems(), s.listens(0), s.allFollows(), s.allFetches()]);
    return { exportedAt: now, storage, graph: { fans, items, listen, follows, fetches } };
  } finally { s.close(); }
}

export function ResearchSection() {
  const [note, setNote] = useState("");
  const save = async () => {
    setNote("Exporting…");
    const data = await buildExport();
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = `bandpass-export-${new Date(data.exportedAt).toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setNote(`Exported ${data.graph.fans.length.toLocaleString()} fans and ${data.graph.listen.length.toLocaleString()} plays`);
  };
  return (
    <section aria-label="Research">
      <h1 style={{ margin: "28px 0 4px", font: `500 20px/1.3 ${BP.ui}` }}>Research</h1>
      <p style={{ margin: "0 0 12px", font: `400 13px/1.45 ${BP.ui}`, color: BP.muted }}>
        Everything Bandpass keeps in this profile, as one file for the research harness. It is saved on this device and sent nowhere.
      </p>
      <div style={{ background: BP.ground, border: `1px solid ${BP.hairline}`, borderTop: `3px solid ${BP.ochre}`, padding: "0 14px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 }}>
          <span style={{ font: `400 13px/1.45 ${BP.ui}`, color: BP.muted }} aria-live="polite">{note}</span>
          <button type="button" onClick={() => void save()} style={{ minHeight: 32, padding: "0 10px", font: `500 12px/1 ${BP.ui}`, color: BP.ink, background: "transparent", border: 0, boxShadow: `inset 0 0 0 1px ${BP.hairline}`, cursor: "pointer" }}>Export local data</button>
        </div>
      </div>
    </section>
  );
}
