import { BP, HOST, numeric } from '../theme.js';
import { IconMark } from '../Glyphs/Glyphs.jsx';

/* 013: a fan's collection, sorted. Three pieces on the fan page's collection tab:
   CollectionControls, the row between the tabs and the grid (zone B, a block we own: the ochre top edge);
   CollectionFrame, the block that stands in for Bandcamp's grid while an order or a filter is on;
   CollectionCard, Bandcamp's own collection card, measurement for measurement (the recommendation card's
   rule, 2026-09-10), with two empty slots the extension fills: `art` (the chip row and the playing cover)
   and `extras` (WishlistExtras). No ribbon, no Bandcamp mark, no class name. */

const RESET = { appearance: 'none', font: 'inherit', color: 'inherit', background: 'transparent', border: 0, margin: 0, padding: 0, boxSizing: 'border-box' };
const SR_ONLY = { position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 };
const EDGE = { borderTop: `3px solid ${BP.ochre}` };
const plain = { ...RESET, font: `500 13px/1.3 ${BP.ui}`, color: BP.ink, minHeight: 44, padding: '0 10px', cursor: 'pointer', textDecoration: 'underline', textDecorationColor: BP.ochre, textUnderlineOffset: 3, whiteSpace: 'nowrap' };

function Order({ o, chosen, reversed, onOrder, onKey, refFn, hintId }) {
  const [hov, setHov] = React.useState(false);
  const name = chosen && o.names ? (reversed ? o.names.reversed : o.names.forward) : o.label;
  return (
    <button type="button" role="radio" aria-checked={chosen ? 'true' : 'false'} aria-label={name} tabIndex={chosen ? 0 : -1}
      aria-describedby={chosen ? hintId : undefined}
      ref={refFn} onClick={(e) => onOrder?.(o.id, e)} onKeyDown={onKey}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ ...RESET, display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 44, padding: '0 12px', cursor: 'pointer',
        font: `${chosen ? 500 : 400} 13px/1.3 ${BP.ui}`, color: BP.ink,
        background: chosen ? BP.ochreLight : (hov ? BP.passbandSoft : 'transparent') }}>
      {o.label}
      {chosen ? <span aria-hidden="true" style={{ font: `500 12px/1 ${BP.ui}` }}>{o.shuffle ? '↻' : reversed ? '↑' : '↓'}</span> : null}
    </button>
  );
}

function Filter({ f, onFilter, name }) {
  const on = !!f.on;
  return (
    <button type="button" role="checkbox" aria-checked={on ? 'true' : 'false'} aria-label={name} onClick={(e) => onFilter?.(f.id, !on, e)}
      style={{ ...RESET, display: 'inline-flex', alignItems: 'center', gap: 7, minHeight: 44, padding: '0 10px 0 8px', cursor: 'pointer',
        borderLeft: `3px solid ${on ? BP.ochre : 'transparent'}`, background: on ? BP.passband : 'transparent' }}>
      <span aria-hidden="true" style={{ width: 11, height: 11, flexShrink: 0, background: on ? BP.ochre : 'transparent', boxShadow: `inset 0 0 0 1px ${on ? BP.ochre : BP.muted}` }}></span>
      <span style={{ font: `${on ? 500 : 400} 13px/1.3 ${BP.ui}`, color: on ? BP.ink : BP.muted }}>{f.label}</span>
      {/* Ink, not ochre: ochre on our ground is under 4.5:1 at this size (UX review 2026-10-15); the swatch and the edge carry the accent. */}
      {f.count != null ? <span style={{ ...numeric, color: on ? BP.ink : BP.muted }}>{f.count}</span> : null}
    </button>
  );
}

/** The row: the mark, the orders as one radio group (arrow keys rove; the chosen order pressed again flips), the filters
 *  with their solo counts, the state line, and the lines that carry a press (Read all, Stop, Read the rest, Ask for the next 800). */
