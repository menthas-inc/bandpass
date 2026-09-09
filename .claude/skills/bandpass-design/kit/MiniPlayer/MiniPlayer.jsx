import { BP } from '../theme.js';
import { IconPlay, IconPause, IconMark, IconExternal } from '../Glyphs/Glyphs.jsx';

/* The popup's glance at the player: art, title, artist, one play/pause. Not a place to
   return to; the feed page is where the bar lives. */
export function MiniPlayer({ title = 'Nothing playing', artist = '', artUrl, playing = false, needsFeed = false, onPlayPause, onOpenFeed }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 56, padding: '6px 0', borderBottom: `1px solid ${BP.ruleOchre}`, fontFamily: BP.ui }}>
      {artUrl
        ? <img src={artUrl} alt="" width="40" height="40" style={{ width: 40, height: 40, flexShrink: 0, objectFit: 'cover', display: 'block' }} />
        : <span aria-hidden="true" style={{ width: 40, height: 40, flexShrink: 0, background: BP.ink, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><IconMark size={14} /></span>}
      <div style={{ flexGrow: 1, minWidth: 0 }}>
        <div style={{ font: `500 13px/1.35 ${BP.ui}`, color: BP.ink, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</div>
        <div style={{ font: `400 12px/1.35 ${BP.ui}`, color: needsFeed ? BP.ochre : BP.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{needsFeed ? 'Open the feed or your wishlist to resume' : artist}</div>
      </div>
      {needsFeed && onOpenFeed
        ? <button type="button" onClick={onOpenFeed} aria-label="Open the feed" style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', border: `1px solid ${BP.hairline}`, background: 'transparent', color: BP.ink, cursor: 'pointer' }}><IconExternal /></button>
        : <button type="button" onClick={onPlayPause} aria-label={playing ? 'Pause' : 'Play'} style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 0, background: 'transparent', cursor: 'pointer' }}>
            <span style={{ width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', background: BP.ochreLight, color: BP.ink }}>{playing ? <IconPause /> : <IconPlay />}</span>
          </button>}
    </div>
  );
}
