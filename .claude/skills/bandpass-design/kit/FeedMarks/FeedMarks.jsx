import { BP, numeric } from '../theme.js';
import { IconMark } from '../Glyphs/Glyphs.jsx';

const chip = (pos) => ({
  position: 'absolute', ...pos, zIndex: 1, display: 'flex', alignItems: 'center', gap: 6,
  background: BP.ink, padding: '5px 8px', fontFamily: BP.ui,
});
const mono = { font: `11px/1 ${BP.mono}`, fontVariantNumeric: 'tabular-nums' };
const group = (n) => (n == null ? '' : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '));

/* Tier 3 — one ink chip on the host's own artwork, nothing else touched.
   Total supporters first, then the slice of them you follow: the second number is
   what the feed is ranked by, the first is what tells you whether 7 is a lot. */
export function StoryBadge({ supporters, following, label = 'you follow', corner = 'top-right' }) {
  const pos = corner === 'top-left' ? { top: 0, left: 0 } : { top: 0, right: 0 };
  return (
    <div style={chip(pos)}>
      <IconMark size={12} fill={BP.ochreLight} />
      {supporters != null ? <span style={{ ...mono, color: BP.paper }}>{group(supporters)} supporters</span> : null}
      {supporters != null && following != null ? <span style={{ ...mono, color: 'rgba(241,239,232,.35)' }}>·</span> : null}
      {following != null ? <span style={{ ...mono, color: BP.ochreLight }}>{following} {label}</span> : null}
    </div>
  );
}

/* Tier 3 — how much release is behind the one track the story shows.
   Renders nothing for a single track, so it can be dropped into every card. */
export function TrackCount({ count, itemType = 'album', corner = 'top-left', onClick }) {
  if (itemType !== 'album' || !count) return null;
  const pos = corner === 'top-right' ? { top: 0, right: 0 } : { top: 0, left: 0 };
  return (
    <div onClick={onClick} style={{ ...chip(pos), cursor: onClick ? 'pointer' : 'default' }}>
      <span style={{ ...mono, color: BP.paper }}>{count} tracks</span>
    </div>
  );
}

/* Tier 2 — the receipt above a reordered story list, with the way back to
   Bandcamp's own order always one click away. */
export function FeedReceipt({ orderLabel, rangeLabel, shown, total, width = '100%', onReset, resetLabel = 'Bandcamp order' }) {
  return (
    <div style={{ width, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: 9, padding: '8px 12px', borderLeft: `3px solid ${BP.ochre}`, background: BP.passbandSoft, fontFamily: BP.ui }}>
      <IconMark size={14} />
      <span style={{ font: `400 13px/1.4 ${BP.ui}`, color: BP.ink }}>
        Reordered by <b style={{ fontWeight: 500 }}>{orderLabel}</b>
        {rangeLabel ? <React.Fragment> · {rangeLabel}</React.Fragment> : null}
        {total ? <React.Fragment> · <span style={{ ...numeric }}>{shown}</span> of <span style={{ ...numeric }}>{total}</span> stories</React.Fragment> : null}
      </span>
      <button onClick={onReset} style={{ marginLeft: 'auto', font: `500 13px/1.4 ${BP.ui}`, color: BP.ochre, background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }}>{resetLabel}</button>
    </div>
  );
}
export function FeedMarks() { return null; }
