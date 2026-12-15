// The operator's page (spec 028). It reads one summary from this server every twenty seconds and draws it. Everything is
// built from DOM nodes and text (nothing fetched is ever parsed as markup), the charts are SVG drawn here, and the only
// thing the page can change is pausing and resuming the crawl.
const $ = (id) => document.getElementById(id);
const SVG = "http://www.w3.org/2000/svg";
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (v === undefined || v === null || v === false) continue; if (k === "class") e.className = v; else if (k === "text") e.textContent = v; else e.setAttribute(k, v === true ? "" : v); }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k);
  return e;
}
function svg(tag, attrs = {}, text) { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; return e; }

// ---- words for numbers ----
const n = (x) => (x === null || x === undefined || Number.isNaN(x) ? "–" : Number(x).toLocaleString("en-US"));
const short = (x) => (x === null || x === undefined ? "–" : x >= 1e9 ? `${(x / 1e9).toFixed(2)} B` : x >= 1e6 ? `${(x / 1e6).toFixed(x >= 1e7 ? 1 : 2)} M` : x >= 1e4 ? `${Math.round(x / 1e3)} K` : n(x));
const dur = (s) => (s === null || s === undefined ? "–" : s < 90 ? `${Math.round(s)} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);
const mb = (m) => (m === null || m === undefined ? "–" : m >= 1024 ? `${(m / 1024).toFixed(1)} GB` : `${Math.round(m)} MB`);
const clock = (t) => `${new Date(t).toISOString().slice(11, 16)} UTC`;
const date = (t) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
function ago(t, now) { const s = Math.max(0, (now - t) / 1000); return s < 90 ? "just now" : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`; }
const until = (t, now) => { const s = Math.max(0, (t - now) / 1000); return s < 5400 ? `${Math.ceil(s / 60)} min` : `${(s / 3600).toFixed(1)} h`; };
const state = (kind, text) => el("span", { class: `state ${kind}`, text });
const kpi = (value, label) => el("div", { class: "kpi" }, el("b", { text: value }), el("span", { text: label }));
const pairs = (rows) => el("dl", {}, rows.filter(Boolean).flatMap(([k, v]) => [el("dt", { text: k }), el("dd", { text: v })]));
const empty = (text) => el("p", { class: "empty", text });

// ---- the hover line ----
const tip = $("tip");
function showTip(text, x, y) { tip.textContent = text; tip.hidden = false; const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = `${Math.max(8, Math.min(x + 12, innerWidth - w - 8))}px`; tip.style.top = `${y + h + 20 > innerHeight ? y - h - 12 : y + 16}px`; }
function hover(target, text) {
  target.setAttribute("tabindex", "0"); target.setAttribute("aria-label", text.replace(/\n/g, ", "));
  target.addEventListener("mousemove", (e) => showTip(text, e.clientX, e.clientY));
  target.addEventListener("mouseleave", () => { tip.hidden = true; });
  target.addEventListener("focus", () => { const r = target.getBoundingClientRect(); showTip(text, r.left, r.top); });
  target.addEventListener("blur", () => { tip.hidden = true; });
}

