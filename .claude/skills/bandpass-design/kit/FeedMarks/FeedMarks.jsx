import { BP, numeric } from '../theme.js';
import { IconPlay, IconPause, IconMark, IconHeadphones } from '../Glyphs/Glyphs.jsx';

const chipVisual = {
  display: 'flex', alignItems: 'center', gap: 6,
  background: BP.ink, padding: '5px 8px', fontFamily: BP.ui, whiteSpace: 'nowrap', flexShrink: 0,
};
const chip = (pos) => ({ position: 'absolute', zIndex: 1, ...chipVisual, ...pos });
/* `inline` drops the absolute position so a host can lay both chips out as one row. */
const place = (inline, pos) => (inline ? { ...chipVisual, position: 'static', zIndex: 1 } : chip(pos));
const mono = { font: `11px/1 ${BP.mono}`, fontVariantNumeric: 'tabular-nums' };
/* The two ochre chips that sit side by side on the art, playing and heard, share one height (2026-10-14): the heard glyph's 24 px plus its padding. */
const ochreChip = { boxSizing: 'border-box', minHeight: 34 };
const group = (n) => (n == null ? '' : String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' '));

/* Tier 3 — one ink chip on the host's own artwork, nothing else touched.
   Total supporters first, then the slice of them you follow. Every story is in the
   feed because someone you follow bought it, so one is the floor and says nothing;
   the chip speaks only of the others: "+2 others you follow".
   On the wishlist grid the same chip is the accessible control for Bandcamp's own
   collectors link (005 AC-4): passing `onClick` turns it into a named button that is
   not `aria-hidden` and takes pointer events; without `onClick` the feed's chip is
   exactly as it was. The button variant wraps the chip in its own 44px transparent hit
   area rather than growing the chip itself, so the drawn mark never changes size; hover
   and focus are drawn only on that wrapper (review finding 9). `expanded` maps to
   aria-expanded only when given — most callers (the wishlist's collectors link) don't
   toggle anything expanded, so the attribute stays absent for them. */
export function StoryBadge({ supporters, following, label = 'more you follow', corner = 'top-right', inline = false, onClick, expanded, name, compact = false }) {
  const [hov, setHov] = React.useState(false);
  const [focus, setFocus] = React.useState(false);
  const others = following != null && following > 1 ? following - 1 : null;
  if (supporters == null && others == null) return null;
  const pos = corner === 'top-left' ? { top: 0, left: 0 } : { top: 0, right: 0 };
  const content = (
    <React.Fragment>
      <IconMark size={12} fill={BP.ochreLight} />
      {/* 013: `compact` with a followed slice drops the word and the plus ("2 986 · 11 you follow") so the chip fits a 210 px art beside the heard chip. */}
      {supporters != null ? <span style={{ ...mono, color: BP.paper }}>{group(supporters)}{compact && others != null ? '' : ` ${supporters === 1 ? 'supporter' : 'supporters'}`}</span> : null}
      {supporters != null && others != null ? <span style={{ ...mono, color: BP.paperFaint }}>·</span> : null}
      {others != null ? <span style={{ ...mono, color: BP.ochreLight }}>{compact ? '' : '+'}{others} {label}</span> : null}
    </React.Fragment>
  );
  if (onClick) {
    const hitBox = inline ? { position: 'static' } : { position: 'absolute', zIndex: 1, ...pos };
    return (
      <button type="button" onClick={onClick} aria-label={label}
        aria-expanded={expanded === undefined ? undefined : String(!!expanded)}
        onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
        onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
        style={{
          ...hitBox, minHeight: 44, minWidth: 44, padding: 0, margin: 0,
          display: 'inline-flex', alignItems: 'center',
          background: 'transparent', border: 0, cursor: 'pointer', font: 'inherit', pointerEvents: 'auto',
          boxShadow: focus ? `inset 0 0 0 2px ${BP.ink}` : 'none',
        }}>
        <span style={{ ...chipVisual, boxShadow: hov ? `inset 0 -1px 0 0 ${BP.ink}` : 'none' }}>
          {content}
        </span>
      </button>
    );
  }
  /* 013: `name` gives the drawn chip a voice where nothing else on the card says the count (Bandpass's own collection card). */
  const voice = name ? { role: 'img', 'aria-label': name } : { 'aria-hidden': 'true' };
  return (
    <div {...voice} style={{ ...place(inline, pos), pointerEvents: 'none' }}>
      {content}
    </div>
  );
}

