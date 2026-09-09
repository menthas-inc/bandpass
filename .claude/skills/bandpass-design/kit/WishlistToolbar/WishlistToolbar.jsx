import { BP, numeric } from '../theme.js';
import { IconMark, IconPlay, IconPause } from '../Glyphs/Glyphs.jsx';

/* Sentence case, not the rail's uppercase micro label: same size and weight, no
   letter-spacing transform, since this is prose ("Play all"), not a tag (005 C2). */
const words = { font: `500 11px/1.4 ${BP.ui}`, textTransform: 'none' };
const SR_ONLY = { position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 };

/* Zone B — the row between the tabs and the grid. No order chips yet: the person left
   ordering out until it works on this page (005, 2026-09-09); this row is otherwise
   the rail's placeholder here. */
export function WishlistToolbar({
  items = 0, trackCount = 0, playing = false, playingIndex, playingOf,
  loadedFor, marked = true, liveRegion, resumable = false,
  onPlayAll,
}) {
  const [hov, setHov] = React.useState(false);
  const empty = items === 0;
  /* The button's changing name carries the state — playing, resuming or starting fresh
     (review finding 7); no aria-pressed alongside it. */
  const verb = playing ? 'Pause all' : (resumable ? 'Resume' : 'Play all');
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderBottom: `1px solid ${BP.rule}`, fontFamily: BP.ui }}>
      {marked ? <IconMark size={14} /> : null}
      {empty ? (
        <span style={{ font: `400 13px/1.4 ${BP.ui}`, color: BP.muted }}>Nothing here yet</span>
      ) : (
        <React.Fragment>
          <button type="button" onClick={onPlayAll}
            onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
            style={{
              ...words, fontFamily: BP.ui, display: 'flex', alignItems: 'center', gap: 6, minHeight: 44,
              color: BP.ink, background: BP.ochreLight, boxShadow: hov ? `inset 0 0 0 2px ${BP.ink}` : 'none',
              border: 0, padding: '6px 10px', cursor: 'pointer',
            }}>
            {playing ? <IconPause size={9} /> : <IconPlay size={9} />}
            {verb}
          </button>
          <span style={{ font: `400 12px/1.4 ${BP.ui}`, color: BP.muted, display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: 4 }}>
            <span><span style={numeric}>{items}</span> items</span>
            {trackCount > 0 ? <span>&nbsp;· <span style={numeric}>{trackCount}</span> tracks known</span> : null}
            {playing && playingIndex != null && playingOf != null ? <span>&nbsp;· playing track <span style={numeric}>{playingIndex}</span> of <span style={numeric}>{playingOf}</span></span> : null}
            {loadedFor != null && items <= 200 ? <span>&nbsp;· tracks loaded for <span style={numeric}>{loadedFor}</span> of <span style={numeric}>{items}</span></span> : null}
          </span>
        </React.Fragment>
      )}
      <div role="status" aria-live="polite" style={SR_ONLY}>{liveRegion ?? ''}</div>
    </div>
  );
}
