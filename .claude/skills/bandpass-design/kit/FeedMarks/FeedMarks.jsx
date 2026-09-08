import { BP, numeric } from '../theme.js';
import { IconMark } from '../Glyphs/Glyphs.jsx';

const chip = (pos) => ({
  position: 'absolute', ...pos, zIndex: 1, display: 'flex', alignItems: 'center', gap: 6,
  background: BP.ink, padding: '5px 8px', fontFamily: BP.ui, whiteSpace: 'nowrap', flexShrink: 0,
});
/* `inline` drops the absolute position so a host can lay both chips out as one row. */
const place = (inline, pos) => (inline ? { ...chip({}), position: 'static' } : chip(pos));
const mono = { font: `11px/1 ${BP.mono}`, fontVariantNumeric: 'tabular-nums' };
const group = (n) => (n == null ? '' : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '));

/* Tier 3 — one ink chip on the host's own artwork, nothing else touched.
   Total supporters first, then the slice of them you follow: the second number is
   what the feed is ranked by, the first is what tells you whether 7 is a lot. */
export function StoryBadge({ supporters, following, label = 'you follow', corner = 'top-right', inline = false }) {
  if (supporters == null && following == null) return null;
  const pos = corner === 'top-left' ? { top: 0, left: 0 } : { top: 0, right: 0 };
  return (
    <div aria-hidden="true" style={{ ...place(inline, pos), pointerEvents: 'none' }}>
      <IconMark size={12} fill={BP.ochreLight} />
      {supporters != null ? <span style={{ ...mono, color: BP.paper }}>{group(supporters)} supporters</span> : null}
      {supporters != null && following != null ? <span style={{ ...mono, color: 'rgba(241,239,232,.35)' }}>·</span> : null}
      {following != null ? <span style={{ ...mono, color: BP.ochreLight }}>{following} {label}</span> : null}
    </div>
  );
}

/* Tier 3 — how much release is behind the one track the story shows.
   Renders nothing under two tracks, so it can be dropped into every card. */
export function TrackCount({ count, itemType = 'album', corner = 'top-left', inline = false, onClick }) {
  if (itemType !== 'album' || !count || count < 2) return null;
  const pos = corner === 'top-right' ? { top: 0, right: 0 } : { top: 0, left: 0 };
  const style = { ...place(inline, pos), cursor: onClick ? 'pointer' : 'default', pointerEvents: onClick ? 'auto' : 'none' };
  return onClick
    ? <button type="button" onClick={onClick} style={{ ...style, border: 0, font: 'inherit' }}><span style={{ ...mono, color: BP.paper }}>{count} tracks</span></button>
    : <div aria-hidden="true" style={style}><span style={{ ...mono, color: BP.paper }}>{count} tracks</span></div>;
}

/* Tier 2 — the receipt above a reordered story list, with the way back to
   Bandcamp's own order always one click away. The same node carries Rebuild's
   progress, so nothing swaps or jumps when scanning ends. */
export function FeedReceipt({ orderLabel, rangeLabel, filtersLabel, shown, total, note, progress, onCancel, onRerank, rerankLabel = 'Re-rank', width = '100%', onReset, resetLabel = 'Bandcamp order' }) {
  const action = { font: `500 13px/1.4 ${BP.ui}`, color: BP.ink, background: 'transparent', border: 0, padding: 0, cursor: 'pointer', textDecoration: 'underline', textDecorationColor: BP.ochre, textUnderlineOffset: 3 };
  const pct = progress && progress.of > 0 ? Math.min(100, Math.round((progress.done / progress.of) * 100)) : 0;
  return (
    <div role={progress ? 'status' : undefined} aria-live={progress ? 'polite' : undefined}
      style={{ width, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 9, padding: '8px 12px', borderLeft: `3px solid ${BP.ochre}`, background: BP.passbandSoft, fontFamily: BP.ui, position: 'relative', overflow: 'hidden' }}>
      {progress ? <div aria-hidden="true" style={{ position: 'absolute', left: 0, bottom: 0, height: 2, width: `${pct}%`, background: BP.ochre, transition: 'width .3s linear' }}></div> : null}
      <IconMark size={14} />
      <span style={{ font: `400 13px/1.4 ${BP.ui}`, color: BP.ink }}>
        {progress
          ? <React.Fragment>{progress.label} · <span style={{ ...numeric }}>{progress.done}</span> of <span style={{ ...numeric }}>{progress.of}</span></React.Fragment>
          : <React.Fragment>
              {orderLabel ? <React.Fragment>Reordered by <b style={{ fontWeight: 500 }}>{orderLabel}</b></React.Fragment> : 'Filtered'}
              {rangeLabel ? <React.Fragment> · {rangeLabel}</React.Fragment> : null}
              {filtersLabel ? <React.Fragment> · {filtersLabel}</React.Fragment> : null}
              {total ? <React.Fragment> · <span style={{ ...numeric }}>{shown}</span> of <span style={{ ...numeric }}>{total}</span> stories</React.Fragment> : null}
              {note ? <span style={{ color: BP.muted }}> · {note}</span> : null}
            </React.Fragment>}
      </span>
      <span style={{ marginLeft: 'auto', display: 'flex', gap: 12, flexShrink: 0 }}>
        {progress && onCancel ? <button type="button" onClick={onCancel} style={action}>Cancel</button> : null}
        {!progress && onRerank ? <button type="button" onClick={onRerank} style={action}>{rerankLabel}</button> : null}
        {!progress && onReset ? <button type="button" onClick={onReset} style={action}>{resetLabel}</button> : null}
      </span>
    </div>
  );
}
export function FeedMarks() { return null; }
