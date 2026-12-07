import { BP, micro, numeric, hatch, accent, setAccent } from '../theme.js';
import { RecsControls, LikeControls } from '../Recommend/Recommend.jsx';
import { IconMark, IconClose } from '../Glyphs/Glyphs.jsx';

const RULE = () => `1px solid ${accent().ruleOchre}`;
/* Every control is a real button so Enter, Space and assistive tech work; the
   button chrome is reset here and the row styles are the design's. */
const RESET = { appearance: 'none', font: 'inherit', color: 'inherit', background: 'transparent', border: 0, margin: 0, textAlign: 'left', width: '100%', boxSizing: 'border-box' };
/* The accessible fill: ink on ochreLight clears 4.5:1, ink or white on ochre does not.
   Ochre stays for edges, rules and the mark. */
const FILL = () => ({ background: accent().ochreLight, color: BP.ink });
const CHECK = (on) => ({ width: 10, height: 10, flexShrink: 0, background: on ? accent().ochre : 'transparent', boxShadow: `inset 0 0 0 1px ${on ? accent().ochre : '#c5bfb3'}` });
const SR_ONLY = { position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 };

function Section({ children }) {
  return <div style={{ padding: '12px 11px 6px', borderTop: RULE() }}><span style={{ ...micro, color: accent().ochre }}>{children}</span></div>;
}
/* `name` replaces the row's accessible name and `arrow` draws after the label (2026-10-07): the chosen order row says and shows
   which way it runs, and pressing it again flips the direction. A shuffle order draws ↻ instead: pressed again it reshuffles (2026-11-10). */
/* 027: `roomy` is the Like this tab's row, 44 px tall; `blocked` is aria-disabled and ignores a press, never natively disabled, so a
   focused row keeps the focus while the group waits; `tabIndex` and `onKeyDown` are the group's one tab stop. */
function Opt({ children, count, on, onClick, role = 'radio', name, arrow, roomy, blocked, tabIndex, onKeyDown }) {
  const [h, setH] = React.useState(false);
  const pressed = role === 'checkbox' ? { role: 'checkbox', 'aria-checked': !!on } : { role: 'radio', 'aria-checked': !!on };
  return (
    <button type="button" {...pressed} aria-label={name} aria-disabled={blocked ? 'true' : undefined} tabIndex={tabIndex} onKeyDown={onKeyDown} onClick={blocked ? undefined : onClick} onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      style={{ ...RESET, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '7px 11px', ...(roomy ? { minHeight: 44 } : {}), font: `${on ? 500 : 400} 13px/1.3 ${BP.ui}`, color: blocked && !on ? BP.muted : BP.ink, cursor: blocked ? 'default' : 'pointer', background: on ? accent().passband : (h && !blocked ? accent().passbandSoft : 'transparent') }}>
      <span>{children}{arrow ? <span aria-hidden="true" style={{ marginLeft: 6, color: accent().ochre }}>{arrow}</span> : null}</span>
      {count != null ? <span style={{ ...numeric, color: on ? BP.ink : BP.muted }}>{count}</span> : null}
    </button>
  );
}
function Chip({ children, on, onClick }) {
  const [h, setH] = React.useState(false);
  return <button type="button" role="radio" aria-checked={!!on} onClick={onClick} onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
    style={{ font: `500 12px/1 ${BP.ui}`, padding: '6px 8px', cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0, background: on ? accent().ochreLight : '#fff', border: `1px solid ${on ? accent().ochre : (h ? accent().hairline : '#dcd7cd')}`, color: on ? BP.ink : (h ? BP.ink : BP.muted) }}>{children}</button>;
}

/* The one switch that gets flipped every visit, so it sits above everything it
   changes. "Seen" is ours to remember — Bandcamp stores no such state. */
/* The switches above the sections: what you have not heard, what artists put out, and the three
   story filters (not owned, purchasable, albums only), one per row with its count, so neither label is cut.
   One block since 2026-09-09: they all hide and reveal cards live, so they read as one kind of control. */
/* 033: `name` replaces the accessible name (a scene's holds its count); `cut` is a scene's row: 44 px tall, a long name cut with an
   ellipsis on one line and whole in `title`. */
