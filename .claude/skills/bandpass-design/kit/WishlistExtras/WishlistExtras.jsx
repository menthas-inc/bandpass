import { BP, fmt, fmtPrice } from '../theme.js';

const mono11 = { font: `11px/1 ${BP.mono}`, fontVariantNumeric: 'tabular-nums' };
const DWELL_MS = 150;

/* One track, drawn as a real button so it is reachable and playable from the keyboard
   (005 AC-2). The per-track buy takes the duration's slot on reveal rather than adding
   a column, so no row changes width and the list stays scannable as a list; the duration
   span itself is never removed from the DOM, only faded, so nothing about the row's
   structure changes state to state (005 C1). */
function Track({ t, playing, state, currency, coarse, onPlay, onBuy }) {
  const [hov, setHov] = React.useState(false);
  const [focusWithin, setFocusWithin] = React.useState(false);
  const [focusRing, setFocusRing] = React.useState(false);
  const [armed, setArmed] = React.useState(false);

  const settled = state === 'incart' || state === 'owned';
  const hasBuy = state !== 'none' && t.price !== undefined;
  const revealed = Boolean(coarse || hov || focusWithin || settled);

  React.useEffect(() => {
    if (!hasBuy || !revealed) {
      setArmed(false);
      return undefined;
    }
    setArmed(false);
    const id = setTimeout(() => setArmed(true), DWELL_MS);
    return () => clearTimeout(id);
  }, [revealed, hasBuy]);

  /* Focus anywhere in the row (the play button or the buy) reveals the buy; the ring is the play button's own. */
  const handleRowFocus = () => setFocusWithin(true);
  const handleRowBlur = (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocusWithin(false); };
  const handlePlayFocus = (e) => { setFocusRing(true); e.currentTarget.scrollIntoView?.({ block: 'nearest' }); };
  const handleBuyClick = (e) => {
    e.stopPropagation();
    if (settled || !armed) return;
    onBuy?.(t);
  };

  const label = `${t.n}. ${t.title}, ${fmt(t.duration)}`;
  const buyLabel = settled ? undefined : `Add ${t.title} to cart for ${fmtPrice(t.price, currency)}`;
  const buyText = state === 'owned' ? 'Owned' : state === 'incart' ? 'In cart' : state === 'pending' ? 'Adding…' : fmtPrice(t.price, currency);

  /* Two sibling buttons in one row, never one inside the other: the row plays, the slot buys (005 C1, flattened). */
  return (
    <div onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)} onFocus={handleRowFocus} onBlur={handleRowBlur}
      style={{ display: 'flex', alignItems: 'center', gap: 7, background: playing ? BP.passband : (hov ? BP.passbandSoft : 'transparent') }}>
      <button type="button" onClick={() => onPlay?.(t)}
        onFocus={handlePlayFocus} onBlur={() => setFocusRing(false)}
        aria-current={playing ? 'true' : undefined} aria-label={label} title={t.title}
        style={{
          flexGrow: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 7, padding: '4px 0', margin: 0,
          border: 0, font: 'inherit', textAlign: 'left', cursor: 'pointer', background: 'transparent',
          boxShadow: focusRing ? `inset 0 0 0 2px ${BP.ochreLight}` : 'none',
        }}>
        <span style={{ ...mono11, width: 14, flexShrink: 0, textAlign: 'right', color: playing ? BP.ochre : BP.muted }}>{t.n}</span>
        <span style={{ flexGrow: 1, minWidth: 0, font: `${playing ? 500 : 400} 12px/1.35 ${BP.ui}`, color: BP.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title}</span>
      </button>
      <span style={{ position: 'relative', flexShrink: 0, minWidth: 30, display: 'inline-block', textAlign: 'right' }}>
        <span style={{ ...mono11, color: playing ? BP.ink : BP.muted, opacity: revealed && hasBuy ? 0 : 1 }}>{fmt(t.duration)}</span>
        {hasBuy ? (
          <button type="button" onClick={handleBuyClick}
            aria-label={buyLabel} aria-disabled={settled ? 'true' : undefined}
            style={{
              position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'flex-end',
              font: `500 11px/1 ${BP.ui}`, border: 0, padding: 0, margin: 0, whiteSpace: 'nowrap',
              color: BP.ink, background: 'transparent', cursor: settled ? 'default' : 'pointer',
              opacity: revealed ? 1 : 0,
              pointerEvents: revealed && armed ? 'auto' : 'none',
            }}>
            {buyText}
          </button>
        ) : null}
      </span>
    </div>
  );
}