// ---- charts: one series each, the figures on hover, the same as a table ----
// A chart is drawn at the width it is shown at (`w`), so its text is the size it says; narrower, it scales as one piece.
const H = 160, L = 44, R = 50, T = 10, B = 22;
function niceMax(v) { if (v <= 0) return 1; const p = 10 ** Math.floor(Math.log10(v)); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }
function frame(caption, key, table, W) {
  const chart = svg("svg", { class: "chart", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": caption });
  const fig = el("figure", {}, el("figcaption", { text: caption }), chart); fig.style.maxWidth = `${W}px`;
  if (table) fig.append(el("details", { "data-key": key }, el("summary", { text: "As a table" }), el("div", { class: "scroll" },
    el("table", {}, el("thead", {}, el("tr", {}, table.head.map((h) => el("th", { text: h })))), el("tbody", {}, table.rows.map((r) => el("tr", {}, r.map((c) => el("td", { text: c })))))))));
  return { fig, chart };
}
function axis(chart, lo, hi, fmt, W) {
  for (const v of [lo, hi]) { const y = T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1)); chart.append(svg("line", { class: "grid", x1: L, x2: W - R, y1: y, y2: y }), svg("text", { class: "axis", x: L - 6, y: y + 4, "text-anchor": "end" }, fmt(v))); }
}
/** Bars from zero. `rows`: [{ v, label, tip, trouble?, parts? }]; `parts` stacks a second, trouble-coloured piece on top. */
function bars(rows, { caption, key, fmt = n, table, w: W = 560 }) {
  const { fig, chart } = frame(caption, key, table, W);
  const hi = niceMax(Math.max(...rows.map((r) => r.v + (r.over ?? 0)), 0)); axis(chart, 0, hi, fmt, W);
  const slot = (W - L - R) / rows.length; const bw = Math.max(2, Math.min(28, slot - 2)); const y0 = H - B; const sy = (v) => (H - T - B) * (v / hi);
  rows.forEach((r, i) => {
    const x = L + i * slot + (slot - bw) / 2;
    if (r.v > 0) chart.append(svg("rect", { class: `bar${r.trouble ? " trouble" : ""}`, x, y: y0 - Math.max(1, sy(r.v)), width: bw, height: Math.max(1, sy(r.v)), rx: Math.min(2, bw / 2) }));
    if (r.over > 0) chart.append(svg("rect", { class: "bar trouble", x, y: y0 - sy(r.v) - Math.max(1, sy(r.over)) - 1, width: bw, height: Math.max(1, sy(r.over)), rx: Math.min(2, bw / 2) }));
    const hit = svg("rect", { class: "hit", x: L + i * slot, y: T, width: slot, height: H - T - B }); hover(hit, r.tip); chart.append(hit);
  });
  for (const i of rows.length > 1 ? [0, rows.length - 1] : [0]) if (rows[i]) chart.append(svg("text", { class: "axis", x: L + i * slot + slot / 2, y: H - 5, "text-anchor": i === 0 ? "start" : "end" }, rows[i].label));
  return fig;
}
/** A line over its own range, its last value named. `rows`: [{ v, label, tip }]. */
function line(rows, { caption, key, fmt = n, table, w: W = 560 }) {
  const { fig, chart } = frame(caption, key, table, W);
  const vs = rows.map((r) => r.v); let lo = Math.min(...vs), hi = Math.max(...vs); if (lo === hi) { lo -= 1; hi += 1; } const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
  axis(chart, lo, hi, fmt, W);
  const sx = (i) => L + (rows.length === 1 ? 0.5 : i / (rows.length - 1)) * (W - L - R); const sy = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  chart.append(svg("path", { class: "line", d: rows.map((r, i) => `${i ? "L" : "M"}${sx(i).toFixed(1)} ${sy(r.v).toFixed(1)}` ).join(" ") }));
  const lastI = rows.length - 1; chart.append(svg("circle", { class: "dot", cx: sx(lastI), cy: sy(rows[lastI].v), r: 4 }), svg("text", { class: "last", x: sx(lastI) + 8, y: sy(rows[lastI].v) + 4 }, fmt(rows[lastI].v)));
  const slot = (W - L - R) / Math.max(1, rows.length - 1);
  rows.forEach((r, i) => { const hit = svg("rect", { class: "hit", x: sx(i) - slot / 2, y: T, width: slot, height: H - T - B }); hover(hit, r.tip); chart.append(hit); });
  for (const i of rows.length > 1 ? [0, lastI] : [0]) chart.append(svg("text", { class: "axis", x: sx(i), y: H - 5, "text-anchor": i === 0 ? "start" : "end" }, rows[i].label));
  return fig;
}

// ---- the sections ----
const STEP = { build: "Build", predict: "Predict", scenes: "Scenes", like: "Like index", parity: "Parity", train: "Train", scenes2_place: "Scenes, placement", scenes2_cuts: "Scenes, cuts" };
const VARIANT = { model: "Ranker", cg: "Ranker with the candidate model", served: "Last week's ranker", base: "Base", blend: "Blend", rp3: "RP3 walk", pop7: "Popular" };
const EVENT = {
  trouble: (e) => `Trouble (${e.reason}): paused, then a call every ${(e.intervalMs / 1000).toFixed(2)} s`, ramp: (e) => `Faster: a call every ${(e.intervalMs / 1000).toFixed(2)} s`,
  manual: (e) => `Set by hand: a call every ${(e.intervalMs / 1000).toFixed(2)} s`, paused: () => "Paused by hand", resumed: () => "Resumed by hand", "ceiling-reset": () => "Ceiling cleared by hand",
  "auto-off": () => "Auto-adjust turned off by hand", "auto-on": () => "Auto-adjust turned on by hand",
  dirty: () => "An answer was refused: a stream address was left in it",
};