function Switch({ label, title, on, count, onClick, name, cut }) {
  const [hov, setHov] = React.useState(false);
  return (
    <button type="button" role="checkbox" aria-checked={!!on} aria-label={name} onClick={onClick}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      title={title}
      style={{ ...RESET, display: 'flex', alignItems: 'center', gap: 9, padding: '9px 11px 9px 8px', cursor: 'pointer', borderBottom: RULE(), ...(cut ? { minHeight: 44 } : {}), borderLeft: `3px solid ${on ? accent().ochre : 'transparent'}`, background: on ? accent().passband : (hov ? accent().passbandSoft : 'transparent') }}>
      <span style={{ ...CHECK(on), width: 13, height: 13 }}></span>
      <span style={{ flexGrow: 1, font: `${on ? 500 : 400} 13px/1.3 ${BP.ui}`, color: on ? BP.ink : BP.muted, ...(cut ? { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } : {}) }}>{label}</span>
      {count != null ? <span style={{ ...numeric, color: on ? accent().ochre : BP.muted }}>{count}</span> : null}
    </button>
  );
}

/* 033: the fan's own scenes over the list, last in the filters: the rail's own checkbox rows, a name cut and whole in its title, the
   count in each row's name; None in the head while any is on; More scenes under the eight. `waiting` holds one row's height. */
const sceneName = (r) => `${r.label}, ${r.count} ${r.count === 1 ? 'album' : 'albums'}`;
function Scenes({ scenes, onScene }) {
  const any = scenes.rows.some((r) => r.on);
  const link = { ...RESET, font: `500 12px/1 ${BP.ui}`, color: BP.ink, cursor: 'pointer', textDecoration: 'underline', textDecorationColor: accent().ochre, textUnderlineOffset: 3, minHeight: 44, padding: '0 11px' };
  return (
    <div role="group" aria-label="Your scenes">
      {/* Who bought's head: the name, and None at its end while any is on (44 px to press). */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 44, padding: '0 11px', borderTop: RULE() }}>
        <span style={{ ...micro, color: accent().ochre, whiteSpace: 'nowrap' }}>Your scenes</span>
        {any ? <button type="button" onClick={(e) => onScene?.('clear', false, e)}
          style={{ marginLeft: 'auto', ...micro, fontFamily: BP.ui, color: BP.ink, background: 'transparent', border: 0, padding: 0, minHeight: 44, cursor: 'pointer' }}>None</button> : null}
      </div>
      {scenes.rows.map((r) => <Switch key={r.id} label={r.label} title={r.label} name={sceneName(r)} cut on={!!r.on} count={r.count} onClick={(e) => onScene?.(r.id, !r.on, e)} />)}
      {scenes.more ? <button type="button" onClick={(e) => onScene?.('more', true, e)} style={{ ...link, display: 'block', width: '100%', textAlign: 'left' }}>{`More scenes (${scenes.more})`}</button> : null}
      {scenes.waiting ? <div aria-hidden="true" style={{ minHeight: 44 }}></div> : null}
    </div>
  );
}

/* One fan buying forty records is most of why the feed is unscrollable, so the
   people are a filter axis like any other: ranked by how much of the feed they
   are, deselectable, with the long tail folded into one row. The solo control is
   always present (a hover-only control is no control from a keyboard). */
