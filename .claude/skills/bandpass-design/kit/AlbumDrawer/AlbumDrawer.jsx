import { BP, micro, numeric, hatch } from '../theme.js';
import { IconMark } from '../Glyphs/Glyphs.jsx';
import { fmt } from '../theme.js';

function Btn({ children, onClick, solid, pending, pressed }) {
  const [h, setH] = React.useState(false);
  const on = solid || pressed;
  return <button type="button" onClick={onClick} aria-busy={pending ? 'true' : undefined} aria-pressed={pressed === undefined ? undefined : pressed ? 'true' : 'false'} onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
    style={{
      ...micro, fontFamily: BP.ui, padding: '6px 10px', minHeight: 44, border: 0, cursor: 'pointer', opacity: pending ? .6 : 1, whiteSpace: 'nowrap',
      color: on ? BP.ink : BP.ochreLight,
      background: on ? (h ? '#f2ad48' : BP.ochreLight) : (h ? 'rgba(186,117,23,0.28)' : 'transparent'),
      boxShadow: on ? 'none' : `inset 0 0 0 1px ${BP.hairline}`,
    }}>{children}</button>;
}

function Track({ t, current, onPlay }) {
  const [h, setH] = React.useState(false);
  return (
    <button type="button" onClick={onPlay} aria-current={current ? 'true' : undefined} aria-label={`Play ${t.title || 'track'}`}
      onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 11, padding: '6px 0', minHeight: 44, border: 0, borderTop: `1px solid ${BP.ruleInk}`, background: current ? BP.passband : (h ? 'rgba(186,117,23,0.14)' : 'transparent'), cursor: 'pointer', color: 'inherit', font: 'inherit', textAlign: 'left' }}>
      <span style={{ ...numeric, width: 18, paddingLeft: 4, color: current ? BP.ochreLight : BP.onInk, textAlign: 'right' }}>{t.n}</span>
      <span style={{ flexGrow: 1, minWidth: 0, font: `${current ? 500 : 400} 13px/1.35 ${BP.ui}`, color: BP.paper, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title}</span>
      <span style={{ ...numeric, paddingRight: 4, color: current ? BP.paper : BP.onInk }}>{fmt(t.duration)}</span>
    </button>
  );
}

/* The reason this drawer exists: a feed story shows one track, and you want to
   hear the other eight without leaving the page. */
export function AlbumDrawer({ album = {}, tracks = [], currentId, columns = 2, maxHeight = 240, wishlistPending = false, following = false, followPending = false, onQueueAll, onWishlist, onFollow, onOpen, onPlayTrack }) {
  const half = Math.ceil(tracks.length / columns);
  const ordered = [];
  for (let i = 0; i < half; i++) for (let c = 0; c < columns; c++) { const t = tracks[i + c * half]; if (t) ordered.push(t); }
  return (
    <div style={{ fontFamily: BP.ui }}>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 16px', padding: '13px 20px 11px' }}>
        {album.artUrl
          ? <img src={album.artUrl} alt="" width="44" height="44" style={{ width: 44, height: 44, flexShrink: 0, objectFit: 'cover', display: 'block' }} />
          : <div aria-hidden="true" style={{ width: 44, height: 44, flexShrink: 0, background: hatch('#4a4845', '#403e3b') }}></div>}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconMark size={13} fill={BP.ochre} />
            <span style={{ font: `500 14px/1.3 ${BP.ui}`, color: BP.paper }}>{album.title}</span>
          </div>
          <div style={{ font: `400 12px/1.4 ${BP.ui}`, color: BP.onInk, marginTop: 2 }}>
            {[album.artist, album.label, album.year, `${tracks.length} tracks`].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          {onOpen ? <Btn onClick={onOpen}>Open on Bandcamp</Btn> : null}
          {onFollow ? <Btn onClick={onFollow} pressed={following} pending={followPending}>{following ? 'Following' : 'Follow artist'}</Btn> : null}
          {onWishlist ? <Btn onClick={onWishlist} pending={wishlistPending}>Wishlist album</Btn> : null}
          <Btn solid onClick={onQueueAll}>Queue all</Btn>
        </div>
      </div>
      <div style={{ padding: '0 20px 10px', display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))`, gap: '0 40px', maxHeight, overflowY: 'auto' }}>
        {ordered.map((t) => <Track key={t.id ?? t.n} t={t} current={t.id === currentId} onPlay={() => onPlayTrack?.(t)} />)}
      </div>
    </div>
  );
}