function glance(s) {
  const now = s.now; const night = s.night; const l = night.latest; const c = s.crawl; const copy = night.copy; const acc = l?.accuracy;
  const tile = (name, value, small, st) => el("div", { class: "tile" }, el("div", { class: "name", text: name }), el("div", { class: "value" }, value, small ? el("small", { text: small }) : null), st);
  const out = [];
  out.push(tile("Last night", !l ? "None yet" : l.outcome === "ok" ? "Ok" : "Failed", l ? dur(l.seconds) : "",
    night.running ? state("", "A run is in progress") : night.late ? state("attn", "Late: no good night in 26 hours") : l ? state(l.outcome === "ok" ? "ok" : "attn", `Finished ${ago(l.finished_at, now)}`) : state("", "No run reported")));
  const serving = acc?.recall100?.[acc.serve];
  out.push(tile("Model in service", serving === undefined ? "–" : serving.toFixed(2), "recall at 100",
    !acc ? state("", "No accuracy reported") : acc.serve === "model" || acc.serve === "cg" ? state("ok", `${(acc.recall100.model - acc.recall100.blend >= 0 ? "+" : "")}${(acc.recall100.model - acc.recall100.blend).toFixed(2)} over the blend`) : state("attn", `Serving the ${VARIANT[acc.serve] ?? acc.serve}, not the ranker`)));
  const last = c?.dataset?.lastId ?? copy?.lastId;
  out.push(tile("Archive", short(last), "answers",
    !copy ? state("", "No copy reported") : copy.stopped ? state("attn", "The copy to the bucket stopped") : copy.scrub?.bad?.length ? state("attn", `${n(copy.scrub.bad.length)} copied files read back wrong`) : copy.old ? state("attn", "The copy is more than a day old") : state("ok", `Copied through ${n(copy.lastId)}`)));
  out.push(tile("Crawl", c ? n(c.rate.callsLastMinute) : "Off", c ? "calls a minute" : "",
    !c ? state("", "Switched off on the server") : c.rate.pausedUntil ? state("attn", `Paused for ${until(c.rate.pausedUntil, now)}`) : !c.worker.connected ? state("attn", c.worker.lastAskAt ? `No worker since ${clock(c.worker.lastAskAt)}` : "No worker has asked yet") : state("ok", "Worker connected")));
  return out;
}

function pipeline(s) {
  const now = s.now; const night = s.night; const l = night.latest; const out = [];
  if (night.running) out.push(el("p", { class: "sub" }, state("", `A run is in progress${night.running.started_at ? `, started ${ago(night.running.started_at, now)}` : ""}.`)));
  if (!l) out.push(empty("No night has reported yet."));
  else {
    out.push(el("h3", { text: "Latest run" }), el("div", { class: "facts" },
      el("span", {}, el("b", { text: l.run ?? "–" }), ` ${l.kind ?? "night"}`), el("span", {}, "Release ", el("b", { text: l.release?.release ?? `v${l.version ?? "?"}` })), el("span", {}, "Answers through ", el("b", { text: n(l.upto) })),
      el("span", {}, "Started ", el("b", { text: `${date(l.started_at)}, ${clock(l.started_at)}` })), el("span", {}, "Took ", el("b", { text: dur(l.seconds) })), l.model ? el("span", {}, "Model ", el("b", { text: l.model })) : null));
    const steps = el("div", { class: "steps" });
    for (const st of l.steps ?? []) { const e = el("div", { class: `step${st.code ? " failed" : ""}` }, el("b", { text: STEP[st.name] ?? st.name }), el("span", { text: `${dur(st.seconds)}${st.code ? `, failed (${st.code})` : ""}` }), el("span", { text: st.peak_mb ? `peak ${mb(st.peak_mb)}` : "" })); e.style.flexGrow = String(Math.max(1, st.seconds)); e.style.flexBasis = "0"; steps.append(e); }
    out.push(steps);
  }
  const hist = (night.history ?? []).filter((h) => h.finished_at);
  if (hist.length) {
    const where = (h) => (h.where === "modal" ? "on Modal" : "on the server");
    out.push(el("h3", { text: "Runs" }), bars(hist.map((h) => ({ v: (h.seconds ?? 0) / 60, trouble: h.outcome !== "ok", label: date(h.finished_at),
      tip: `${date(h.finished_at)}, ${clock(h.finished_at)} · ${h.kind ?? "night"} ${where(h)}\n${h.outcome === "ok" ? "Ok" : `Failed: ${h.outcome}`}, ${dur(h.seconds)}${h.peak_mb ? `, peak ${mb(h.peak_mb)}` : ""}\n${Object.entries(h.steps ?? {}).map(([k, v]) => `${STEP[k] ?? k} ${dur(v)}`).join(" · ")}` })),
      { caption: `Minutes a run took, the last ${hist.length}. Ochre is a run that failed.`, key: "runs", w: 900, fmt: (v) => `${Math.round(v)}`,
        table: { head: ["Finished", "Where", "Outcome", "Took", "Peak memory", "Fans", "Purchases", "Recall at 100"], rows: [...hist].reverse().map((h) => [`${date(h.finished_at)}, ${clock(h.finished_at)}`, where(h), h.outcome, dur(h.seconds), mb(h.peak_mb), n(h.fans), n(h.purchases), h.recall100?.toFixed(2) ?? "–"]) } }));
  }
  return out;
}