function FanRow({ fan, onToggle, onOnly }) {
  const [hov, setHov] = React.useState(false);
  const on = fan.on !== false;
  return (
    <div onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ display: 'flex', alignItems: 'center', background: hov ? accent().passbandSoft : 'transparent' }}>
      <button type="button" role="checkbox" aria-checked={on} onClick={() => onToggle?.(fan.id, !on)}
        title={`${fan.name} · ${fan.count} in this feed`}
        style={{ ...RESET, display: 'flex', alignItems: 'center', gap: 9, padding: '4px 4px 4px 11px', minHeight: 44, cursor: 'pointer', minWidth: 0 }}>
        <span style={CHECK(on)}></span>
        {fan.avatarUrl
          ? <img src={fan.avatarUrl} alt="" width="36" height="36" style={{ width: 36, height: 36, flexShrink: 0, objectFit: 'cover', display: 'block', opacity: on ? 1 : .4 }} />
          : <span style={{ width: 36, height: 36, flexShrink: 0, background: hatch(), opacity: on ? 1 : .4 }}></span>}
        <span style={{ flexGrow: 1, minWidth: 0, font: `400 12px/1.35 ${BP.ui}`, color: on ? BP.ink : BP.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textDecoration: on ? 'none' : 'line-through' }}>{fan.name}</span>
        <span style={{ ...numeric, fontSize: 11, color: on ? BP.muted : '#b9b3a7', flexShrink: 0 }}>{fan.count}</span>
      </button>
      {onOnly ? <button type="button" onClick={() => onOnly(fan.id)} aria-label={`Only ${fan.name}`}
        style={{ font: `500 11px/1 ${BP.ui}`, color: hov ? BP.ink : BP.muted, background: 'transparent', border: 0, padding: '5px 11px 5px 4px', cursor: 'pointer', flexShrink: 0 }}>only</button> : null}
    </div>
  );
}

/* "Working": three ochre squares that light in turn (the person asked for something that
   says working, not the mark, 2026-09-09). Opacity through the Web Animations API, staggered,
   so the component still ships no stylesheet and no keyframes; still under reduced motion. */
function WorkingDots() {
  const ref = React.useRef(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const runs = [];
    Array.from(el.children).forEach((dot, i) => {
      if (typeof dot.animate !== 'function') return;
      const a = dot.animate([{ opacity: .25 }, { opacity: 1 }, { opacity: .25 }], { duration: 1200, delay: i * 200, iterations: Infinity, easing: 'ease-in-out' });
      runs.push(a);
    });
    /* Pause, not cancel: cancel rejects `finished`, which nobody awaits but a test runner reports; the node is going away. */
    return () => runs.forEach((a) => { try { a.pause(); } catch { /* already gone */ } });
  }, []);
  return (
    <span ref={ref} data-bandpass-working="" aria-hidden="true" style={{ display: 'flex', gap: 3, flexShrink: 0 }}>
      {[0, 1, 2].map((i) => <span key={i} style={{ width: 4, height: 4, background: accent().ochre, opacity: .25 }}></span>)}
    </span>
  );
}

/* The background queue as one row directly under the header (moved from above the footer
   2026-09-09, the person's call: it has to be seen without scrolling the rail), two lines:
   the working glyph, what is being fetched and a clear button; then the progress with its
   count beside it. The passband fill says "still working" before the words do. */
function BackgroundRow({ background }) {
  const pct = background.of ? Math.min(100, Math.round((background.done / background.of) * 100)) : 0;
  const [hov, setHov] = React.useState(false);
  return (
    <div data-bandpass-row="background" style={{ padding: '7px 4px 9px 11px', background: accent().passband, borderBottom: RULE(), flexShrink: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 28 }}>
        <WorkingDots />
        <div style={{ font: `500 12px/1.35 ${BP.ui}`, color: BP.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0, flexGrow: 1 }}>{background.label}</div>
        {background.onClear ? (
          /* A 44 px hit box around an 11 px glyph, pulled in so the row keeps its height. */
          <button type="button" onClick={background.onClear} aria-label="Clear the queue" title="Clear the queue: stop fetching what is waiting"
            onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: 44, minHeight: 44, margin: '-10px 0', padding: 0, background: 'transparent', border: 0, cursor: 'pointer', color: hov ? BP.ink : BP.muted, flexShrink: 0 }}>
            <IconClose size={11} />
          </button>
        ) : null}
      </div>
      <div data-bandpass-row="background-progress" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4, paddingRight: 7 }}>
        <div role="progressbar" aria-label={background.label} aria-valuemin="0" aria-valuemax={background.of} aria-valuenow={background.done}
          style={{ height: 2, flexGrow: 1, background: 'rgba(255,255,255,0.6)' }}>
          <div style={{ height: '100%', width: `${pct}%`, background: accent().ochre, transition: 'width 240ms' }}></div>
        </div>
        <span style={{ ...numeric, fontSize: 11, color: BP.ink, flexShrink: 0 }}>{background.done} of {background.of}</span>
      </div>
    </div>
  );
}


