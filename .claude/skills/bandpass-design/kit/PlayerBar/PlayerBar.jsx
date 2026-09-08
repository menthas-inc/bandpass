import { BP, micro, numeric, hatch } from '../theme.js';
import { IconPrev, IconNext, IconPlay, IconPause, IconHeart, IconExternal, IconMark } from '../Glyphs/Glyphs.jsx';
import { Scrubber } from '../Scrubber/Scrubber.jsx';

function IconBtn({ children, onClick, title, on }) {
  const [h, setH] = React.useState(false);
  return (
    <button onClick={onClick} title={title} aria-label={title}
      onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      style={{ width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 0, padding: 0, cursor: 'pointer', color: on ? BP.ochreLight : BP.paper, background: h ? 'rgba(186,117,23,0.28)' : 'transparent' }}>
      {children}
    </button>
  );
}
function Pill({ children, onClick, on }) {
  const [h, setH] = React.useState(false);
  return (
    <button onClick={onClick}
      onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      style={{
        ...micro, fontFamily: BP.ui, padding: '6px 10px', border: 0, cursor: 'pointer',
        color: on ? '#fff' : BP.ochreLight,
        background: on ? (h ? '#a4650f' : BP.ochre) : (h ? 'rgba(186,117,23,0.28)' : 'transparent'),
        boxShadow: on ? 'none' : `inset 0 0 0 1px ${BP.hairline}`,
      }}>{children}</button>
  );
}

/* The fixed bottom bar. The scrubber gets its own full-width row rather than a
   hairline on the bar's top edge: 40 px of hit area, and 1440 px of travel means
   about a third of a second per pixel on a seven-minute track. */
export function PlayerBar({
  track = {}, position = 0, buffered = 0, playing = false, wishlisted = false,
  queueCount = 0, albumCount = 0, drawer = 'none',
  onPlayPause, onPrev, onNext, onSeek, onWishlist, onOpen, onDrawer,
  fixed = true, showMark = true, children,
}) {
  const duration = track.duration || 0;
  return (
    <div style={{
      ...(fixed ? { position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 2147483000 } : { position: 'relative', width: '100%' }),
      background: BP.ink, borderTop: `3px solid ${BP.ochre}`, fontFamily: BP.ui, boxSizing: 'border-box',
    }}>
      {children}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, height: 56, padding: '0 20px', borderTop: children ? `1px solid ${BP.ruleInk}` : 'none' }}>
        <div style={{ width: 44, height: 44, flexShrink: 0, background: track.artUrl ? `center/cover no-repeat url(${track.artUrl})` : hatch('#4a4845', '#403e3b') }}></div>
        <div style={{ width: 232, flexShrink: 0, minWidth: 0 }}>
          <div style={{ font: `500 13px/1.35 ${BP.ui}`, color: BP.paper, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{track.title || '—'}</div>
          <div style={{ font: `400 12px/1.35 ${BP.ui}`, color: BP.onInk, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {track.artist}{track.album ? ` — ${track.album}` : ''}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginLeft: 10 }}>
          <IconBtn onClick={onPrev} title="Previous track"><IconPrev /></IconBtn>
          <button onClick={onPlayPause} title={playing ? 'Pause' : 'Play'} aria-label={playing ? 'Pause' : 'Play'}
            style={{ width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 0, padding: 0, cursor: 'pointer', background: BP.ochre, color: '#fff' }}>
            {playing ? <IconPause /> : <IconPlay />}
          </button>
          <IconBtn onClick={onNext} title="Next track"><IconNext /></IconBtn>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          <IconBtn onClick={onWishlist} title={wishlisted ? 'In your wishlist' : 'Add to wishlist'} on={wishlisted}><IconHeart filled={wishlisted} /></IconBtn>
          <IconBtn onClick={onOpen} title="Open on Bandcamp in a new tab"><IconExternal /></IconBtn>
          {albumCount ? <Pill on={drawer === 'album'} onClick={() => onDrawer?.(drawer === 'album' ? 'none' : 'album')}>Album · {albumCount}</Pill> : null}
          {queueCount ? <Pill on={drawer === 'queue'} onClick={() => onDrawer?.(drawer === 'queue' ? 'none' : 'queue')}>Queue · {queueCount}</Pill> : null}
          {showMark ? <span style={{ display: 'flex', alignItems: 'center', marginLeft: 6, opacity: .9 }}><IconMark size={15} fill={BP.ochre} /></span> : null}
        </div>
      </div>
      <div style={{ padding: '0 20px 4px', borderTop: `1px solid ${BP.ruleInk}` }}>
        <Scrubber position={position} duration={duration} buffered={buffered} onSeek={onSeek} tone="dark" />
      </div>
    </div>
  );
}