function data(s) {
  const l = s.night.latest; const r = l?.release; if (!r) return [empty("No release has been reported yet.")];
  const out = [el("div", { class: "kpis" }, kpi(short(r.purchases), "purchases"), kpi(short(r.fans), "fans"), kpi(short(r.albums), "albums"), kpi(n(r.per_fan_median), "a fan's purchases, median"), kpi(n(r.per_album_median), "an album's buyers, median"))];
  const built = Date.parse(r.built_at); const months = [...(r.purchases_per_month ?? [])].sort((a, b) => b.months_ago - a.months_ago);
  const monthOf = (m) => { const d = new Date(built); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - m.months_ago); return d.toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" }); };
  if (months.length) out.push(bars(months.map((m) => ({ v: m.n, label: monthOf(m), tip: `${monthOf(m)}\n${n(m.n)} purchases${m.months_ago === 0 ? " so far" : ""}` })),
    { caption: "Purchases by the month they were made", key: "months", fmt: short, table: { head: ["Month", "Purchases"], rows: [...months].reverse().map((m) => [monthOf(m), n(m.n)]) } }));
  const grow = (s.night.history ?? []).filter((h) => h.fans && h.outcome === "ok");
  if (grow.length > 1) out.push(line(grow.map((h) => ({ v: h.fans, label: date(h.finished_at), tip: `${date(h.finished_at)}\n${n(h.fans)} fans · ${n(h.purchases)} purchases · ${n(h.albums)} albums` })),
    { caption: "Fans in the release, night over night", key: "fans", fmt: short, table: { head: ["Night", "Fans", "Purchases", "Albums"], rows: [...grow].reverse().map((h) => [date(h.finished_at), n(h.fans), n(h.purchases), n(h.albums)]) } }));
  const z = l.sizes ?? {};
  out.push(el("h3", { text: "On the volume and in the release" }), pairs([["Release", `${r.release}, built ${date(built)} ${clock(built)}`], ["Dataset", mb(z.dataset_mb)], ["Parsed parts", mb(z.parts_mb)], ["Words", mb(z.words_mb)], ["Like this index", mb(z.like_mb)], ["Scenes", mb(z.scenes_mb)], ["Lists", mb(z.recs_mb)],
    r.stats ? ["Buyer lists held", n(r.stats.buyer_lists)] : null, r.stats ? ["Fans whose whole page is read", `${Math.round(r.stats.page_fans_complete_share * 100)}%`] : null, r.stats ? ["Albums with a release date", `${Math.round(r.stats.album_release_date_share * 100)}%`] : null]));
  // Spec 031: the scenes atlas, placed weekly and cut nightly.
  const s2 = l.scenes2;
  if (s2 && Object.keys(s2).length) out.push(el("h3", { text: "The scenes atlas" }), pairs([s2.release ? ["Release, arm", `${s2.release}, ${s2.arm}`] : null, s2.built_at ? ["Placed", `${date(s2.built_at)} ${clock(s2.built_at)}, ${ago(s2.built_at, s.now)}`] : null,
    Number.isFinite(s2.placed) ? ["Albums placed", n(s2.placed)] : null, Number.isFinite(s2.waiting) ? ["Waiting for a vote", n(s2.waiting)] : null, s2.names_at ? ["Names applied", `${date(s2.names_at)}, ${ago(s2.names_at, s.now)}`] : null, Number.isFinite(z.scenes2_mb) ? ["Atlas on the volume", mb(z.scenes2_mb)] : null]));
  return out;
}

