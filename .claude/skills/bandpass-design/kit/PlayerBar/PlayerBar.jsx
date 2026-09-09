import { BP, micro, numeric, hatch } from '../theme.js';
import { IconPrev, IconNext, IconPlay, IconPause, IconHeart, IconExternal, IconMark, IconCart, IconFollow } from '../Glyphs/Glyphs.jsx';
import { Scrubber } from '../Scrubber/Scrubber.jsx';

/* Every control is a 44 px hit box (the drawn glyph is smaller) with a name. */
function IconBtn({ children, onClick, title, on, pending, disabled, pressed }) {
  const [h, setH] = React.useState(false);
  return (
    <button type="button" onClick={onClick} title={title} aria-label={title} aria-busy={pending ? 'true' : undefined} disabled={disabled} aria-pressed={pressed === undefined ? undefined : pressed ? 'true' : 'false'}
      onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 0, padding: 0, cursor: disabled ? 'default' : 'pointer', color: on ? BP.ochreLight : BP.paper, background: h && !disabled ? 'rgba(186,117,23,0.28)' : 'transparent', opacity: pending ? .5 : disabled ? .35 : 1 }}>
      {children}
    </button>
  );
}
function Pill({ children, onClick, on, controls, pressed, label, pending }) {
  const [h, setH] = React.useState(false);
  return (
    <button type="button" onClick={onClick} aria-expanded={controls ? (on ? 'true' : 'false') : undefined} aria-controls={controls}
      aria-pressed={pressed === undefined ? undefined : pressed ? 'true' : 'false'} aria-label={label} aria-busy={pending ? 'true' : undefined}
      onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      style={{
        ...micro, fontFamily: BP.ui, padding: '6px 10px', minHeight: 44, border: 0, cursor: 'pointer',
        color: on ? BP.ink : BP.ochreLight, opacity: pending ? .6 : 1,
        background: on ? (h ? '#f2ad48' : BP.ochreLight) : (h ? 'rgba(186,117,23,0.28)' : 'transparent'),
        boxShadow: on ? 'none' : `inset 0 0 0 1px ${BP.hairline}`,
      }}>{children}</button>
  );
}

/* The fixed bottom bar. The scrubber gets its own full-width row rather than a
   hairline on the bar's top edge: 40 px of hit area, and 1440 px of travel means
   about a third of a second per pixel on a seven-minute track. The drawers come
   in as children and open upward, overlaying the feed, never reflowing it. */
export function PlayerBar({
  track = {}, position = 0, buffered = 0, playing = false, wishlisted = false, wishlistPending = false,
  following = false, followPending = false, cartLabel, inCart = false, cartPending = false, busy = false, restored = false, note, nextDisabled = false, announce,
  queueCount = 0, albumCount = 0, albumPill = false, drawer = 'none',
  onPlayPause, onPrev, onNext, onSeek, onWishlist, onFollow, onCart, onOpen, onDrawer,
  fixed = true, showMark = true, children,
}) {
  const duration = track.duration || 0;
  const sub = [track.artist, track.album].filter(Boolean).join(' · ');
  const line = busy ? 'Loading…' : restored ? 'Paused where you left it' : note || sub;
  return (
    <div style={{
      ...(fixed ? { position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 2147483000 } : { position: 'relative', width: '100%' }),
      background: BP.ink, borderTop: `3px solid ${BP.ochre}`, fontFamily: BP.ui, boxSizing: 'border-box',
    }}>
      {children ? <div id="bp-drawer" role="region" aria-label={drawer === 'queue' ? 'Queue' : 'Album'} tabIndex="-1" style={{ outline: 'none' }}>{children}</div> : null}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, height: 56, padding: '0 20px', borderTop: children ? `1px solid ${BP.ruleInk}` : 'none' }}>
        {track.artUrl
          ? <img src={track.artUrl} alt="" width="44" height="44" style={{ width: 44, height: 44, flexShrink: 0, objectFit: 'cover', display: 'block' }} />
          : <div aria-hidden="true" style={{ width: 44, height: 44, flexShrink: 0, background: hatch('#4a4845', '#403e3b') }}></div>}
        <div style={{ flex: '1 1 120px', minWidth: 0 }}>
          <div style={{ font: `500 13px/1.35 ${BP.ui}`, color: BP.paper, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{track.title || 'Nothing playing'}</div>
          <div style={{ font: `400 12px/1.35 ${BP.ui}`, color: note || restored || busy ? BP.ochreLight : BP.onInk, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{line}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 0, marginLeft: 10 }}>
          <IconBtn onClick={onPrev} title="Previous track"><IconPrev /></IconBtn>
          <button type="button" onClick={onPlayPause} title={playing ? 'Pause' : 'Play'} aria-label={playing ? 'Pause' : 'Play'} aria-busy={busy ? 'true' : undefined}
            style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 0, padding: 0, cursor: 'pointer', background: 'transparent' }}>
            <span style={{ width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', background: BP.ochreLight, color: BP.ink, opacity: busy ? .6 : 1 }}>{playing ? <IconPause /> : <IconPlay />}</span>
          </button>
          <IconBtn onClick={onNext} title="Next track" disabled={nextDisabled}><IconNext /></IconBtn>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 }}>
          <IconBtn onClick={onWishlist} title={wishlisted ? 'In your wishlist' : 'Add to wishlist'} on={wishlisted} pending={wishlistPending}><IconHeart filled={wishlisted} /></IconBtn>
          {onFollow ? <IconBtn onClick={onFollow} title={`Follow ${track.artist || 'this artist'}`} on={following} pressed={following} pending={followPending}><IconFollow filled={following} /></IconBtn> : null}
          {onCart ? <IconBtn onClick={onCart} title={cartLabel || 'Add to cart'} on={inCart} pressed={inCart ? true : undefined} pending={cartPending}><IconCart filled={inCart} /></IconBtn> : null}
          {onOpen ? <IconBtn onClick={onOpen} title="Open on Bandcamp in a new tab"><IconExternal /></IconBtn> : null}
          {/* The pills are abbreviated to keep the narrower bar's controls together (the person, 2026-09-09); the drawer region keeps the full words for its name. */}
          {albumPill || albumCount ? <Pill on={drawer === 'album'} controls="bp-drawer" onClick={() => onDrawer?.(drawer === 'album' ? 'none' : 'album')}>{albumCount ? `Albm · ${albumCount}` : 'Albm'}</Pill> : null}
          {onDrawer ? <Pill on={drawer === 'queue'} controls="bp-drawer" onClick={() => onDrawer?.(drawer === 'queue' ? 'none' : 'queue')}>{queueCount ? `Que · ${queueCount}` : 'Que'}</Pill> : null}
          {showMark ? <span style={{ display: 'flex', alignItems: 'center', marginLeft: 6, opacity: .9 }}><IconMark size={15} fill={BP.ochre} /></span> : null}
        </div>
      </div>
      <div style={{ padding: '0 20px 4px', borderTop: `1px solid ${BP.ruleInk}` }}>
        <Scrubber position={position} duration={duration} buffered={buffered} onSeek={onSeek} tone="dark" />
      </div>
      <div role="status" aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>{announce ?? ''}</div>
    </div>
  );
}
