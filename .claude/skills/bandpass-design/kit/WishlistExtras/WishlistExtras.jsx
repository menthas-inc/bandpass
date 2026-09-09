import { BP, micro, fmt, fmtPrice } from '../theme.js';

const RULE = '1px solid #e6e0d4';
const mono11 = { font: `11px/1 ${BP.mono}`, fontVariantNumeric: 'tabular-nums' };

/* One track. The buy control takes the duration's slot on hover rather than adding
   a column, so no row changes width and the list stays scannable as a list. */
function Track({ t, playing, state, currency, onPlay, onBuy }) {
  const [hov, setHov] = React.useState(false);
  const settled = state === 'incart' || state === 'owned';
  const showBuy = (hov || settled) && state !== 'none';
  return (
    <div onClick={() => onPlay?.(t)} onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      title={t.title}
      style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '4px 0', cursor: 'pointer', background: playing ? BP.passband : (hov ? BP.passbandSoft : 'transparent') }}>
      <span style={{ ...mono11, width: 14, flexShrink: 0, textAlign: 'right', color: playing ? BP.ochre : BP.muted }}>{t.n}</span>
      <span style={{ flexGrow: 1, minWidth: 0, font: `${playing ? 500 : 400} 12px/1.35 ${BP.ui}`, color: BP.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title}</span>
      {showBuy ? (
        <button onClick={(e) => { e.stopPropagation(); if (!settled) onBuy?.(t); }}
          title={state === 'owned' ? 'You own this track' : state === 'incart' ? 'Already in your cart' : `Add this track to your cart`}
          style={{
            flexShrink: 0, font: `500 11px/1 ${BP.ui}`, border: 0, padding: '4px 5px', whiteSpace: 'nowrap',
            cursor: settled ? 'default' : 'pointer',
            color: settled ? BP.ochre : '#fff',
            background: settled ? 'transparent' : BP.ochre,
            boxShadow: settled ? `inset 0 0 0 1px ${BP.hairline}` : 'none',
          }}>
          {state === 'owned' ? 'Owned' : state === 'incart' ? 'In cart' : state === 'pending' ? 'Adding…' : '+ ' + fmtPrice(t.price, currency)}
        </button>
      ) : (
        <span style={{ ...mono11, flexShrink: 0, color: playing ? BP.ink : BP.muted }}>{fmt(t.duration)}</span>
      )}
    </div>
  );
}

function CartRow({ state, price, currency, onAdd, onOpen }) {
  const [hov, setHov] = React.useState(false);
  const row = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, borderTop: RULE, paddingTop: 7, marginTop: 4 };
  const num = { font: `12px/1 ${BP.mono}`, fontVariantNumeric: 'tabular-nums' };
  if (state === 'preorder' || state === 'unpurchasable') {
    return <div style={row}><span style={{ ...micro, color: BP.muted }}>{state === 'preorder' ? 'Pre-order' : 'Not for sale'}</span>
      <button onClick={onOpen} style={{ font: `500 12px/1.3 ${BP.ui}`, color: BP.ochre, background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }}>on Bandcamp</button></div>;
  }
  if (state === 'owned') return <div style={row}><span style={{ ...micro, color: BP.muted }}>You own this</span></div>;
  if (state === 'incart') return <div style={row}><span style={{ ...micro, color: BP.ochre }}>In cart</span><span style={{ ...num, color: BP.muted }}>{fmtPrice(price, currency)}</span></div>;
  return (
    <div style={row}>
      <button onClick={onAdd} disabled={state === 'pending'}
        onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
        style={{ font: `500 12.5px/1.3 ${BP.ui}`, color: state === 'pending' ? BP.muted : BP.ochre, background: 'transparent', border: 0, padding: 0, cursor: state === 'pending' ? 'default' : 'pointer', textDecoration: hov && state !== 'pending' ? 'underline' : 'none' }}>
        {state === 'pending' ? 'Adding…' : 'Add to cart'}
      </button>
      <span style={{ ...num, color: BP.ochre }}>{fmtPrice(price, currency)}</span>
    </div>
  );
}

/* Zone C — what Bandpass injects into a wishlist or collection card. It goes inside
   Bandcamp's own .item-details-container, in place of the featured-track tagline that
   the full track list supersedes; the container is unhidden so it no longer depends on
   hover. Everything else in there stays, so the page's wishlist toggle, buy now and
   send as gift are always reachable and we add no equivalents of our own.
   Treatment 2C: no container and no ochre edge, only a hairline and the type switch;
   ochre is spent on the three things you can click. Sized for the 212 px inner column. */
export function WishlistExtras({
  artist, artistUrl, label, tracks = [], trackCount, currency = 'USD',
  price, cartState = 'idle', trackStates = {}, playingTrackId,
  listHeight = 130, loading = false,
  onPlayTrack, onBuyTrack, onAddToCart, onOpen, onArtist,
}) {
  const known = trackCount != null ? trackCount : (tracks.length || null);
  return (
    <div style={{ fontFamily: BP.ui }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 6, paddingBottom: 6 }}>
        <a href={artistUrl || undefined} target="_blank" rel="noopener noreferrer" onClick={onArtist}
          style={{ font: `400 12px/1.35 ${BP.ui}`, color: BP.ochre, textDecoration: 'none', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          by {artist}{label ? <span style={{ color: BP.muted }}> on {label}</span> : null}
        </a>
        <span style={{ font: `12px/1 ${BP.mono}`, fontVariantNumeric: 'tabular-nums', color: BP.muted, flexShrink: 0 }}>{known ?? '—'}</span>
      </div>
      <div style={{ height: listHeight, overflowY: 'auto', overscrollBehavior: 'contain', scrollbarGutter: 'stable', paddingRight: 6, borderTop: RULE, paddingTop: 3 }}>
        {tracks.map((t) => (
          <Track key={t.id ?? t.n} t={t} playing={t.id === playingTrackId} state={trackStates[t.id] || 'idle'}
            currency={currency} onPlay={onPlayTrack} onBuy={onBuyTrack} />
        ))}
        {loading ? <div style={{ font: `400 11.5px/1.4 ${BP.ui}`, color: BP.muted, padding: '5px 0' }}>Loading the rest of the tracks…</div> : null}
      </div>
      <CartRow state={cartState} price={price} currency={currency} onAdd={onAddToCart} onOpen={onOpen} />
    </div>
  );
}