function models(s) {
  const now = s.now; const l = s.night.latest; const a = l?.accuracy; if (!a?.recall100) return [empty("No model has been scored yet.")];
  const out = [el("h3", { text: "Recall at 100, by ranking" })];
  const rows = Object.entries(a.recall100).filter(([k]) => (k !== "base" || a.recall100.base !== a.recall100.model) && (k !== "model" || !("cg" in a.recall100))).sort((x, y) => y[1] - x[1]); const hi = Math.max(...rows.map(([, v]) => v));
  for (const [k, v] of rows) { const bar = el("i"); bar.style.width = `${Math.max(1, (v / hi) * 100)}%`; out.push(el("div", { class: `hbar${k === a.serve ? " serving" : ""}` }, el("span", { class: "n", text: `${VARIANT[k] ?? k}${k === a.serve ? ", serving" : ""}` }), bar, el("span", { class: "v", text: v.toFixed(2) }))); }
  out.push(el("h3", { text: "The ranker" }), pairs([["In service", VARIANT[a.serve] ?? a.serve], ["Over the blend, by fold", (a.model_minus_blend ?? []).map((d) => `${d >= 0 ? "+" : ""}${d.toFixed(2)}`).join("  ") || "–"], ["Trained", a.trained_at ? `${date(a.trained_at)}, ${ago(a.trained_at, now)}` : "–"], ["Test cutoff", a.cutoff ?? "–"], ["Model", l.model ?? "–"],
    l.lists ? ["Lists built", `${n(l.lists.fans)} ${l.lists.fans === 1 ? "fan" : "fans"}, ${n(l.lists.items)} albums, ${n(l.lists.new)} new`] : null]));
  const hist = (s.night.history ?? []).filter((h) => typeof h.recall100 === "number");
  if (hist.length > 1) out.push(line(hist.map((h) => ({ v: h.recall100, label: date(h.finished_at), tip: `${date(h.finished_at)}\nRecall at 100: ${h.recall100.toFixed(2)}${typeof h.blend100 === "number" ? `\nBlend: ${h.blend100.toFixed(2)}` : ""}` })),
    { caption: "Recall at 100 of the ranking in service, night over night", key: "recall", fmt: (v) => v.toFixed(1), table: { head: ["Night", "Recall at 100", "Blend"], rows: [...hist].reverse().map((h) => [date(h.finished_at), h.recall100.toFixed(2), h.blend100?.toFixed(2) ?? "–"]) } }));
  return out;
}

function archive(s) {
  const now = s.now; const copy = s.night.copy; const d = s.crawl?.dataset; if (!copy && !d) return [empty("Nothing reported about the archive yet.")];
  const k = [];
  if (d) k.push(kpi(n(d.lastId), "answers held"));   // ids have no gaps, so the last id is the count; the server's own count is ten minutes old at most
  if (copy) k.push(kpi(n(copy.lastId), "copied to the bucket through"), kpi(n(copy.behind), "not yet copied"));
  if (copy?.scrub) k.push(kpi(`${n(copy.scrub.checked)} of ${n(copy.scrub.of)}`, "copied files read back"), kpi(n(copy.scrub.bad?.length ?? 0), "read back wrong"));
  if (d?.freeBytes) k.push(kpi(`${(d.freeBytes / 2 ** 30).toFixed(1)} GB`, "free on the volume"));
  const out = [el("div", { class: "kpis" }, k)];
  out.push(pairs([copy?.at ? ["Last copied", `${date(copy.at)} ${clock(copy.at)}, ${ago(copy.at, now)}`] : null, copy?.scrub?.oldest ? ["Oldest re-reading", ago(copy.scrub.oldest, now)] : null, copy ? ["Copy failures", n(copy.failures)] : null,
    copy?.stopped ? ["Copy stopped", String(copy.stopped)] : null, d?.from ? ["Stored by the server since answer", n(d.from + 1)] : null]));
  return out;
}

