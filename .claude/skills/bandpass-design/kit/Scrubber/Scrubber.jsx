import { BP, numeric } from '../theme.js';
import { fmt } from '../theme.js';

const TONES = {
  dark: { rail: 'rgba(241,239,232,0.16)', buffered: 'rgba(186,117,23,0.30)', played: BP.ochreLight, handle: BP.ochreLight, elapsed: BP.ochreLight, remaining: BP.onInk, tip: BP.paper, tipBg: '#141312' },
  light: { rail: '#e6e0d4', buffered: 'rgba(186,117,23,0.22)', played: BP.ochre, handle: BP.ochre, elapsed: BP.ochre, remaining: BP.muted, tip: BP.paper, tipBg: BP.ink },
};

/* A scrub target you cannot miss: the whole row is the hit area (40 px by default),
   the rail thickens under the pointer, and the time under the cursor is previewed
   before you commit. Arrow keys nudge 5 s, shift-arrow 30 s. */
export function Scrubber({
  position = 0, duration = 0, buffered = 0, onSeek,
  tone = 'dark', hitHeight = 40, railHeight = 4, railHeightActive = 8,
  rightTime = 'remaining', showTimes = true, timeWidth = 46, label = 'Seek',
}) {
  const t = TONES[tone] || TONES.dark;
  const zone = React.useRef(null);
  const [hover, setHover] = React.useState(false);
  const [hoverSec, setHoverSec] = React.useState(null);
  const [drag, setDrag] = React.useState(null);
  const [focus, setFocus] = React.useState(false);

  const secAt = (clientX) => {
    const el = zone.current; if (!el || !duration) return 0;
    const r = el.getBoundingClientRect();
    return Math.min(duration, Math.max(0, ((clientX - r.left) / r.width) * duration));
  };
  const shown = drag != null ? drag : position;
  const pct = duration ? Math.min(100, (shown / duration) * 100) : 0;
  const active = hover || drag != null;
  const h = active ? railHeightActive : railHeight;
  const hs = active ? 16 : 12;

  const down = (e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag(secAt(e.clientX));
  };
  const move = (e) => {
    const s = secAt(e.clientX);
    setHoverSec(s);
    if (drag != null) setDrag(s);
  };
  const up = (e) => {
    if (drag != null) { onSeek?.(drag); setDrag(null); }
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };
  const key = (e) => {
    const step = e.shiftKey ? 30 : 5;
    let n = null;
    if (e.key === 'ArrowLeft') n = position - step;
    else if (e.key === 'ArrowRight') n = position + step;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = duration;
    if (n == null) return;
    e.preventDefault();
    onSeek?.(Math.min(duration, Math.max(0, n)));
  };

  const right = rightTime === 'total' ? fmt(duration) : '-' + fmt(Math.max(0, duration - shown));
  const tipPct = duration && hoverSec != null ? Math.min(100, (hoverSec / duration) * 100) : 0;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontFamily: BP.ui, width: '100%' }}>
      {showTimes ? <span style={{ ...numeric, color: t.elapsed, width: timeWidth, flexShrink: 0 }}>{fmt(shown)}</span> : null}
      <div
        ref={zone} role="slider" tabIndex="0" aria-label={label}
        aria-valuemin="0" aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(shown)} aria-valuetext={fmt(shown)}
        onPointerDown={down} onPointerMove={move} onPointerUp={up}
        onPointerEnter={() => setHover(true)} onPointerLeave={() => { setHover(false); setHoverSec(null); }}
        onKeyDown={key} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        style={{ position: 'relative', flexGrow: 1, height: hitHeight, display: 'flex', alignItems: 'center', cursor: 'pointer', touchAction: 'none', outline: 'none', boxShadow: focus ? `inset 0 0 0 2px ${t.handle}` : 'none' }}
      >
        <div style={{ position: 'relative', width: '100%', height: h, background: t.rail, transition: 'height 90ms linear' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, height: '100%', width: `${Math.min(100, buffered * 100)}%`, background: t.buffered }}></div>
          <div style={{ position: 'absolute', left: 0, top: 0, height: '100%', width: `${pct}%`, background: t.played }}></div>
          <div style={{ position: 'absolute', left: `${pct}%`, top: '50%', width: hs, height: hs, marginLeft: -hs / 2, marginTop: -hs / 2, background: t.handle, transition: 'width 90ms linear, height 90ms linear, margin 90ms linear' }}></div>
        </div>
        {hoverSec != null && drag == null ? (
          <div style={{ position: 'absolute', left: `${tipPct}%`, bottom: '50%', marginBottom: 12, transform: 'translateX(-50%)', background: t.tipBg, color: t.tip, padding: '4px 7px', pointerEvents: 'none', ...numeric, whiteSpace: 'nowrap' }}>{fmt(hoverSec)}</div>
        ) : null}
      </div>
      {showTimes ? <span style={{ ...numeric, color: t.remaining, width: timeWidth, flexShrink: 0, textAlign: 'right' }}>{right}</span> : null}
    </div>
  );
}
