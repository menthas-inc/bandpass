import { BP, micro, numeric, hatch } from '../theme.js';
import { IconMark, IconCart, IconHeart, IconOwned } from '../Glyphs/Glyphs.jsx';
import { fmt, fmtPrice } from '../theme.js';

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

/* A track Bandcamp streams no audio for (a pre-order's, an unavailable one) is drawn faded, named "<title> can't be played",
   and its press does nothing; its heart and cart stay as they are (the person, 2026-10-07). */
function Track({ t, current, onPlay, cart, wish, owned }) {
  const [h, setH] = React.useState(false);
  const [hc, setHc] = React.useState(false);
  const [hw, setHw] = React.useState(false);
  const off = t.streamable === false;
  return (
    <div onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      style={{ display: 'flex', alignItems: 'center', borderTop: `1px solid ${BP.ruleInk}`, background: current ? BP.passband : (h && !off ? 'rgba(186,117,23,0.14)' : 'transparent') }}>
      <button type="button" onClick={off ? undefined : onPlay} aria-current={current ? 'true' : undefined} aria-label={off ? `${t.title || 'Track'} can't be played` : `Play ${t.title || 'track'}`} aria-disabled={off ? 'true' : undefined}
        style={{ flexGrow: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 11, padding: '6px 0', minHeight: 44, border: 0, background: 'transparent', cursor: off ? 'default' : 'pointer', color: 'inherit', font: 'inherit', textAlign: 'left', opacity: off ? 0.4 : 1 }}>
        <span style={{ ...numeric, width: 18, paddingLeft: 4, color: current ? BP.ochreLight : BP.onInk, textAlign: 'right' }}>{t.n}</span>
        <span style={{ flexGrow: 1, minWidth: 0, font: `${current ? 500 : 400} 13px/1.35 ${BP.ui}`, color: BP.paper, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title}</span>
        <span style={{ ...numeric, paddingRight: 4, color: current ? BP.paper : BP.onInk }}>{fmt(t.duration)}</span>
      </button>
      {/* The track's own wishlist heart (2026-09-14: Bandcamp keeps a track under its own key). */}
      {wish ? (
        <button type="button" onClick={wish.onClick} aria-label={wish.label} title={wish.label} aria-pressed={wish.on ? 'true' : 'false'}
          onMouseEnter={() => setHw(true)} onMouseLeave={() => setHw(false)}
          style={{ width: 44, minHeight: 44, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 0, padding: 0, cursor: 'pointer', color: wish.on ? BP.ochreLight : BP.onInk, background: hw ? 'rgba(186,117,23,0.28)' : 'transparent' }}>
          <IconHeart size={15} filled={wish.on} />
        </button>
      ) : null}
      {/* The owned mark in a slot of its own between the heart and the cart, as the fan card's rows (tweak 2026-10-14); the slot stays on every row so the carts align. */}
      {owned !== undefined ? <span style={{ width: 20, minHeight: 44, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: BP.paper }}>{owned ? <IconOwned size={12} /> : null}</span> : null}
      {cart ? (
        <button type="button" onClick={cart.off ? undefined : cart.onClick} aria-label={cart.label} title={cart.label} aria-pressed={cart.on ? 'true' : undefined} aria-busy={cart.pending ? 'true' : undefined} aria-disabled={cart.off ? 'true' : undefined}
          onMouseEnter={() => setHc(true)} onMouseLeave={() => setHc(false)}
          style={{ width: 44, minHeight: 44, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 0, padding: 0, cursor: cart.off ? 'default' : 'pointer', color: cart.on ? BP.ochreLight : BP.onInk, background: hc && !cart.off ? 'rgba(186,117,23,0.28)' : 'transparent', opacity: cart.pending ? .5 : cart.off ? .35 : 1 }}>
          <IconCart size={15} filled={cart.on} />
        </button>
      ) : null}
    </div>
  );
}

/* The reason this drawer exists: a feed story shows one track, and you want to
   hear the other eight without leaving the page. */
export function AlbumDrawer({ album = {}, tracks = [], currentId, columns = 2, maxHeight = 240, wishlistPending = false, following = false, followPending = false, currency, inCartIds = [], cartPendingId, ownedIds, wishlistedTrackIds = [], onWishlistTrack, onWishlist, onFollow, onOpen, onPlayTrack, onCartTrack }) {
  const cartFor = (t) => {
    if (!onCartTrack) return null;
    // Nothing to buy (owned, not for sale, no price yet): the cart stays, disabled, so the rows look alike (the person, 2026-09-15 night).
    if (t.price == null) return { on: false, off: true, label: `${t.title || 'Track'} can't be added to cart` };
    const on = inCartIds.includes(t.id);
    return { on, pending: cartPendingId === t.id, label: on ? `${t.title || 'Track'} is in your cart` : `Add ${t.title || 'track'} to cart · ${fmtPrice(t.price, currency)}`, onClick: () => onCartTrack(t) };
  };
  const wishFor = (t) => {
    if (!onWishlistTrack || t.id == null) return null;
    const on = wishlistedTrackIds.includes(t.id);
    return { on, label: on ? `${t.title || 'Track'} is in your wishlist` : `Add ${t.title || 'track'} to your wishlist`, onClick: () => onWishlistTrack(t) };
  };
  const half = Math.ceil(tracks.length / columns);
  const ordered = [];
  for (let i = 0; i < half; i++) for (let c = 0; c < columns; c++) { const t = tracks[i + c * half]; if (t) ordered.push(t); }
  return (
    <div style={{ fontFamily: BP.ui }}>
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px 16px', padding: '13px 20px 11px' }}>
        {album.artUrl
          ? <img src={album.artUrl} alt="" width="44" height="44" style={{ width: 44, minHeight: 44, flexShrink: 0, objectFit: 'cover', display: 'block' }} />
          : <div aria-hidden="true" style={{ width: 44, minHeight: 44, flexShrink: 0, background: hatch('#4a4845', '#403e3b') }}></div>}
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <IconMark size={13} fill={BP.ochre} />
            <span style={{ font: `500 14px/1.3 ${BP.ui}`, color: BP.paper }}>{album.title}</span>
          </div>
          <div style={{ font: `400 12px/1.4 ${BP.ui}`, color: BP.onInk, marginTop: 2 }}>
            {[album.artist, album.label, album.year, `${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'}`].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          {onOpen ? <Btn onClick={onOpen}>Open on Bandcamp</Btn> : null}
          {onFollow ? <Btn onClick={onFollow} pressed={following} pending={followPending}>{following ? 'Following' : 'Follow artist'}</Btn> : null}
          {onWishlist ? <Btn onClick={onWishlist} pending={wishlistPending}>Wishlist album</Btn> : null}
        </div>
      </div>
      <div style={{ padding: '0 20px 10px', display: 'grid', gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))`, gap: '0 40px', maxHeight, overflowY: 'auto' }}>
        {ordered.map((t) => <Track key={t.id ?? t.n} t={t} current={t.id === currentId} onPlay={() => onPlayTrack?.(t)} cart={cartFor(t)} wish={wishFor(t)} owned={ownedIds ? ownedIds.includes(t.id) : undefined} />)}
      </div>
    </div>
  );
}