let busy = false;
function crawl(s, reload) {
  const now = s.now; const c = s.crawl; if (!c) return [empty("The crawl is switched off on the server.")];
  const r = c.rate; const paused = Boolean(r.pausedUntil);
  const left = el("div", {});
  left.append(el("div", { class: "readout" }, el("b", { text: n(r.callsLastMinute) }), el("span", { text: "calls a minute" })),
    el("p", { class: "sub", text: paused ? `Paused for ${until(r.pausedUntil, now)} more (until ${clock(r.pausedUntil)}). It resumes at a call every ${(r.intervalMs / 1000).toFixed(2)} s.` : `A call every ${(r.intervalMs / 1000).toFixed(2)} s.${r.auto === false ? " Auto-adjust is off: the speed stays where it is set." : r.nextRampAt && r.nextRampAt > now ? ` Faster in ${until(r.nextRampAt, now)} if all stays quiet.` : ""}` }));
  const mins = new Map((c.perMinute ?? []).map((m) => [m.m, m])); const m0 = Math.floor(now / 60000) - 59;
  left.append(bars(Array.from({ length: 60 }, (_, i) => { const m = mins.get(m0 + i) ?? { ok: 0, bad: 0 }; return { v: m.ok, over: m.bad, label: clock((m0 + i) * 60000), tip: `${clock((m0 + i) * 60000)}\n${n(m.ok)} answered${m.bad ? ` · ${n(m.bad)} trouble` : ""}` }; }),
    { caption: "Calls a minute, the last hour. Ochre is trouble: challenges, 429s and errors.", key: "minutes", fmt: (v) => `${Math.round(v)}` }));
  const note = el("span", { class: "sub", text: paused ? "" : "Pauses for an hour, or until resumed." });
  const act = (label, action, doing, primary, extra = () => ({})) => {
    const b = el("button", { type: "button", ...(primary ? { class: "primary" } : {}), text: label }); b.disabled = busy;
    b.addEventListener("click", async () => {
      busy = true; b.disabled = true; note.textContent = doing;
      try { const res = await fetch("/ops/api/crawl", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra() }) }); if (res.status === 401) return location.replace("/ops/login"); if (!res.ok) note.textContent = "The server refused."; }
      catch { note.textContent = "The server did not answer."; }
      busy = false; await reload();
    });
    return b;
  };
  left.append(el("div", { class: "act" }, act(paused ? "Resume the crawl" : "Pause the crawl", paused ? "resume" : "pause", paused ? "Resuming…" : "Pausing…", true), note));
  // The speed knobs: a hand stops at a call a second, and, while auto-adjust is on, at the ceiling a failure set until it is cleared.
  left.append(el("div", { class: "act" }, act("Slower", "slower", "Slowing…"), act("Faster", "faster", "Speeding up…"), act("Reset to 1 a second", "reset", "Resetting…"),
    ...(r.ceilingMs ? [act("Clear the ceiling", "reset_ceiling", "Clearing…")] : [])));
  const secs = el("input", { type: "number", min: "1", max: "30", step: "0.1", value: (r.intervalMs / 1000).toFixed(1), "aria-label": "Seconds between calls" });
  left.append(el("div", { class: "act" }, el("label", { class: "sub", text: "A call every" }), secs, el("span", { class: "sub", text: "s" }),
    act("Set", "set", "Setting…", false, () => ({ ms: Math.round(Number(secs.value) * 1000) })),
    act(r.auto === false ? "Turn auto-adjust on" : "Turn auto-adjust off", "auto", "Switching…", false, () => ({ on: r.auto === false }))));
  if (r.auto === false) left.append(el("p", { class: "sub", text: "Auto-adjust is off: no ramp, and trouble pauses the crawl without slowing it or setting a ceiling." }));
  if (r.ceilingMs && r.auto !== false) left.append(el("p", { class: "sub", text: `Never faster than a call every ${(r.ceilingMs / 1000).toFixed(2)} s since trouble, by hand or by the ramp, until the ceiling is cleared.` }));
  const h = c.health; left.append(el("p", { class: "sub", text: h.calls15m ? `${Math.round(h.troubleRate * 100)}% trouble in the last ${n(h.calls15m)} calls; a typical answer takes ${n(h.p50ms)} ms.` : "No calls in the last 15 minutes." }));
  const ev = (c.events ?? []).slice(0, 5);
  left.append(el("h3", { text: "Last events" }), ev.length ? el("ul", { class: "events" }, ev.map((e) => el("li", {}, el("time", { text: `${date(e.at)} ${clock(e.at).slice(0, 5)}` }), el("span", { text: (EVENT[e.type] ?? (() => e.type))(e) })))) : empty("None."));

  const q = c.queue; const ps = c.policy?.status; const lv = { ...(ps?.levers ?? {}), ...(c.policy?.levers ?? {}) }; const w = c.worker; const p = c.planner;
  const kinds = (rows) => (rows?.length ? rows.map((x) => `${n(x.n)} ${x.kind}`).join(", ") : "none");
  const right = el("div", { class: "four" },
    el("div", {}, el("h3", { text: "Queue" }), pairs([["Waiting", n(q.queued)], ["In flight", n(q.running)], ["Done, last hour", n(q.doneHour)], ["Failed, last hour", n(q.failedHour)], ["Waiting, by kind", kinds(q.byKind)], ["Asked by", (q.byRequester ?? []).map((x) => `${x.requester} ${n(x.n)}`).join(", ") || "nobody"]])),
    el("div", {}, el("h3", { text: "Worker" }), pairs([["Asking for work", w.connected ? "Yes" : "No"], ["Last asked", w.lastAskAt ? ago(w.lastAskAt, now) : "never"], ["Started today", n(w.startsToday)], ["Jobs with no answer, last hour", n(w.noAnswerHour)]]),
      el("h3", { text: "Planner" }), pairs([["Running", p.up ? "Yes" : "No"], ["Memory", p.rssMb === null ? "–" : mb(p.rssMb)], ["Restarted today", n(p.restartsToday)], ps ? ["Last planned", ago(ps.at, now)] : null, ps ? ["Fans read", n(ps.paged)] : null, ps ? ["Frontier", n(ps.frontier)] : null,
        ps ? ["Last cycle asked for", Object.entries(ps.mix ?? {}).map(([k, v]) => `${n(v)} ${k}`).join(", ") || "nothing"] : null])),
  );
  const config = el("div", { class: "four config" },
    el("div", {}, el("h3", { text: "Configuration, the pace" }), pairs([["A call every", `${(r.intervalMs / 1000).toFixed(2)} s`], ["Fastest a hand can set", `${(r.floorMs / 1000).toFixed(2)} s`], ["Auto-adjust", r.auto === false ? "off" : "on"], ["Ceiling after a failure", r.ceilingMs ? `${(r.ceilingMs / 1000).toFixed(2)} s` : "none"], ["Storing since answer", c.dataset?.from ? n(c.dataset.from + 1) : "–"]])),
    el("div", {}, el("h3", { text: "Configuration, the planner" }), Object.keys(lv).length ? pairs([lv.arms ? ["Arms' shares", Object.entries(lv.arms).map(([k, v]) => `${k} ${v}`).join(", ")] : null, ["Depth share", lv.depth_share ?? "–"], ["Depth, pages a fan", n(lv.depth_max)], ["Frontier floor", n(lv.frontier_min)], ["Refresh after, days", n(lv.refresh_days)], ["Refresh at, purchases missed", n(lv.refresh_min)], ["Jobs kept waiting", n(lv.queue)], ["Whole histories a day", n(lv.sample_day)]]) : empty("The planner has not reported its levers yet.")));
  return [el("div", { class: "split" }, left, right), config];
}

