import { BP, micro, numeric, hatch } from '../theme.js';
import { PricePicker } from '../PricePicker/PricePicker.jsx';
import { IconPrev, IconNext, IconPlay, IconPause, IconHeart, IconExternal, IconMark, IconCart, IconFollow, IconSpeaker, IconOwned } from '../Glyphs/Glyphs.jsx';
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

/* The volume column (2026-09-09): a 44 px column snapped to the bar's right, the slider standing
   above the speaker. Global to Bandpass: the caller feeds `volume` back from the player, so every
   tab's bar agrees. Arrows and the wheel step by 5 %, Home and End go to the ends, the speaker
   mutes and brings the last level back. Ochre fill from the bottom on the ink ground. */
const STEP = 0.05;
const round2 = (v) => Math.round(v * 100) / 100;
function VolumeColumn({ volume, onVolume }) {
  const track = React.useRef(null);
  const [hov, setHov] = React.useState(false);
  const [focus, setFocus] = React.useState(false);
  const last = React.useRef(volume > 0 ? volume : 1);
  React.useEffect(() => { if (volume > 0) last.current = volume; }, [volume]);
  const set = (v) => onVolume(round2(Math.max(0, Math.min(1, v))));
  const fromPointer = (e) => {
    const el = track.current; if (!el) return;
    const r = el.getBoundingClientRect(); if (!r.height) return;
    set(1 - (e.clientY - r.top) / r.height);
  };
  const onPointerDown = (e) => {
    e.preventDefault();
    fromPointer(e);
    const move = (ev) => fromPointer(ev);
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const onKey = (e) => {
    const k = e.key;
    if (k === 'ArrowUp' || k === 'ArrowRight') set(volume + STEP);
    else if (k === 'ArrowDown' || k === 'ArrowLeft') set(volume - STEP);
    else if (k === 'Home') set(0);
    else if (k === 'End') set(1);
    else return;
    e.preventDefault(); e.stopPropagation();
  };
  const onWheel = (e) => { e.preventDefault(); set(volume + (e.deltaY < 0 ? STEP : -STEP)); };
  const pct = Math.round(volume * 100);
  const lit = hov || focus;
  return (
    <div data-bandpass-volume="" style={{ width: 44, flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', borderLeft: `1px solid ${BP.ruleInk}`, alignSelf: 'stretch' }}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}>
      <div ref={track} role="slider" tabIndex="0" aria-label="Volume" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="100" aria-valuenow={pct} aria-valuetext={`${pct} %`}
        onPointerDown={onPointerDown} onKeyDown={onKey} onWheel={onWheel} onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        style={{ flex: '1 1 auto', width: 44, minHeight: 40, display: 'flex', justifyContent: 'center', alignItems: 'stretch', padding: '10px 0 6px', boxSizing: 'border-box', cursor: 'pointer', outline: 'none', touchAction: 'none', boxShadow: focus ? `inset 0 0 0 2px ${BP.ochreLight}` : 'none' }}>
        <div style={{ position: 'relative', width: lit ? 6 : 4, background: BP.ruleInk, transition: 'width 120ms' }}>
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: `${pct}%`, background: lit ? BP.ochreLight : BP.ochre }}></div>
        </div>
      </div>
      <IconBtn onClick={() => (volume > 0 ? set(0) : set(last.current))} title={volume > 0 ? 'Mute' : 'Unmute'} on={volume === 0}><IconSpeaker muted={volume === 0} /></IconBtn>
    </div>
  );
}

/* The fixed bottom bar. The scrubber gets its own full-width row rather than a
   hairline on the bar's top edge: 40 px of hit area, and 1440 px of travel means
   about a third of a second per pixel on a seven-minute track. The drawers come
   in as children and open upward, overlaying the feed, never reflowing it. */
export function PlayerBar({
  track = {}, position = 0, buffered = 0, playing = false, owned = false, wishlisted = false, wishlistPending = false,
  following = false, followPending = false, cartLabel, inCart = false, cartPending = false, busy = false, restored = false, note, nextDisabled = false, announce,
  albumCount = 0, albumPill = false, drawer = 'none',
  volume = 1, onVolume,
  onPlayPause, onPrev, onNext, onSeek, onWishlist, onFollow, onCart, onOpen, onDrawer,
  /* The price picker above the actions while a cart press waits for an amount (2026-09-14). */
  pricePicker = null,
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
      {/* With a drawer open the picker takes a row of its own under it rather than covering the drawer's last rows (UX review 2026-09-14 evening). */}
      {pricePicker && children ? <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '6px 20px', borderTop: `1px solid ${BP.ruleInk}` }}><PricePicker dark {...pricePicker} /></div> : null}
      <div style={{ display: 'flex', alignItems: 'stretch' }}>
      <div style={{ flex: '1 1 auto', minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, height: 56, padding: '0 20px', borderTop: children ? `1px solid ${BP.ruleInk}` : 'none' }}>
        {track.artUrl
          ? <img src={track.artUrl} alt="" width="44" height="44" style={{ width: 44, height: 44, flexShrink: 0, objectFit: 'cover', display: 'block' }} />
          : <div aria-hidden="true" style={{ width: 44, height: 44, flexShrink: 0, background: hatch('#4a4845', '#403e3b') }}></div>}
        <div style={{ flex: '1 1 120px', minWidth: 0 }}>
          {/* The person owns what plays (tweak 2026-10-14): the owned glyph after the title, in the title's paper; the title gives way first. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
            <div style={{ font: `500 13px/1.35 ${BP.ui}`, color: BP.paper, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>{track.title || 'Nothing playing'}</div>
            {owned ? <span style={{ display: 'flex', flexShrink: 0, color: BP.paper }}><IconOwned size={12} /></span> : null}
          </div>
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
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, position: 'relative' }}>
          {pricePicker && !children ? <div style={{ position: 'absolute', right: 0, bottom: '100%', marginBottom: 6, zIndex: 2 }}><PricePicker dark {...pricePicker} /></div> : null}
          <IconBtn onClick={onWishlist} title={wishlisted ? 'In your wishlist' : 'Add to wishlist'} on={wishlisted} pending={wishlistPending}><IconHeart filled={wishlisted} /></IconBtn>
          {onFollow ? <IconBtn onClick={onFollow} title={`${following ? 'Following' : 'Follow'} ${track.artist || 'this artist'}`} on={following} pressed={following} pending={followPending}><IconFollow filled={following} /></IconBtn> : null}
          {onCart ? <IconBtn onClick={onCart} title={cartLabel || 'Add to cart'} on={inCart} pressed={inCart ? true : undefined} pending={cartPending}><IconCart filled={inCart} /></IconBtn> : null}
          {/* Always in place, disabled without a link: the transport must not shift under the pointer between a card's track and a restored one (usability run 2, 2026-09-14). */}
          <IconBtn onClick={onOpen} disabled={!onOpen} title="Open on Bandcamp in a new tab"><IconExternal /></IconBtn>
          {/* The pills are abbreviated to keep the narrower bar's controls together (the person, 2026-09-09); the drawer region keeps the full words for its name. */}
          {albumPill || albumCount ? <Pill on={drawer === 'album'} controls="bp-drawer" label="Album" onClick={() => onDrawer?.(drawer === 'album' ? 'none' : 'album')}>{albumCount ? `Albm · ${albumCount}` : 'Albm'}</Pill> : null}
          {onDrawer ? <Pill on={drawer === 'queue'} controls="bp-drawer" label="Queue" onClick={() => onDrawer?.(drawer === 'queue' ? 'none' : 'queue')}>Que</Pill> : null}
          {showMark ? <span style={{ display: 'flex', alignItems: 'center', marginLeft: 6, opacity: .9 }}><IconMark size={15} fill={BP.ochre} /></span> : null}
        </div>
      </div>
      <div style={{ padding: '0 20px 4px', borderTop: `1px solid ${BP.ruleInk}` }}>
        <Scrubber position={position} duration={duration} buffered={buffered} onSeek={onSeek} tone="dark" />
      </div>
      </div>
      {onVolume ? <VolumeColumn volume={volume} onVolume={onVolume} /> : null}
      </div>
      <div role="status" aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>{announce ?? ''}</div>
    </div>
  );
}