/* Tier 3 — the card whose track is in the Bandpass player right now. Bigger than the
   other chips: it is the one thing on the art that answers "is this the one playing?". */
export function NowPlaying({ playing = true, inline = false, corner = 'top-left' }) {
  const pos = corner === 'top-right' ? { top: 0, right: 0 } : { top: 0, left: 0 };
  return (
    <div aria-hidden="true" style={{ ...place(inline, pos), ...ochreChip, pointerEvents: 'none', background: BP.ochreLight, padding: '8px 12px', gap: 8 }}>
      <IconMark size={16} fill={BP.ink} />
      <span style={{ font: `13px/1 ${BP.mono}`, fontVariantNumeric: 'tabular-nums', color: BP.ink }}>{playing ? 'playing' : 'paused'}</span>
    </div>
  );
}

/* Tier 3 — Bandpass's state drawn over Bandcamp's own play control on the art while the
   card is in the player: the host's glyph would otherwise keep showing "play" for a track
   that is playing. Sized and placed by the caller to the host control's box. */
/* The art's own play control where the host draws none (011, the band page: the art is Bandcamp's link to the album page).
   The cover's square, at the art's bottom left, a real button named for the release. Always in the tab order; drawn when
   `revealed` (the card is hovered, holds focus, or the pointer is coarse) and transparent otherwise, so focus reveals it. */
/* `playing`: the card is the one in the player; the same square at the same corner turns into pause and stays drawn (the person,
   2026-10-14: the play button must not jump to the centre). */
export function ArtPlay({ label = 'Play', revealed = false, playing, onClick }) {
  const [focus, setFocus] = React.useState(false);
  const shown = revealed || focus || playing !== undefined;
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
      style={{
        position: 'absolute', left: 0, bottom: 0, minWidth: 44, minHeight: 44, padding: 0, margin: 0, border: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', pointerEvents: 'auto',
        background: BP.ochreLight, color: BP.ink, opacity: shown ? 1 : 0,
        boxShadow: focus ? `inset 0 0 0 2px ${BP.ink}` : 'none',
      }}>
      {playing ? <IconPause size={14} /> : <IconPlay size={14} />}
    </button>
  );
}
/* The host's own play glyph at its size (18 x 20), and the pause bars in the same box; in `currentColor`. Shared by the cover and
   the recommendation card's control (tweak 2026-10-14), so the feed and the recommendations draw the same square. */
export function CoverGlyph({ playing = false }) {
  return playing
    ? <svg width="18" height="20" viewBox="0 0 12 14" fill="currentColor" aria-hidden="true"><rect x="0" y="0" width="4" height="14"></rect><rect x="8" y="0" width="4" height="14"></rect></svg>
    : <svg width="18" height="20" viewBox="0 0 12 14" fill="currentColor" aria-hidden="true"><polygon points="0,0 12,7 0,14"></polygon></svg>;
}
export function PlayCover({ playing = true, box = { left: 0, bottom: 0, width: 57, height: 57 } }) {
  return (
    <div aria-hidden="true" style={{ position: 'absolute', left: box.left, bottom: box.bottom, width: box.width, height: box.height, display: 'flex', alignItems: 'center', justifyContent: 'center', background: BP.ochreLight, color: BP.ink, pointerEvents: 'none' }}>
      <CoverGlyph playing={playing} />
    </div>
  );
}

/* Tier 3 — the line between Bandcamp's "supported by" and its thumbs: how many bought it,
   and how many more of them you follow beyond the story's own buyer. */
