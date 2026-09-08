import { BP, micro, numeric, hatch } from '../theme.js';
import { IconClose, IconMark } from '../Glyphs/Glyphs.jsx';
import { fmt } from '../theme.js';

function Ghost({ children, onClick }) {
  const [h, setH] = React.useState(false);
  return <button type="button" onClick={onClick} onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
    style={{ ...micro, fontFamily: BP.ui, color: BP.ochreLight, background: h ? 'rgba(186,117,23,0.28)' : 'transparent', border: 0, boxShadow: `inset 0 0 0 1px ${BP.hairline}`, padding: '6px 10px', minHeight: 44, cursor: 'pointer' }}>{children}</button>;
}

/* A row is two real buttons: play it, remove it. Both reachable without a pointer. */
function Row({ n, t, onPlay, onRemove }) {
  const [h, setH] = React.useState(false);
  return (
    <div onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      style={{ display: 'flex', alignItems: 'center', gap: 6, borderTop: `1px solid ${BP.ruleInk}`, background: h ? 'rgba(186,117,23,0.14)' : 'transparent' }}>
      <button type="button" onClick={onPlay} aria-label={`Play ${t.title || 'track'}`}
        style={{ flexGrow: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 11, padding: '7px 0', minHeight: 44, border: 0, background: 'transparent', cursor: 'pointer', textAlign: 'left', color: 'inherit', font: 'inherit' }}>
        <span style={{ ...numeric, width: 18, color: BP.ochreLight, textAlign: 'right' }}>{n}</span>
        {t.artUrl
          ? <img src={t.artUrl} alt="" width="30" height="30" style={{ width: 30, height: 30, flexShrink: 0, objectFit: 'cover', display: 'block' }} />
          : <span aria-hidden="true" style={{ width: 30, height: 30, flexShrink: 0, background: hatch('#4a4845', '#403e3b') }}></span>}
        <span style={{ flexGrow: 1, minWidth: 0 }}>
          <span style={{ display: 'block', font: `400 13px/1.35 ${BP.ui}`, color: BP.paper, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title}</span>
          <span style={{ display: 'block', font: `400 11px/1.3 ${BP.ui}`, color: BP.onInk, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.artist}</span>
        </span>
        <span style={{ ...numeric, color: BP.onInk }}>{fmt(t.duration)}</span>
      </button>
      <button type="button" onClick={onRemove} aria-label={`Remove ${t.title || 'track'} from queue`}
        style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 0, background: 'transparent', color: BP.onInk, cursor: 'pointer', opacity: h ? 1 : .55 }}>
        <IconClose />
      </button>
    </div>
  );
}

/* Opens upward from the player bar, so the feed behind it never reflows. */
export function QueueDrawer({ tracks = [], columns = 2, maxHeight = 260, onClear, onShuffle, onPlay, onRemove }) {
  const total = tracks.reduce((a, t) => a + (t.duration || 0), 0);
  const mins = Math.round(total / 60);
  return (
    <div style={{ fontFamily: BP.ui }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '11px 20px 9px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <IconMark size={13} fill={BP.ochre} />
          <span style={{ ...micro, color: BP.ochreLight }}>Up next</span>
          <span style={{ ...numeric, color: BP.onInk }}>{tracks.length} tracks · {mins} min</span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Ghost onClick={onClear}>Clear</Ghost>
          <Ghost onClick={onShuffle}>Shuffle</Ghost>
        </div>
      </div>
      <div style={{ padding: '0 20px 10px', display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))`, gap: '0 40px', maxHeight, overflowY: 'auto' }}>
        {tracks.map((t, i) => <Row key={t.id ?? i} n={i + 1} t={t} onPlay={() => onPlay?.(t, i)} onRemove={() => onRemove?.(t, i)} />)}
      </div>
    </div>
  );
}