let uid = 0;
export function CollectionControls({ orders = [], order, reversed = false, onOrder, filters = [], onFilter, status = '', lines = [], announce = '', scenes, onScene }) {
  const refs = React.useRef([]);
  const hintId = React.useRef(`bp-order-hint-${++uid}`).current;
  const key = (i) => (e) => {
    const n = orders.length;
    const j = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (j < 0) return;
    e.preventDefault();
    refs.current[j]?.focus();
  };
  return (
    <div style={{ ...EDGE, background: BP.ground, fontFamily: BP.ui, color: BP.ink, padding: '6px 10px 8px', boxSizing: 'border-box', width: '100%', position: 'relative' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0 14px' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44 }}><IconMark size={14} /></span>
        <div role="radiogroup" aria-label="Order" style={{ display: 'inline-flex', flexWrap: 'wrap' }}>
          {orders.map((o, i) => <Order key={o.id} o={o} chosen={o.id === order} reversed={reversed} onOrder={onOrder} onKey={key(i)} hintId={hintId} refFn={(el) => { refs.current[i] = el; }} />)}
          <span id={hintId} style={SR_ONLY}>{orders.find((o) => o.id === order)?.shuffle ? 'Press again to reshuffle' : 'Press again to reverse'}</span>
        </div>
        <div role="group" aria-label="Filters" style={{ display: 'inline-flex', flexWrap: 'wrap' }}>
          {filters.map((f) => <Filter key={f.id} f={f} onFilter={onFilter} />)}
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0 14px', font: `400 13px/1.4 ${BP.ui}`, color: BP.ink }}>
        {status ? <span style={{ minHeight: 24, display: 'inline-flex', alignItems: 'center' }}>{status}</span> : null}
        {lines.map((l, i) => (
          <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: BP.muted }}>
            {l.text}
            {l.action ? <button type="button" onClick={(e) => l.action.onPress(e)} style={plain}>{l.action.label}</button> : null}
          </span>
        ))}
      </div>
      {scenes ? <Scenes scenes={scenes} onScene={onScene} /> : null}
      <div role="status" aria-live="polite" style={SR_ONLY}>{announce}</div>
    </div>
  );
}

/** 033: "Your scenes", on its own last line: the row's own filter toggles, each named with its count; None while any is on; More scenes.
 *  `waiting` holds the head and one line's height while the first answer is out, so its arrival moves nothing under a press. */
export const sceneName = (r) => `${r.label}, ${r.count} ${r.count === 1 ? 'album' : 'albums'}`;
function Scenes({ scenes, onScene }) {
  const any = scenes.rows.some((r) => r.on);
  return (
    <div role="group" aria-label="Your scenes" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0 4px' }}>
      <span style={{ font: `500 12px/1.3 ${BP.ui}`, color: BP.muted, display: 'inline-flex', alignItems: 'center', minHeight: 44, paddingRight: 6 }}>Your scenes</span>
      {any ? <button type="button" onClick={(e) => onScene?.('clear', false, e)} style={plain}>None</button> : null}
      {scenes.rows.map((r) => <Filter key={r.id} f={r} name={sceneName(r)} onFilter={onScene} />)}
      {scenes.more ? <button type="button" onClick={(e) => onScene?.('more', true, e)} style={plain}>{`More scenes (${scenes.more})`}</button> : null}
      {scenes.waiting ? <span aria-hidden="true" style={{ display: 'inline-block', minHeight: 44, width: 1 }}></span> : null}
    </div>
  );
}

/** The block that stands in for Bandcamp's grid: a named region with its heading (what is shown and in which order, the focus target
 *  when the block replaces Bandcamp's grid), its head (back to Bandcamp's grid, skip past the grid), the cards on the host's bleed
 *  and wrap, "Show 100 more" when more are left, and an end marker. Skip is a button: a same-page link cannot reach an id in a shadow root. */