// ---- reading and drawing ----
function draw(id, nodes) { const host = $(id); const open = new Set([...host.querySelectorAll("details[open]")].map((d) => d.dataset.key)); host.replaceChildren(...nodes); for (const d of host.querySelectorAll("details")) if (open.has(d.dataset.key)) d.open = true; }
let last = null;
async function load() {
  const read = $("read");
  try {
    const r = await fetch("/ops/api/summary", { headers: { Accept: "application/json" } });
    if (r.status === 401) return location.replace("/ops/login");
    if (!r.ok) throw new Error(String(r.status));
    last = await r.json();
    read.className = "read"; read.textContent = `Read at ${clock(last.now)}`;
  } catch {
    read.className = "read stale"; read.textContent = `The server did not answer at ${clock(Date.now())}${last ? `; showing ${clock(last.now)}` : ""}. Trying again.`;
    if (!last) return;
  }
  tip.hidden = true;
  draw("glance", glance(last)); draw("pipe", pipeline(last)); draw("data", data(last)); draw("models", models(last)); draw("archive", archive(last)); draw("crawl", crawl(last, load));
}
$("out").addEventListener("click", async () => { try { await fetch("/ops/api/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }); } finally { location.replace("/ops/login"); } });
load();
setInterval(() => { if (document.visibilityState === "visible" && !document.querySelector(":focus-visible.hit, .act input:focus")) load(); }, 20_000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") load(); });
