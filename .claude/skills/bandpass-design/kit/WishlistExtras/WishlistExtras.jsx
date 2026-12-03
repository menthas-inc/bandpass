import { BP, accent, fmt, fmtPrice } from '../theme.js';
import { IconOwned } from '../Glyphs/Glyphs.jsx';
import { PricePicker } from '../PricePicker/PricePicker.jsx';

const mono11 = { font: `11px/1 ${BP.mono}`, fontVariantNumeric: 'tabular-nums' };
const DWELL_MS = 150;

/* One track, drawn as a real button so it is reachable and playable from the keyboard
   (005 AC-2). The per-track buy takes the duration's slot on reveal rather than adding
   a column, so no row changes width and the list stays scannable as a list; the duration
   span itself is never removed from the DOM, only faded, so nothing about the row's
   structure changes state to state (005 C1). */
function Track({ t, playing, state, currency, coarse, onPlay, onBuy, P, narrow }) {
  const [hov, setHov] = React.useState(false);
  const [focusWithin, setFocusWithin] = React.useState(false);
  const [focusRing, setFocusRing] = React.useState(false);
  const [buyFocus, setBuyFocus] = React.useState(false);
  const [buyHov, setBuyHov] = React.useState(false);
  const [armed, setArmed] = React.useState(false);

  const settled = state === 'incart';
  /* A track the person owns (tweak 2026-10-14): the owned glyph after its title, said in its name, and nothing to buy. */
  const owned = state === 'owned';
  const hasBuy = state !== 'none' && !owned && t.price !== undefined;
  const revealed = Boolean(coarse || hov || focusWithin || settled);
  /* The 150ms dwell only guards against a pointer crossing the row; a keyboard or coarse
     reveal (or the settled state) arms immediately — nothing to accidentally brush past
     (review finding 5). */
  const immediate = Boolean(coarse || focusWithin || settled);

  React.useEffect(() => {
    if (!hasBuy || !revealed) {
      setArmed(false);
      return undefined;
    }
    if (immediate) {
      setArmed(true);
      return undefined;
    }
    setArmed(false);
    const id = setTimeout(() => setArmed(true), DWELL_MS);
    return () => clearTimeout(id);
  }, [revealed, hasBuy, immediate]);

  /* Focus anywhere in the row (the play button or the buy) reveals the buy; the ring is the play button's own. */
  const handleRowFocus = () => setFocusWithin(true);
  const handleRowBlur = (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocusWithin(false); };
  const handlePlayFocus = (e) => { setFocusRing(true); e.currentTarget.scrollIntoView?.({ block: 'nearest' }); };
  /* The buy sits in the row's end slot; focusing it from the row must not leave it clipped by the list's edge (usability run 1). */
  const handleBuyFocus = (e) => { setBuyFocus(true); e.currentTarget.scrollIntoView?.({ block: 'nearest' }); };
  const handleBuyClick = (e) => {
    e.stopPropagation();
    if (settled || !armed) return;
    onBuy?.(t);
  };

  /* A track Bandcamp streams no audio for (011, the album drawer's rule of 2026-10-07): faded, named so, inert; its buy stays. */
  const off = t.streamable === false;
  const label = off ? `${t.title || 'Track'} can't be played` : `${t.n}. ${t.title}, ${fmt(t.duration)}${owned ? ', you own this' : ''}`;
  const buyLabel = settled ? undefined : `Add ${t.title} to cart for ${fmtPrice(t.price, currency)}`;
  const buyText = state === 'incart' ? 'In cart' : state === 'pending' ? 'Adding…' : fmtPrice(t.price, currency);

  /* Two sibling buttons in one row, never one inside the other: the row plays, the slot buys (005 C1, flattened). */
  return (
    <div onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)} onFocus={handleRowFocus} onBlur={handleRowBlur}
      style={{ display: 'flex', alignItems: 'center', gap: 7, background: playing ? P.passband : (hov && !off ? P.passbandSoft : 'transparent') }}>
      <button type="button" onClick={off ? undefined : () => onPlay?.(t)}
        onFocus={handlePlayFocus} onBlur={() => setFocusRing(false)}
        aria-current={playing ? 'true' : undefined} aria-label={label} aria-disabled={off ? 'true' : undefined} title={t.title}
        style={{
          flexGrow: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 7, padding: '4px 0', margin: 0,
          border: 0, font: 'inherit', textAlign: 'left', cursor: off ? 'default' : 'pointer', background: 'transparent',
          boxShadow: focusRing ? `inset 0 0 0 2px ${P.ink}` : 'none', opacity: off ? 0.4 : 1,
        }}>
        <span style={{ ...mono11, width: 14, flexShrink: 0, textAlign: 'right', color: playing ? accent().ochre : P.muted }}>{t.n}</span>
        <span style={{ flexGrow: owned ? 0 : 1, minWidth: 0, font: `${playing ? 500 : 400} 12px/1.35 ${BP.ui}`, color: P.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.title}</span>
        {owned ? <span style={{ display: 'flex', flexShrink: 0, color: P.ink }}><IconOwned size={12} /></span> : null}
      </button>
      <span style={{ position: 'relative', flexShrink: 0, minWidth: narrow ? 40 : 56, display: 'inline-block', textAlign: 'right' }}>
        <span style={{ ...mono11, color: playing ? P.ink : P.muted, opacity: revealed && hasBuy ? 0 : off ? 0.4 : 1 }}>{fmt(t.duration)}</span>
        {hasBuy ? (
          <button type="button" onClick={handleBuyClick}
            onFocus={handleBuyFocus} onBlur={() => setBuyFocus(false)}
            onMouseEnter={() => setBuyHov(true)} onMouseLeave={() => setBuyHov(false)}
            aria-label={buyLabel} aria-disabled={settled ? 'true' : undefined}
            style={{
              position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'flex-end',
              font: `500 11px/1 ${BP.ui}`, border: 0, padding: '0 3px', margin: 0, whiteSpace: 'nowrap',
              /* The fill on hover is what says "button" (the person, 2026-09-09); settled states stay flat. */
              /* Our ink on our ochre on any band (011 UX review): the host's light ink on ochre fails contrast. */
              color: buyHov && !settled ? BP.ink : P.ink, background: buyHov && !settled ? accent().ochreLight : 'transparent', cursor: settled ? 'default' : 'pointer',
              opacity: revealed ? 1 : 0,
              pointerEvents: revealed && armed ? 'auto' : 'none',
              boxShadow: buyFocus ? `inset 0 0 0 2px ${P.ink}` : 'none',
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
function CartRow({ state, price, currency, cartError, onAdd, onViewCart, P, narrow }) {
  const [hov, setHov] = React.useState(false);
  if (state === 'owned' || state === 'preorder' || state === 'unpurchasable') return null;
  const priced = price !== undefined;
  const pending = state === 'pending';
  const incart = state === 'incart';
  const unpriced = !priced;
  /* Never natively `disabled` — that drops focus mid-flow the moment the state under a
     focused button changes (CRITICAL, review finding 1). Gate the click instead and
     surface the same three non-idle states as aria-disabled. */
  const blocked = pending || unpriced || incart;
  const verb = incart ? 'In cart' : pending ? 'Adding…' : 'Add to cart';
  const slot = priced || incart ? fmtPrice(price, currency) : null;
  /* Narrow (011, a 168 px band card): "View cart" wraps under the button rather than squeezing it. */
  const row = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, borderTop: `1px solid ${P.rule}`, paddingTop: 7, marginTop: 4, ...(narrow ? { flexWrap: 'wrap', rowGap: 0 } : {}) };
  return (
    <React.Fragment>
      <div style={row}>
        {/* Drawn small (the person, 2026-09-09: "much smaller"), pressed large: the button itself is a
            transparent 44 px hit box and the inner span is the visible control. */}
        <button type="button" onClick={() => { if (!blocked) onAdd?.(); }}
          onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
          aria-busy={pending ? 'true' : undefined} aria-disabled={blocked ? 'true' : undefined}
          style={{
            display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: 0, margin: 0, border: 0,
            background: 'transparent', cursor: blocked ? 'default' : 'pointer', color: P.ink, font: 'inherit', textAlign: 'left',
          }}>
          <span style={{
            font: `500 11px/1.3 ${BP.ui}`, padding: '3px 7px', whiteSpace: 'nowrap',
            /* Filled controls keep ochreLight at rest and on hover — ink on ochreLight clears
               4.5:1, ink on the darker ochre does not (review finding 2). Hover signals with
               an inset ink edge instead. The muted grey is reserved for the unpriced state. */
            background: unpriced ? P.rule : accent().ochreLight,
            /* The fill is our token, so its label is too (011 UX review): ink on ochre-light on every band. */
            color: unpriced ? P.ink : BP.ink,
            boxShadow: !unpriced && hov ? `inset 0 0 0 2px ${P.ink}` : 'none',
            opacity: unpriced ? .7 : 1,
          }}>
            {verb}{slot ? <React.Fragment> · {slot}</React.Fragment> : null}
          </span>
        </button>
        {incart ? (
          <a href="https://bandcamp.com/cart" target="_blank" rel="noopener noreferrer" onClick={onViewCart}
            style={{ font: `500 12px/1.3 ${BP.ui}`, color: P.ink, textDecoration: 'underline', textDecorationColor: accent().ochre }}>
            View cart
          </a>
        ) : null}
      </div>
      {cartError ? (
        <div role="status" style={{ font: `400 11.5px/1.4 ${BP.ui}`, color: P.ink, marginTop: 4 }}>{cartError}</div>
      ) : null}
    </React.Fragment>
  );
}

/* Zone C — what Bandpass injects into a wishlist or collection card. It goes inside
   Bandcamp's own .item-details-container, in place of the featured-track tagline that
   the full track list supersedes; the container is unhidden so it no longer depends on
   hover. Everything else in there stays, so the page's wishlist toggle, buy now and
   send as gift are always reachable and we add no equivalents of our own.
   Treatment 2C: no container and no ochre edge, only a hairline and the type switch;
   ochre is spent on the three things you can click. Sized for the 212 px inner column. */
/* A palette whose ink is light (discover's black cards) gets the picker on ink rather than on paper (UX review 2026-09-14 evening). */
/* The host palette comes as `#rrggbb` or as `rgb(r, g, b)` (palette.ts reads a computed colour; 011 UX review). */
const lightInk = (ink) => {
  const hex = /^#([0-9a-f]{6})$/i.exec(ink || ''); const rgb = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(ink || '');
  const [r, g, b] = hex ? [parseInt(hex[1], 16) >> 16, (parseInt(hex[1], 16) >> 8) & 255, parseInt(hex[1], 16) & 255] : rgb ? [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])] : [];
  return r !== undefined && (0.299 * r + 0.587 * g + 0.114 * b) > 140;
};
const noteRow = (P) => ({ font: `400 11.5px/1.4 ${BP.ui}`, color: P.muted, padding: '5px 0' });

export function WishlistExtras({
  artist, artistUrl, label, tracks = [], trackCount, currency = 'USD',
  price, cartState = 'idle', trackStates = {}, playingTrackId,
  listHeight, loading = false, coarse = false, albumTitle, cartError, note, narrow = false,
  palette, askPrice = false, setPrice = false, likeHref, onLikePress,
  onPlayTrack, onBuyTrack, onAddToCart, onArtist, onViewCart,
}) {
  /* With askPrice (2026-09-14: "Buy at the minimum" off) a cart press opens the picker here instead of posting; the amount is the caller's on confirm. */
  const [picking, setPicking] = React.useState(null);
  /* A set-price release posts as it is: Bandcamp offers no paying more there (UX review 2026-09-14 evening). */
  const ask = askPrice && !setPrice;
  const buyRelease = () => { if (ask && price !== undefined) setPicking({ kind: 'release', amount: price, min: price }); else onAddToCart?.(); };
  const buyTrack = (t) => { if (ask && t.price !== undefined) setPicking({ kind: 'track', t, amount: t.price, min: t.price }); else onBuyTrack?.(t); };
  const picker = picking ? <div style={{ padding: '6px 0 2px' }} data-dark={lightInk(palette?.ink) ? 'true' : undefined}><PricePicker dark={lightInk(palette?.ink)} amount={picking.amount} min={picking.min} currency={currency} label={picking.kind === 'track' ? picking.t.title : undefined} onChange={(amount) => setPicking({ ...picking, amount })} onCancel={() => setPicking(null)} onConfirm={() => { const p = picking; setPicking(null); if (p.kind === 'track') onBuyTrack?.(p.t, p.amount); else onAddToCart?.(p.amount); }} /></div> : null;
  /* The host's colours when the page's ground is not the kit's paper (discover, 007); the tokens otherwise. */
  const P = { ink: palette?.ink ?? BP.ink, muted: palette?.muted ?? BP.muted, rule: palette?.rule ?? BP.rule, passband: palette?.passband ?? BP.passband, passbandSoft: palette?.passbandSoft ?? BP.passbandSoft };
  const known = trackCount != null ? trackCount : (tracks.length || null);
  /* The list's cap: 130 px on the grids, 104 px on a narrow card (011) unless the caller says. `'none'` (019 live pass):
     the whole list and no inner scroll, for the story-shaped cards stacked one under another, where a list that scrolls
     takes the wheel from the page on every card. */
  const cap = listHeight ?? (narrow ? 104 : 130);
  const whole = cap === 'none';
  /* The row that plays keeps itself in view as the run advances through the list (usability run 1, 2026-09-09). */
  const listRef = React.useRef(null);
  React.useEffect(() => {
    // An uncapped list never scrolls itself: scrolling the row into view would move the page.
    if (whole) return;
    const row = listRef.current?.querySelector?.('[aria-current="true"]');
    row?.scrollIntoView?.({ block: 'nearest' });
  }, [playingTrackId]);
  const groupLabel = albumTitle ? `Tracks on ${albumTitle}` : 'Tracks';
  return (
    <div style={{ fontFamily: BP.ui }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 6, paddingBottom: 6 }}>
        {/* No artist given (the recommendation card, which draws the host's own artist line above): the row keeps only the count. */}
        {artist ? <a href={artistUrl || undefined} target="_blank" rel="noopener noreferrer" onClick={onArtist}
          style={{ font: `400 12px/1.35 ${BP.ui}`, color: P.ink, textDecoration: 'underline', textDecorationColor: accent().ochre, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          by {artist}{label ? <span style={{ color: P.muted }}> on {label}</span> : null}
        </a> : <span />}
        <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: 10, flexShrink: 0 }}>
          {/* More like this (2026-11-17): the person's feed in a new tab with Like this seeded by this release. The row's own size
              is kept; the link's hit area reaches 44 px through padding the negative margin takes back. */}
          {likeHref ? <a href={likeHref} target="_blank" rel="noopener noreferrer" aria-label={albumTitle ? `More like ${albumTitle}` : undefined}
            onPointerDown={() => onLikePress?.()} onKeyDown={(e) => { if (e.key === 'Enter') onLikePress?.(); }}
            style={{ font: `400 12px/1.35 ${BP.ui}`, color: P.ink, textDecoration: 'underline', textDecorationColor: accent().ochre, whiteSpace: 'nowrap', padding: '14px 0', margin: '-14px 0' }}>More like this</a> : null}
          <span style={{ font: `12px/1 ${BP.mono}`, fontVariantNumeric: 'tabular-nums', color: P.muted }}>{known ?? ''}</span>
        </span>
      </div>
      {/* With no tracks, no loading line and no note there is no list to draw (2026-12-03: a feed story's More like this comes before its tracks): no hairline over nothing. */}
      {tracks.length || loading || note ? <div ref={listRef} role="group" aria-label={groupLabel}
        style={{ ...(whole ? {} : { maxHeight: cap, overflowY: 'auto', scrollbarGutter: 'stable', paddingRight: 6 }), borderTop: `1px solid ${P.rule}`, paddingTop: 3 }}>
        {tracks.map((t) => (
          <Track key={t.id ?? t.n} t={t} playing={t.id === playingTrackId} state={trackStates[t.id] || 'idle'}
            currency={currency} coarse={coarse} onPlay={onPlayTrack} onBuy={buyTrack} P={P} narrow={narrow} />
        ))}
        {loading ? <div style={noteRow(P)}>Loading the rest of the tracks…</div> : null}
        {note ? <div style={noteRow(P)}>{note}</div> : null}
      </div> : null}
      {picking?.kind === 'track' ? picker : null}
      <CartRow state={cartState} price={price} currency={currency} cartError={cartError} onAdd={buyRelease} onViewCart={onViewCart} P={P} narrow={narrow} />
      {picking?.kind === 'release' ? picker : null}
    </div>
  );
}