export function SupportersNote({ supporters, following, label = 'more you follow', reason }) {
  const more = following != null && following > 1 ? following - 1 : 0;
  if (supporters == null && !more && !reason) return null;
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 6, margin: '2px 0 8px', fontFamily: BP.ui }}>
      <IconMark size={11} />
      {supporters != null ? <span style={{ ...numeric, fontSize: 12, color: BP.ink, flexShrink: 0 }}>{group(supporters)} {supporters === 1 ? 'supporter' : 'supporters'}</span> : null}
      {supporters != null && more ? <span style={{ font: `400 12px/1.3 ${BP.ui}`, color: BP.muted }}>·</span> : null}
      {more ? <span style={{ font: `500 12px/1.3 ${BP.ui}`, color: BP.ink, flexShrink: 0 }}>+{more} {label}</span> : null}
      {/* 010: a reason that carries its own middot ("on Hyperdub · 4 fans like you buy from it") follows the count after the gap alone, one unit; it wraps at the column's width rather than push the count out (no title attribute: content never sits in an attribute, 009 AC-18); it leads with a capital when nothing precedes it. */}
      {reason && (supporters != null || more) && !reason.includes('·') ? <span style={{ font: `400 12px/1.3 ${BP.ui}`, color: BP.muted }}>·</span> : null}
      {reason ? <span style={{ font: `400 12px/1.3 ${BP.ui}`, color: BP.ink, minWidth: 0 }}>{supporters == null && !more ? reason.charAt(0).toUpperCase() + reason.slice(1) : reason}</span> : null}
    </div>
  );
}

/* Tier 2-ish, on the card's own actions row: one text button that puts the track next
   in the Bandpass queue. Ink on the host's surface; the mark says whose it is. */
export function QueueButton({ onClick, queued = false, label = 'Queue', queuedLabel = 'Queued' }) {
  const [h, setH] = React.useState(false);
  /* Sits in Bandcamp's own "buy now · wishlist" row, so it takes that row's size and baseline
     (font: inherit through the host) and adds only our weight and colour. Ochre at rest so it
     reads as ours and as a control beside the blue links; once queued it stays focusable. */
  return (
    <button type="button" onClick={queued ? undefined : onClick} aria-disabled={queued ? 'true' : undefined} aria-label={queued ? `${queuedLabel} in Bandpass` : `${label} in Bandpass`}
      onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      style={{ display: 'inline', verticalAlign: 'baseline', padding: 0, margin: 0, border: 0, background: 'transparent', cursor: queued ? 'default' : 'pointer', font: 'inherit', fontWeight: 500, lineHeight: 'inherit', color: queued ? BP.muted : (h ? BP.ink : BP.ochre), textDecoration: queued ? 'none' : 'underline', textDecorationColor: BP.ochre, textUnderlineOffset: 3 }}>
      <IconMark size={12} fill={queued ? BP.muted : BP.ochre} style={{ display: 'inline-block', verticalAlign: '-1px', marginRight: 5 }} />
      {queued ? queuedLabel : label}
    </button>
  );
}

/* Tier 3 — a line under Bandcamp's own "supported by": how many more of the buyers
   you follow, beyond the one whose story this is. Nothing when there are none. */
export function FollowedNote({ following, label = 'more you follow' }) {
  const more = following != null && following > 1 ? following - 1 : 0;
  if (!more) return null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontFamily: BP.ui }}>
      <IconMark size={11} />
      <span style={{ font: `500 12px/1.3 ${BP.ui}`, color: BP.ink }}>+{more} {label}</span>
    </div>
  );
}

/* Tier 3 — how much release is behind the one track the story shows.
   Renders nothing under two tracks, so it can be dropped into every card. */
/* Tier 3 — the person has heard this release (011, 2026-10-14): our ink headphones-and-check glyph at 24 px on our light ochre, no text
   (the person the same day: twice the size, in Bandpass's colours, to stand out on the art),
   named "Heard". The same chip on every card surface, at the left end of the art's top row: the playing chip before it when the
   card is in the player (2026-10-14, the two the same height), the track count after it; the supporters chip at the right end. Inert to the pointer. */
