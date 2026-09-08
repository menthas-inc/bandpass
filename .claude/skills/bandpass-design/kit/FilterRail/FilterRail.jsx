import { BP, micro, numeric, hatch } from '../theme.js';
import { IconMark } from '../Glyphs/Glyphs.jsx';

const RULE = `1px solid ${BP.ruleOchre}`;

function Section({ children }) {
  return <div style={{ padding: '12px 11px 6px', borderTop: RULE }}><span style={{ ...micro, color: BP.ochre }}>{children}</span></div>;
}
function Opt({ children, count, on, onClick }) {
  const [h, setH] = React.useState(false);
  return (
    <div role="button" tabIndex="0" onClick={onClick} onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '7px 11px', font: `${on ? 500 : 400} 13px/1.3 ${BP.ui}`, color: BP.ink, cursor: 'pointer', background: on ? BP.passband : (h ? BP.passbandSoft : 'transparent') }}>
      <span>{children}</span>
      {count != null ? <span style={{ ...numeric, color: on ? BP.ink : BP.muted }}>{count}</span> : null}
    </div>
  );
}
function Chip({ children, on, onClick }) {
  const [h, setH] = React.useState(false);
  return <button onClick={onClick} onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
    style={{ font: `500 12px/1 ${BP.ui}`, padding: '6px 8px', cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0, background: on ? BP.ochre : '#fff', border: `1px solid ${on ? BP.ochre : (h ? BP.hairline : '#dcd7cd')}`, color: on ? '#fff' : (h ? BP.ink : BP.muted) }}>{children}</button>;
}

/* The one switch that gets flipped every visit, so it sits above everything it
   changes. "Seen" is ours to remember — Bandcamp stores no such state. */
function NewOnly({ on, count, onClick }) {
  const [hov, setHov] = React.useState(false);
  return (
    <div role="button" tabIndex="0" onClick={onClick}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      title="Hide anything you have already seen or played"
      style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '9px 11px 9px 8px', cursor: 'pointer', borderBottom: RULE, borderLeft: `3px solid ${on ? BP.ochre : 'transparent'}`, background: on ? BP.passband : (hov ? BP.passbandSoft : 'transparent') }}>
      <span style={{ width: 13, height: 13, flexShrink: 0, background: on ? BP.ochre : 'transparent', boxShadow: `inset 0 0 0 1px ${on ? BP.ochre : '#c5bfb3'}` }}></span>
      <span style={{ flexGrow: 1, font: `${on ? 500 : 400} 13px/1.3 ${BP.ui}`, color: on ? BP.ink : BP.muted }}>New only</span>
      {count != null ? <span style={{ ...numeric, color: on ? BP.ochre : BP.muted }}>{count}</span> : null}
    </div>
  );
}

/* One fan buying forty records is most of why the feed is unscrollable, so the
   people are a filter axis like any other: ranked by how much of the feed they
   are, deselectable, with the long tail folded into one row. */
function FanRow({ fan, onToggle, onOnly }) {
  const [hov, setHov] = React.useState(false);
  const on = fan.on !== false;
  return (
    <div role="button" tabIndex="0" onClick={() => onToggle?.(fan.id, !on)}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      title={`${fan.name} · ${fan.count} in this feed`}
      style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 11px', cursor: 'pointer', background: hov ? BP.passbandSoft : 'transparent' }}>
      <span style={{ width: 10, height: 10, flexShrink: 0, background: on ? BP.ochre : 'transparent', boxShadow: `inset 0 0 0 1px ${on ? BP.ochre : '#c5bfb3'}` }}></span>
      <span style={{ width: 18, height: 18, flexShrink: 0, background: fan.avatarUrl ? `center/cover no-repeat url(${fan.avatarUrl})` : hatch(), opacity: on ? 1 : .4 }}></span>
      <span style={{ flexGrow: 1, minWidth: 0, font: `400 12px/1.35 ${BP.ui}`, color: on ? BP.ink : BP.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textDecoration: on ? 'none' : 'line-through' }}>{fan.name}</span>
      {hov && onOnly
        ? <button onClick={(e) => { e.stopPropagation(); onOnly(fan.id); }}
            style={{ font: `500 11px/1 ${BP.ui}`, color: BP.ochre, background: 'transparent', border: 0, padding: 0, cursor: 'pointer', flexShrink: 0 }}>only</button>
        : <span style={{ ...numeric, fontSize: 11, color: on ? BP.muted : '#b9b3a7', flexShrink: 0 }}>{fan.count}</span>}
    </div>
  );
}