/* The release-level add: present from the first paint (005 AC-9), the same button
   element through idle → pending → in cart so focus is never lost mid-flow. Owned,
   preorder and unpurchasable releases render no row at all — Bandcamp's own actions
   row states each of those one line below. */
function CartRow({ state, price, currency, cartError, onAdd, onViewCart }) {
  const [hov, setHov] = React.useState(false);
  if (state === 'owned' || state === 'preorder' || state === 'unpurchasable') return null;
  const priced = price !== undefined;
  const pending = state === 'pending';
  const incart = state === 'incart';
  const disabled = pending || (!priced && !incart);
  const verb = incart ? 'In cart' : pending ? 'Adding…' : 'Add to cart';
  const slot = cartError || (priced || incart ? fmtPrice(price, currency) : null);
  const row = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderTop: `1px solid ${BP.rule}`, paddingTop: 7, marginTop: 4 };
  return (
    <div style={row}>
      <button type="button" onClick={() => { if (!incart) onAdd?.(); }}
        disabled={disabled}
        onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
        aria-busy={pending ? 'true' : undefined} aria-disabled={incart ? 'true' : undefined}
        style={{
          font: `500 12.5px/1.3 ${BP.ui}`, border: 0, padding: '6px 10px', minHeight: 44,
          cursor: disabled ? 'default' : 'pointer', color: BP.ink,
          background: disabled && !incart ? BP.rule : (hov && !disabled ? BP.ochre : BP.ochreLight),
          opacity: disabled && !incart ? .7 : 1,
        }}>
        {verb}{slot ? <React.Fragment> · {slot}</React.Fragment> : null}
      </button>
      {incart ? (
        <a href="https://bandcamp.com/cart" target="_blank" rel="noopener noreferrer" onClick={onViewCart}
          style={{ font: `500 12px/1.3 ${BP.ui}`, color: BP.ochre, textDecoration: 'underline' }}>
          view cart
        </a>
      ) : null}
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
  listHeight = 130, loading = false, coarse = false, albumTitle, cartError,
  onPlayTrack, onBuyTrack, onAddToCart, onArtist, onViewCart,
}) {
  const known = trackCount != null ? trackCount : (tracks.length || null);
  const groupLabel = albumTitle ? `Tracks on ${albumTitle}` : 'Tracks';
  return (
    <div style={{ fontFamily: BP.ui }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 6, paddingBottom: 6 }}>
        <a href={artistUrl || undefined} target="_blank" rel="noopener noreferrer" onClick={onArtist}
          style={{ font: `400 12px/1.35 ${BP.ui}`, color: BP.ochre, textDecoration: 'none', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          by {artist}{label ? <span style={{ color: BP.muted }}> on {label}</span> : null}
        </a>
        <span style={{ font: `12px/1 ${BP.mono}`, fontVariantNumeric: 'tabular-nums', color: BP.muted, flexShrink: 0 }}>{known ?? '—'}</span>
      </div>
      <div role="group" aria-label={groupLabel}
        style={{ height: listHeight, overflowY: 'auto', overscrollBehavior: 'contain', scrollbarGutter: 'stable', paddingRight: 6, borderTop: `1px solid ${BP.rule}`, paddingTop: 3 }}>
        {tracks.map((t) => (
          <Track key={t.id ?? t.n} t={t} playing={t.id === playingTrackId} state={trackStates[t.id] || 'idle'}
            currency={currency} coarse={coarse} onPlay={onPlayTrack} onBuy={onBuyTrack} />
        ))}
        {loading ? <div style={{ font: `400 11.5px/1.4 ${BP.ui}`, color: BP.muted, padding: '5px 0' }}>Loading the rest of the tracks…</div> : null}
      </div>
      <CartRow state={cartState} price={price} currency={currency} cartError={cartError} onAdd={onAddToCart} onViewCart={onViewCart} />
    </div>
  );
}