export function HeardChip({ inline = false, corner = 'top-left', heard = true, onMark }) {
  const pos = corner === 'top-right' ? { top: 0, right: 0 } : { top: 0, left: 0 };
  /* Not heard yet, with somewhere to say so (2026-11-17): the bare headphones in muted on paper, a button that marks the
     release heard; 44 px of hit area around the 34 px chip, the extra transparent below and to the right. */
  if (!heard) {
    if (!onMark) return null;
    return (
      <button type="button" onClick={(e) => { e.preventDefault(); e.stopPropagation(); onMark(); }} aria-label="Mark as heard" title="Mark as heard"
        style={{ ...(inline ? { position: 'static' } : { position: 'absolute', zIndex: 1, ...pos }), minWidth: 44, minHeight: 44, margin: 0, padding: 0, border: 0, background: 'transparent', cursor: 'pointer', pointerEvents: 'auto', display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-start' }}>
        <span style={{ ...chipVisual, ...ochreChip, padding: 5, background: BP.paper, color: BP.muted }}><IconHeadphones size={24} check={false} /></span>
      </button>
    );
  }
  return (
    <div role="img" aria-label="Heard" style={{ ...place(inline, pos), ...ochreChip, padding: 5, background: BP.ochreLight, color: BP.ink, pointerEvents: 'none' }}>
      <IconHeadphones size={24} />
    </div>
  );
}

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
/* `message` replaces the filter text with one sentence (the recommendations tab's receipt, 2026-09-10 night: "Everything on this page was generated…");
   `accent` recolours the edge for that tab (moss), the ochre otherwise. */
export function FeedReceipt({ orderLabel, rangeLabel, filtersLabel, shown, total, olderHidden, duplicatesHidden, note, progress, onCancel, onRerank, rerankLabel = 'Re-rank', width = '100%', compact = false, toast = false, onReset, resetLabel = 'Bandcamp order', message, accent }) {
  /* The whole frame follows the accent, not only the edge: its ground, its hairline and the mark (2026-09-10 night). */
  const edge = accent?.ochre ?? BP.ochre; const hairline = accent?.hairline ?? BP.hairline; const ground = accent?.ground ?? BP.ground;
  const action = { font: `500 13px/1.4 ${BP.ui}`, color: BP.ink, background: 'transparent', border: 0, padding: 0, cursor: 'pointer', textDecoration: 'underline', textDecorationColor: edge, textUnderlineOffset: 3 };
  /* The toast's way back is a drawn button, not a link: it is the one control on the row (2026-09-09). */
  const drawn = { font: `500 12px/1 ${BP.ui}`, color: BP.ink, background: 'transparent', border: 0, boxShadow: `inset 0 0 0 1px ${hairline}`, padding: '0 10px', minHeight: 32, cursor: 'pointer', whiteSpace: 'nowrap' };
  const pct = progress && progress.of > 0 ? Math.min(100, Math.round((progress.done / progress.of) * 100)) : 0;
  /* "30 stories" when nothing is filtered out, "4 of 10 stories" when something is. */
  const count = total ? (shown === total
    ? <React.Fragment> · <span style={{ ...numeric }}>{total}</span> {total === 1 ? 'story' : 'stories'}</React.Fragment>
    : <React.Fragment> · <span style={{ ...numeric }}>{shown}</span> of <span style={{ ...numeric }}>{total}</span> stories</React.Fragment>) : null;
  const text = message ? message : progress
    ? <React.Fragment>{progress.label} · <span style={{ ...numeric }}>{progress.done}</span> of <span style={{ ...numeric }}>{progress.of}</span></React.Fragment>
    : <React.Fragment>
        {orderLabel ? <React.Fragment>Reordered by <b style={{ fontWeight: 500 }}>{orderLabel}</b></React.Fragment> : 'Filtered'}
        {rangeLabel ? <React.Fragment> · {rangeLabel}</React.Fragment> : null}
        {filtersLabel ? <React.Fragment> · {filtersLabel}</React.Fragment> : null}
        {count}
        {olderHidden ? <span style={{ color: BP.muted }}> · <span style={{ ...numeric }}>{olderHidden}</span> older hidden</span> : null}
        {/* One card per item (2026-09-14): the later stories of an item already shown. */}
        {duplicatesHidden ? <span style={{ color: BP.muted }}> · <span style={{ ...numeric }}>{duplicatesHidden}</span> {duplicatesHidden === 1 ? 'duplicate' : 'duplicates'} hidden</span> : null}
        {note ? <span style={{ color: BP.muted }}> · {note}</span> : null}
      </React.Fragment>;
  const actions = (
    <span style={{ marginLeft: compact ? 0 : 'auto', display: 'flex', gap: 12, flexShrink: 0, flexWrap: 'wrap' }}>
      {progress && onCancel ? <button type="button" onClick={onCancel} style={action}>Cancel</button> : null}
      {!progress && onRerank ? <button type="button" onClick={onRerank} style={action}>{rerankLabel}</button> : null}
      {!progress && onReset ? <button type="button" onClick={onReset} style={toast ? drawn : action}>{resetLabel}</button> : null}
    </span>
  );
  return (
    <div role={progress ? 'status' : undefined} aria-live={progress ? 'polite' : undefined}
      style={{ width, boxSizing: 'border-box', display: 'flex', flexDirection: compact ? 'column' : 'row', alignItems: compact ? 'stretch' : 'center', gap: compact ? 6 : 9, padding: compact ? '9px 11px 9px 8px' : (toast ? '10px 12px' : '8px 12px'),
        /* The toast sits on the host surface above the list: a bordered row on our ground with the ochre left edge (tier 2), so it reads as ours before the cards do. */
        ...(toast ? { border: `1px solid ${hairline}`, marginBottom: 12 } : {}),
        borderLeft: `3px solid ${edge}`, background: toast ? ground : (accent?.passbandSoft ?? BP.passbandSoft), fontFamily: BP.ui, position: 'relative', overflow: 'hidden' }}>
      {progress ? <div aria-hidden="true" style={{ position: 'absolute', left: 0, bottom: 0, height: 2, width: `${pct}%`, background: edge, transition: 'width .3s linear' }}></div> : null}
      <span style={{ display: 'flex', alignItems: 'flex-start', gap: compact ? 7 : 9 }}>
        <span style={{ paddingTop: compact ? 3 : 0 }}><IconMark size={14} fill={edge} /></span>
        <span style={{ font: `400 ${compact ? 12 : 13}px/1.4 ${BP.ui}`, color: BP.ink, minWidth: 0 }}>{text}</span>
      </span>
      {actions}
    </div>
  );
}
export function FeedMarks() { return null; }

/* Tier 3 — the play cover on host artwork (pulled 2026-09-09, the wishlist's playing item).
   The art element needs position:relative. zIndex stays below the chip's (1 above), so
   a supporters chip on the same art always draws on top of the cover (005 C3). */
export function NowPlayingCover({ playing = true, onClick, label }) {
  const [hov, setHov] = React.useState(false);
  return (
    <button type="button" onClick={onClick} onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      title={label || (playing ? 'Pause' : 'Play')} aria-label={label || (playing ? 'Pause' : 'Play')}
      style={{
        position: 'absolute', inset: 0, zIndex: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
        cursor: 'pointer', border: 0, padding: 0, background: BP.inkScrim,
        boxShadow: hov ? `inset 0 0 0 2px ${BP.ink}` : 'none',
      }}>
      {/* Filled ochre controls take ochreLight with ink, never ochre under white (AC-16). */}
      <span style={{ width: 44, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', background: BP.ochreLight, color: BP.ink }}>
        {playing ? <IconPause size={14} /> : <IconPlay size={14} />}
      </span>
    </button>
  );
}