export function CollectionFrame({ heading = '', label = "Bandpass's collection grid", onShowHost, onMore, moreLabel, headRef, endRef, gridWidth, children }) {
  const end = React.useRef(null);
  const [headFocus, setHeadFocus] = React.useState(false);
  const setEnd = (el) => { end.current = el; endRef?.(el); };
  return (
    <div role="region" aria-label={label} style={{ ...EDGE, fontFamily: BP.ui, boxSizing: 'border-box', width: '100%', paddingTop: 4 }}>
      {/* Visible, with a drawn ring: focus lands here when the block replaces Bandcamp's grid (live pass 2026-10-15). */}
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
        <div role="heading" aria-level={2} ref={headRef} tabIndex={-1} onFocus={() => setHeadFocus(true)} onBlur={() => setHeadFocus(false)}
          style={{ font: `500 13px/1.4 ${BP.ui}`, color: BP.ink, padding: '0 10px 0 0', minHeight: 44, display: 'inline-flex', alignItems: 'center', outline: 'none', boxShadow: headFocus ? `inset 0 0 0 2px ${BP.ink}` : 'none' }}>{heading}</div>
        <button type="button" onClick={onShowHost} style={plain}>Show Bandcamp's grid</button>
        <button type="button" onClick={() => end.current?.focus()} style={{ ...plain, color: BP.muted }}>Skip the grid</button>
      </div>
      {/* Bandcamp's own `ol` runs 10 px past the wrapper on the left and, at five columns, is set to 1,256 px: given its measured width, the cards wrap as Bandcamp's do (live pass 2026-10-15). */}
      <div style={{ fontSize: 0, marginLeft: -HOST.ccGridBleed, ...(gridWidth ? { width: gridWidth } : { marginRight: -HOST.ccGridBleed }) }}>{children}</div>
      {onMore && moreLabel ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '8px 0 16px' }}>
          <button type="button" onClick={onMore} style={{ ...plain, textDecoration: 'none', boxShadow: `inset 0 0 0 1px ${BP.hairline}`, padding: '0 16px' }}>{moreLabel}</button>
        </div>
      ) : null}
      <span ref={setEnd} data-end="true" tabIndex={-1} style={SR_ONLY}>End of the grid</span>
    </div>
  );
}

/** Bandcamp's collection card, drawn by Bandpass: the art (a play button), the title and "by artist" in the host's type
 *  and grey, two empty slots for the extension, and the host's actions row (wishlist or "You own this", then buy now). */
export function CollectionCard({ title = '', artist = '', artUrl, itemUrl, buyUrl, owned = false, wishlisted = false, onWishlist, onPlay, playLabel }) {
  const label = playLabel || `Play ${title}`;
  const titleBlock = (
    <React.Fragment>
      <div style={{ font: HOST.ccTitle, color: HOST.ccLink, marginBottom: 2 }}>{title}</div>
      {artist ? <div style={{ font: HOST.ccArtist, color: HOST.ccLink, marginBottom: HOST.ccArtistGap }}>by {artist}</div> : null}
    </React.Fragment>
  );
  const inset = { margin: HOST.ccInset };
  const action = { ...RESET, font: HOST.ccAction, color: HOST.link, cursor: 'pointer', minHeight: 44, display: 'inline-flex', alignItems: 'center' };
  return (
    <div style={{ display: 'inline-block', verticalAlign: 'top', position: 'relative', boxSizing: 'border-box', width: HOST.ccItemW, minHeight: HOST.ccMinH, margin: HOST.ccMargin, border: '1px solid transparent', fontSize: HOST.ccFontSize, fontFamily: HOST.font, color: HOST.ccLink, wordWrap: 'break-word' }}>
      <div data-slot="art" style={{ ...inset, position: 'relative', width: HOST.ccArt, height: HOST.ccArt }}>
        <button type="button" aria-label={label} onClick={onPlay} style={{ ...RESET, display: 'block', width: HOST.ccArt, height: HOST.ccArt, minHeight: 44, cursor: 'pointer' }}>
          {artUrl ? <img src={artUrl} alt="" width={HOST.ccArt} height={HOST.ccArt} style={{ display: 'block', width: HOST.ccArt, height: HOST.ccArt, outline: `1px solid ${HOST.artOutline}`, outlineOffset: -1 }} /> : <span style={{ display: 'block', width: HOST.ccArt, height: HOST.ccArt, background: HOST.page }}></span>}
        </button>
      </div>
      <div style={inset}>
        {itemUrl ? <a href={itemUrl} style={{ textDecoration: 'none', color: HOST.ccLink, display: 'block' }}>{titleBlock}</a> : titleBlock}
      </div>
      <div data-slot="extras" style={inset}></div>
      <div style={{ ...inset, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        {owned
          ? <span style={{ font: HOST.ccAction, color: HOST.ccLink, minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>You own this</span>
          : onWishlist ? <button type="button" aria-pressed={wishlisted ? 'true' : 'false'} onClick={onWishlist} style={action}>{wishlisted ? 'in wishlist' : 'wishlist'}</button> : null}
        {!owned && buyUrl ? <React.Fragment><span aria-hidden="true" style={{ color: HOST.dot }}>{'·'}</span><a href={buyUrl} style={{ ...action, textDecoration: 'none' }}>buy now</a></React.Fragment> : null}
      </div>
    </div>
  );
}