/* Lives in the 232 px of dead gutter at 1440, so the host's 975 px block never moves.
   Only Order and Range set `dirty`: they need more of the feed than the page holds.
   Filters, fans and New only apply live. */

/* 009: the sources of the feed, only while recommendations are on. The active tab carries the
   accent's fill; the others are ink on the ground. Real buttons in a tablist, 44 px each. */
function Tabs({ tabs }) {
  /* 023: Feed, For you, Like this, each of ours drawn by its own flag (For you only while the browser is connected to
     the server); three short labels fit the 216 px rail. */
  const items = [{ id: 'feed', label: 'Feed' }, ...(tabs.recs ? [{ id: 'recs', label: 'For you' }] : []), ...(tabs.like ? [{ id: 'like', label: 'Like this' }] : [])];
  /* An active tab that is not drawn falls to Feed, so the tablist always has its one tab stop and a selected tab (UX review 2026-11-27). */
  const active = items.some((t) => t.id === tabs.active) ? tabs.active : 'feed';
  /* One tab stop (the active tab); the arrows, Home and End move the selection (UX review 2026-09-10). */
  const onKey = (e) => {
    const i = items.findIndex((t) => t.id === active);
    const next = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? items[(i + 1) % items.length] : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? items[(i - 1 + items.length) % items.length] : e.key === 'Home' ? items[0] : e.key === 'End' ? items[items.length - 1] : null;
    if (!next || next.id === active) return;
    e.preventDefault(); tabs.onSwitch?.(next.id);
    const el = e.currentTarget.parentElement?.querySelector(`[data-tab="${next.id}"]`); el?.focus();
  };
  return (
    <div role="tablist" aria-label="Feed source" style={{ display: 'flex', borderBottom: RULE(), flexShrink: 0 }}>
      {items.map((t) => {
        const on = active === t.id;
        return (
          <button key={t.id} type="button" role="tab" data-tab={t.id} aria-selected={String(on)} tabIndex={on ? 0 : -1} onKeyDown={onKey} onClick={() => { if (!on) tabs.onSwitch?.(t.id); }}
            style={{ ...RESET, flex: '1 1 0', minHeight: 44, whiteSpace: 'nowrap', ...micro, fontFamily: BP.ui, textAlign: 'center', color: BP.ink, ...(on ? FILL() : { background: 'transparent' }), boxShadow: on ? 'none' : `inset 0 -1px 0 ${accent().ruleOchre}`, cursor: on ? 'default' : 'pointer' }}>
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

export function FilterRail({
  width = 274, maxHeight, orders = [], order, orderReversed = false, orderGroup, ranges = [], range, filters = [],
  newOnly = false, newCount, onNewOnly, releasesOnly = false, releasesCount, onReleasesOnly,
  fans = [], fanListHeight = 196, otherFans = 0, otherCount = 0, otherOn = true,
  shown = 0, total = 0, dirty = false,
  scanning, onCancel, undo, onMarkAllSeen, announce, background,
  /* 009 (2026-09-10 rework), 023: the tabs, only while recommendations are on; the For you or Like this body under them. */
  tabs, recs, like, applyLabel, applyDisabled = false, accent: accentProp, scenes, onScene,
  onOrder, onRange, onFilter, onFan, onFansAll, onFanOnly, onOther, onReset, onApply,
}) {
  setAccent(accentProp ?? null);
  /* The job row sits above the filters, so its coming and going moved them a row under a press (live pass 2026-11-19). While
     the pointer is in the rail it neither comes nor goes: a row already up stays, on its last count once the queue empties;
     one that starts waits. It catches up when the pointer leaves. */
  const [inside, setInside] = React.useState(false);
  const held = React.useRef(background ?? null);
  if (!inside) held.current = background ?? null;
  const job = inside ? (held.current ? (held.current = background ?? held.current) : null) : background;
  const offCount = fans.filter((f) => f.on === false).length;
  const allOn = offCount === 0 && otherOn !== false;
  /* The footer is always the action; counts live in the receipt. `dirty` only emphasises it. An aria-disabled press still
     reaches `onApply`, so the caller can say why nothing happens (019 UX review). */
  const label = scanning ? (applyLabel === 'Find similar' ? 'Cancel' : 'Cancel scan') : (applyLabel ?? 'Rebuild feed');
  return (
    <div onMouseEnter={() => setInside(true)} onMouseLeave={() => setInside(false)} style={{ width, maxHeight, display: 'flex', flexDirection: 'column', background: BP.ground, border: `1px solid ${accent().hairline}`, borderTop: `3px solid ${accent().ochre}`, boxSizing: 'border-box', fontFamily: BP.ui }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 11px 9px', borderBottom: RULE(), flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <IconMark size={14} />
          <span style={{ font: `600 15px/1 ${BP.wordmark}`, letterSpacing: '-.3px', color: BP.ink }}>bandpass</span>
        </div>
        <span style={{ ...numeric, color: accent().ochre }}>{shown}</span>
      </div>
      {tabs ? <Tabs tabs={tabs} /> : null}
      {job ? <BackgroundRow background={job} /> : null}
      <div style={{ overflowY: 'auto', flex: '1 1 auto', minHeight: 0 }}>
        {recs ? <RecsControls {...recs} /> : null}
        {like ? <LikeControls {...like} /> : null}
        {/* Range first (the person, 2026-10-14): how far back the feed reaches is the one choice to understand and set before
            the rest, and with Order it is what Rebuild acts on. The first heading carries no rule; Filters under it takes one. */}
        {ranges.length ? <React.Fragment>
          <div style={{ padding: '11px 11px 4px' }}><span style={{ ...micro, color: accent().ochre }}>Range</span></div>
          <div role="radiogroup" aria-label="Range" style={{ display: 'flex', gap: 5, padding: '4px 11px 12px', flexWrap: 'wrap' }}>
            {ranges.map((r) => <Chip key={r.id} on={r.id === range} onClick={() => onRange?.(r.id)}>{r.label}</Chip>)}
          </div>
        </React.Fragment> : null}
        {onNewOnly || onReleasesOnly || filters.length ? (
          <div>
            <div style={{ padding: '11px 11px 4px', ...(ranges.length ? { borderTop: RULE() } : {}) }}><span style={{ ...micro, color: accent().ochre }}>Filters</span></div>
            {onNewOnly ? <Switch label="Unheard only" title="Hide anything you have already heard or marked as seen" on={newOnly} count={newCount} onClick={() => onNewOnly(!newOnly)} /> : null}
            {onReleasesOnly ? <Switch label="New releases only" title="Only what artists you follow put out; hide what fans bought" on={releasesOnly} count={releasesCount} onClick={() => onReleasesOnly(!releasesOnly)} /> : null}
            {filters.map((f) => <Switch key={f.id} label={f.label} on={!!f.on} count={f.count} onClick={() => onFilter?.(f.id, !f.on)} />)}
          </div>
        ) : null}
        {scenes ? <Scenes scenes={scenes} onScene={onScene} /> : null}
        {orders.length ? <div style={{ padding: '11px 11px 4px' }}><span style={{ ...micro, color: accent().ochre }}>Order</span></div> : null}
        {orders.length ? <div role="radiogroup" aria-label="Order" aria-describedby={orderGroup?.line ? 'bp-order-line' : undefined}>{orders.map((o, i) => {
          const on = o.id === order;
          /* An order that does not reverse (027: List order, Blended) has one name and no arrow. */
          const flips = o.reversible !== false;
          const name = on && o.names ? (orderReversed && flips ? o.names.reversed : o.names.forward) : undefined;
          /* 027 AC-22: with `orderGroup` the group is one tab stop (the chosen row, else the first) and the arrows, Home and End move the
             focus without choosing: a press asks the server, and Your taste pressed again reverses, so moving is not choosing. */
          const stop = orders.some((x) => x.id === order) ? on : i === 0;
          const onKey = orderGroup ? (e) => {
            const n = orders.length; const to = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
            if (to < 0) return;
            e.preventDefault(); e.currentTarget.parentElement?.children[to]?.focus();
          } : undefined;
          return <Opt key={o.id} on={on} count={o.count} name={name} arrow={on && flips ? (o.shuffle ? '\u21bb' : orderReversed ? '\u2191' : '\u2193') : undefined}
            roomy={!!orderGroup} blocked={!!orderGroup?.blocked} tabIndex={orderGroup ? (stop ? 0 : -1) : undefined} onKeyDown={onKey} onClick={() => onOrder?.(o.id)}>{o.label}</Opt>;
        })}</div> : null}
        {orders.length && orderGroup?.line ? <div id="bp-order-line" style={{ padding: '4px 11px 10px', font: `400 12px/1.4 ${BP.ui}`, color: BP.muted }}>{orderGroup.line}</div> : null}
        {fans.length ? <React.Fragment>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 11px 6px', borderTop: RULE() }}>
            <span style={{ ...micro, color: accent().ochre }}>Who bought</span>
            {offCount ? <span style={{ ...numeric, fontSize: 11, color: BP.muted }}>{offCount} hidden</span> : null}
            <button type="button" onClick={() => onFansAll?.(!allOn)}
              style={{ marginLeft: 'auto', ...micro, fontFamily: BP.ui, color: BP.ink, background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }}>
              {allOn ? 'None' : 'All'}
            </button>
          </div>
          <div style={{ maxHeight: fanListHeight, overflowY: 'auto', paddingBottom: 4 }}>
            {fans.map((f) => <FanRow key={f.id} fan={f} onToggle={onFan} onOnly={onFanOnly} />)}
          </div>
          {otherFans ? (
            <button type="button" role="checkbox" aria-checked={otherOn !== false} onClick={() => onOther?.(otherOn === false)}
              style={{ ...RESET, display: 'flex', alignItems: 'center', gap: 8, padding: '6px 11px', borderTop: RULE(), cursor: 'pointer' }}>
              <span style={CHECK(otherOn !== false)}></span>
              <span style={{ flexGrow: 1, font: `400 12px/1.35 ${BP.ui}`, color: otherOn !== false ? BP.ink : BP.muted, textDecoration: otherOn !== false ? 'none' : 'line-through' }}>
                Everyone else <span style={{ color: BP.muted }}>({otherFans})</span>
              </span>
              <span style={{ ...numeric, fontSize: 11, color: BP.muted }}>{otherCount}</span>
            </button>
          ) : null}
        </React.Fragment> : null}
      </div>
      {onMarkAllSeen || undo ? (
        <div style={{ padding: '8px 11px', borderTop: RULE(), flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
          {undo
            ? <React.Fragment>
                <span style={{ font: `400 12px/1.35 ${BP.ui}`, color: BP.muted, flexGrow: 1 }}>{undo.label}</span>
                <button type="button" onClick={undo.onUndo} style={{ ...micro, fontFamily: BP.ui, color: BP.ink, background: 'transparent', border: `1px solid ${accent().hairline}`, padding: '4px 8px', cursor: 'pointer' }}>Undo</button>
              </React.Fragment>
            : <button type="button" onClick={onMarkAllSeen} style={{ ...RESET, ...micro, fontFamily: BP.ui, color: BP.ink, cursor: 'pointer', width: 'auto' }}>Mark all as seen</button>}
        </div>
      ) : null}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: 11, borderTop: RULE(), flexShrink: 0 }}>
        <button type="button" onClick={onReset} style={{ ...micro, fontFamily: BP.ui, color: BP.muted, background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }}>Reset</button>
        <button type="button" onClick={scanning ? onCancel : onApply} aria-live={scanning ? 'polite' : undefined} aria-disabled={applyDisabled && !scanning ? 'true' : undefined}
          style={{ ...micro, fontFamily: BP.ui, ...(dirty || scanning ? FILL() : { background: 'transparent', color: applyDisabled ? BP.muted : BP.ink, boxShadow: `inset 0 0 0 1px ${accent().hairline}` }), border: 0, padding: '6px 10px', cursor: applyDisabled && !scanning ? 'default' : 'pointer' }}>
          {label}
        </button>
      </div>
      <div role="status" aria-live="polite" style={SR_ONLY}>{announce ?? (scanning ? `${scanning.label} ${scanning.done} of ${scanning.of}` : '')}</div>
    </div>
  );
}