/* Lives in the 232 px of dead gutter at 1440, so the host's 975 px block never moves. */
export function FilterRail({
  width = 216, orders = [], order, ranges = [], range, filters = [],
  newOnly = false, newCount, onNewOnly,
  fans = [], fanListHeight = 196, otherFans = 0, otherCount = 0, otherOn = true,
  shown = 0, total = 0, dirty = false,
  onOrder, onRange, onFilter, onFan, onFansAll, onFanOnly, onOther, onReset, onApply,
}) {
  const offCount = fans.filter((f) => f.on === false).length;
  const allOn = offCount === 0 && otherOn !== false;
  return (
    <div style={{ width, background: BP.ground, border: `1px solid ${BP.hairline}`, borderTop: `3px solid ${BP.ochre}`, boxSizing: 'border-box', fontFamily: BP.ui }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 11px 9px', borderBottom: RULE }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <IconMark size={14} />
          <span style={{ font: `600 15px/1 ${BP.wordmark}`, letterSpacing: '-.3px', color: BP.ink }}>bandpass</span>
        </div>
        <span style={{ ...numeric, color: BP.ochre }}>{shown}</span>
      </div>
      {onNewOnly ? <NewOnly on={newOnly} count={newCount} onClick={() => onNewOnly(!newOnly)} /> : null}
      {orders.length ? <div style={{ padding: '11px 11px 4px' }}><span style={{ ...micro, color: BP.ochre }}>Order</span></div> : null}
      {orders.map((o) => <Opt key={o.id} on={o.id === order} count={o.count} onClick={() => onOrder?.(o.id)}>{o.label}</Opt>)}
      {ranges.length ? <React.Fragment>
        <Section>Range</Section>
        <div style={{ display: 'flex', gap: 5, padding: '4px 11px 12px', flexWrap: 'wrap' }}>
          {ranges.map((r) => <Chip key={r.id} on={r.id === range} onClick={() => onRange?.(r.id)}>{r.label}</Chip>)}
        </div>
      </React.Fragment> : null}
      {filters.length ? <React.Fragment>
        <Section>Only show</Section>
        {filters.map((f) => <Opt key={f.id} on={!!f.on} count={f.count} onClick={() => onFilter?.(f.id, !f.on)}>{f.label}</Opt>)}
      </React.Fragment> : null}
      {fans.length ? <React.Fragment>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '12px 11px 6px', borderTop: RULE }}>
          <span style={{ ...micro, color: BP.ochre }}>Who bought</span>
          {offCount ? <span style={{ ...numeric, fontSize: 11, color: BP.muted }}>{offCount} hidden</span> : null}
          <button onClick={() => onFansAll?.(!allOn)}
            style={{ marginLeft: 'auto', ...micro, fontFamily: BP.ui, color: BP.ochre, background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }}>
            {allOn ? 'None' : 'All'}
          </button>
        </div>
        <div style={{ maxHeight: fanListHeight, overflowY: 'auto', paddingBottom: 4 }}>
          {fans.map((f) => <FanRow key={f.id} fan={f} onToggle={onFan} onOnly={onFanOnly} />)}
        </div>
        {otherFans ? (
          <div role="button" tabIndex="0" onClick={() => onOther?.(otherOn === false)}
            style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 11px', borderTop: RULE, cursor: 'pointer' }}>
            <span style={{ width: 10, height: 10, flexShrink: 0, background: otherOn !== false ? BP.ochre : 'transparent', boxShadow: `inset 0 0 0 1px ${otherOn !== false ? BP.ochre : '#c5bfb3'}` }}></span>
            <span style={{ flexGrow: 1, font: `400 12px/1.35 ${BP.ui}`, color: otherOn !== false ? BP.ink : BP.muted, textDecoration: otherOn !== false ? 'none' : 'line-through' }}>
              Everyone else <span style={{ color: BP.muted }}>({otherFans})</span>
            </span>
            <span style={{ ...numeric, fontSize: 11, color: BP.muted }}>{otherCount}</span>
          </div>
        ) : null}
      </React.Fragment> : null}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: 11, borderTop: RULE }}>
        <button onClick={onReset} style={{ ...micro, fontFamily: BP.ui, color: BP.muted, background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }}>Reset</button>
        <button onClick={onApply} style={{ ...micro, fontFamily: BP.ui, color: '#fff', background: BP.ochre, border: 0, padding: '6px 10px', cursor: 'pointer' }}>
          {dirty ? 'Rebuild feed' : `${shown} of ${total}`}
        </button>
      </div>
    </div>
  );
}
