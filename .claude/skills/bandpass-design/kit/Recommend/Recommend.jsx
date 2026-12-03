import { BP, HOST, micro, accent, setAccent, fmtPrice } from '../theme.js';
import { IconHeart } from '../Glyphs/Glyphs.jsx';
import { WishlistExtras } from '../WishlistExtras/WishlistExtras.jsx';
import { SupportersNote, HeardChip, NowPlaying, CoverGlyph } from '../FeedMarks/FeedMarks.jsx';
import { PricePicker } from '../PricePicker/PricePicker.jsx';

/* 009 Recommendations (2026-09-10 rework): the recommendations feed that replaces Bandcamp's
   stories while its tab is active, its release cards (027: the person card went with the browser's graph), and the controls in the rail. Everything inline from the tokens, no class names, no
   stylesheet, so the host's CSS (and Bandcamp Enhancement Suite's) cannot reach in.
   Ochre carries no text anywhere here (AC-15): it is the block's one top edge, the mark,
   the underline under an action, and the fill behind ink on the filled controls. */

const RULE = () => `1px solid ${accent().ruleOchre}`;
const RESET = { appearance: 'none', font: 'inherit', color: 'inherit', background: 'transparent', border: 0, margin: 0, padding: 0, textAlign: 'left', boxSizing: 'border-box', cursor: 'pointer' };
const text = (weight, size, color, lh = 1.4) => ({ font: `${weight} ${size}px/${lh} ${BP.ui}`, color });
const clip = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 };
/* Counts in prose take the locale's separator, in Inter: mono is for durations only. */
const n = (x) => (x == null ? '' : Number(x).toLocaleString());
const link = () => ({ ...text(500, 12, BP.ink, 1.3), textDecoration: 'underline', textDecorationColor: accent().ochre, textUnderlineOffset: 3 });

/* "2 h ago" for the header's extension time and the caller's generated label. */
export function ago(t, now) {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} ${m === 1 ? 'min' : 'mins'} ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

/* A text action: ink with the ochre underline, in a 44 px hit box drawn no larger than its
   words. `blocked` gates the press and says so through aria, never through `disabled`, so a
   state change under a focused button does not drop focus mid-flow (the kit's rule since 005). */
function Action({ children, onClick, blocked = false, busy = false, pressed, label, small = false, tight = false, innerRef }) {
  const [hov, setHov] = React.useState(false);
  return (
    <button type="button" ref={innerRef} onClick={() => { if (!blocked) onClick?.(); }}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      aria-pressed={pressed === undefined ? undefined : String(!!pressed)}
      aria-busy={busy ? 'true' : undefined} aria-disabled={blocked ? 'true' : undefined} aria-label={label}
      style={{ ...RESET, ...link(), fontSize: small ? 11 : 12, display: 'inline-flex', alignItems: 'center', minHeight: 44, whiteSpace: 'nowrap',
        /* `tight`: two rows of actions on a card sit at a 34 px pitch, the hit boxes overlapping by 10 px as the rail's Open does. */
        margin: tight ? '-5px 0' : 0,
        cursor: blocked ? 'default' : 'pointer', color: blocked ? BP.muted : BP.ink, background: hov && !blocked ? accent().passbandSoft : 'transparent' }}>
      {children}
    </button>
  );
}

/* A native disclosure whose marker survives the inline summary: the caret is ours, toggled from the element's own state. */
function Disclosure({ summary, children }) {
  const [open, setOpen] = React.useState(false);
  return (
    <details style={{ display: 'inline' }} onToggle={(e) => setOpen(!!e.currentTarget.open)}>
      <summary style={{ ...text(500, 12, BP.ink, 1.4), cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, minHeight: 44, margin: '-10px 0', listStyle: 'none' }}>
        <span aria-hidden="true" style={{ display: 'inline-block', width: 0, height: 0, borderStyle: 'solid', borderWidth: open ? '5px 4px 0 4px' : '4px 0 4px 5px', borderColor: open ? `${BP.ink} transparent transparent transparent` : `transparent transparent transparent ${BP.ink}` }}></span>
        {summary}
      </summary>
      {children}
    </details>
  );
}

/* The host's story frame (2026-09-10, the person's call after the third live look: "exactly Bandcamp's card"):
   the 50 px sidebar with the mark in the avatar's 42 px box, the 595 px white card with the host's tail at its
   top left, the story line with the stamp floated right in the date's style, the body, then the footer in the
   host's grey. Every measurement is HOST's; the 1 px edge around the card, the 3 px left edge and the tail's
   colour are the accent's, and they are the only tell that this card is Bandpass's. */
/* The sidebar as the host's: the actor's 42 px photo (the band's, once the release is known; a blank box before, and
   never the mark, since the work is theirs), and under it the host's
   follow link (`.story-sidebar .follow-fan`: 11 px, #ccc, underlined #999 on hover), a button with its pressed state. */
function FollowLink({ on, busy = false, onToggle }) {
  const [hov, setHov] = React.useState(false);
  return (
    <button type="button" onClick={() => { if (!busy) onToggle?.(!on); }} aria-pressed={String(!!on)} aria-busy={busy ? 'true' : undefined}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ ...RESET, display: 'block', fontFamily: HOST.font, fontSize: 11, lineHeight: '14px', fontWeight: 400, color: hov ? HOST.tagLabel : HOST.sidebarFollow, textDecoration: hov ? 'underline' : 'none', minHeight: 44, marginTop: -15, cursor: busy ? 'default' : 'pointer' }}>
      {on ? 'Following' : 'Follow'}
    </button>
  );
}
function Sidebar({ avatarUrl, avatarHref, follow }) {
  const pic = avatarUrl
    ? <img src={avatarUrl} alt="" style={{ display: 'block', width: HOST.avatar, height: HOST.avatar, outline: `1px solid ${HOST.artOutline}`, outlineOffset: -1 }} />
    : <span aria-hidden="true" style={{ display: 'block', width: HOST.avatar, height: HOST.avatar, background: HOST.rule }}></span>;
  return (
    <div style={{ width: HOST.sidebar, flexShrink: 0 }}>
      {avatarHref && avatarUrl ? <a href={avatarHref} target="_blank" rel="noopener noreferrer" aria-hidden="true" tabIndex={-1} style={{ display: 'block', width: HOST.avatar }}>{pic}</a> : pic}
      {follow ? <FollowLink on={follow.on} busy={follow.busy} onToggle={follow.onToggle} /> : null}
    </div>
  );
}
function Story({ title, stamp, footer, avatarUrl, avatarHref, follow, children }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'row', marginBottom: HOST.storyGap, fontFamily: HOST.font }}>
      <Sidebar avatarUrl={avatarUrl} avatarHref={avatarHref} follow={follow} />
      <div style={{ position: 'relative', width: HOST.cardW, flexShrink: 0, boxSizing: 'border-box', background: HOST.card, border: `1px solid ${accent().ochre}`, borderLeft: `3px solid ${accent().ochre}` }}>
        <span aria-hidden="true" style={{ position: 'absolute', top: -1, left: -(HOST.tailW + 3), width: 0, height: 0, borderStyle: 'solid', borderWidth: `0 0 ${HOST.tailH}px ${HOST.tailW}px`, borderColor: `transparent transparent ${accent().ochre} transparent` }}></span>
        <div style={{ padding: `${HOST.bodyPadY}px ${HOST.cardPad}px`, color: HOST.cardText }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: HOST.titleGap }}>
            <span style={{ font: HOST.story, color: HOST.cardText, minWidth: 0 }}>{title}</span>
            <span style={{ font: HOST.stamp, color: HOST.timestamp, whiteSpace: 'nowrap', flexShrink: 0 }}>{stamp}</span>
          </div>
          {children}
        </div>
        <div style={{ boxSizing: 'border-box', minHeight: HOST.footerH, padding: `${HOST.bodyPadY}px ${HOST.cardPad}px`, background: HOST.tagrow, borderTop: `1px solid ${HOST.rule}`, font: HOST.meta, color: HOST.tagLabel }}>{footer}</div>
      </div>
    </div>
  );
}
/* The host's actions row (`.tralbum-wrapper-collect-controls`): the items in a line with the host's dot between
   them, the body's 10 px above and 25 px below, before the footer. The buttons are 44 px tall around 17 px of
   text, so the row's margins give back the difference and the text keeps the host's rhythm. */
const HIT_OVER = (44 - 17) / 2;
function Actions({ children }) {
  const items = React.Children.toArray(children).filter(Boolean);
  return (
    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', padding: `0 ${HOST.cardPad}px`, margin: `${HOST.bodyPadY - HIT_OVER}px 0 ${HOST.actionsGap - HIT_OVER}px` }}>
      {items.map((c, i) => (
        <React.Fragment key={i}>
          {i ? <span aria-hidden="true" style={{ font: HOST.meta, color: HOST.dot, padding: '0 0.75em' }}>{'\u00b7'}</span> : null}
          {c}
        </React.Fragment>
      ))}
    </div>
  );
}
/* One item of the host's actions row (`.collect-item li a`, 14 px 700): buy now and wishlist in the host's blue,
   as Bandcamp's own; `ours` (Not for me) in ink with the accent's underline, the way Queue sits in that row on
   Bandcamp's cards. 44 px tall around 17 px of text; `blocked` and `busy` through aria, never `disabled`. */
function HostAction({ children, onClick, blocked = false, busy = false, pressed, ours = false, icon }) {
  const [hov, setHov] = React.useState(false);
  return (
    <button type="button" onClick={() => { if (!blocked) onClick?.(); }} onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      aria-pressed={pressed === undefined ? undefined : String(!!pressed)} aria-busy={busy ? 'true' : undefined} aria-disabled={blocked ? 'true' : undefined}
      style={{ ...RESET, font: HOST.action, color: ours ? BP.ink : HOST.link, display: 'inline-flex', alignItems: 'center', gap: 4, minHeight: 44, whiteSpace: 'nowrap', cursor: blocked ? 'default' : 'pointer',
        textDecoration: ours || (hov && !blocked) ? 'underline' : 'none', textDecorationColor: ours ? accent().ochre : HOST.link, textUnderlineOffset: 3, opacity: blocked && !busy ? 0.6 : 1 }}>
      {icon}{children}
    </button>
  );
}
/* More like this (2026-11-17): ours in the row, as Not for me; a link to the person's feed, opening a Like this list for the card.
   027: the caller writes the list's record before the click navigates, so it hears the press on pointerdown and on Enter's keydown. */
function MoreLikeLink({ href, title, onPress }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={title ? `More like ${title}` : undefined}
      onPointerDown={() => onPress?.()} onKeyDown={(e) => { if (e.key === 'Enter') onPress?.(); }}
      style={{ font: HOST.action, color: BP.ink, display: 'inline-flex', alignItems: 'center', minHeight: 44, whiteSpace: 'nowrap', textDecoration: 'underline', textDecorationColor: accent().ochre, textUnderlineOffset: 3 }}>More like this</a>
  );
}
/* Buy now is Bandcamp's own: the host's link to the item's page, in the row's type and blue (the person, 2026-09-10 night:
   "don't take over buy now"); nothing until the page is known. */
function BuyNowLink({ href }) {
  const [hov, setHov] = React.useState(false);
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ font: HOST.action, color: HOST.link, display: 'inline-flex', alignItems: 'center', minHeight: 44, whiteSpace: 'nowrap', textDecoration: hov ? 'underline' : 'none' }}>buy now</a>
  );
}
/* A track recommendation's own cart control, ours, in the row where its track list would have been: "Add track $2",
   then "Adding…", "In cart"; "You own this" in 400 as the host's `.purchased-msg-text`; nothing for one the web does not sell. */
function TrackAdd({ price, currency, state = 'idle', askPrice = false, onAdd }) {
  const [amount, setAmount] = React.useState(null);
  if (state === 'unpurchasable' || state === 'preorder' || price === undefined) return null;
  if (state === 'owned') return <span style={{ font: HOST.meta, color: HOST.cardText, minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>You own this</span>;
  if (amount !== null) return <PricePicker amount={amount} min={price} currency={currency} onChange={setAmount} onCancel={() => setAmount(null)} onConfirm={() => { const a = amount; setAmount(null); onAdd?.(a); }} />;
  return <HostAction ours onClick={() => { if (askPrice) setAmount(price); else onAdd?.(); }} blocked={state !== 'idle'} busy={state === 'pending'}>{state === 'incart' ? 'In cart' : state === 'pending' ? 'Adding…' : `Add track ${fmtPrice(price, currency)}`}</HostAction>;
}
/* The play control as the feed's (tweak 2026-10-14, the person: "the recs play similar to the feed"): at rest Bandcamp's own square,
   black at 75 % with the white triangle, 50 px and 8 px in from the art's bottom left; while the card is in the player the feed's
   cover on the same square, our ink on light ochre, the pause bars while it plays and the triangle while paused. Ochre, not the
   recommendations' accent: the playing state is the player's, the same on every surface. */
function PlayOnArt({ playing, paused, onPlay }) {
  const [hov, setHov] = React.useState(false);
  const inPlayer = playing || paused;
  const ink = inPlayer ? BP.ink : HOST.playGlyph;
  return (
    <button type="button" onClick={onPlay} aria-label={playing ? 'Pause' : 'Play'} aria-pressed={String(!!playing)}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ ...RESET, position: 'absolute', left: HOST.playInset, bottom: HOST.playInset, width: HOST.play, minHeight: HOST.play, display: 'flex', alignItems: 'center', justifyContent: 'center', background: inPlayer ? BP.ochreLight : HOST.playBg, color: ink, boxShadow: hov ? `inset 0 0 0 2px ${ink}` : 'none' }}>
      <CoverGlyph playing={playing} />
    </button>
  );
}
/* The extras keep only the tracks here: the host's artist line sits above them and the release add is the actions
   row's buy now, so the artist link is left out and the cart row takes one of its documented no-row states. */
const NO_CART = 'unpurchasable';

/* A recommended release, laid out exactly as Bandcamp's own story card: the story line "Fans like you bought this."
   (on a Like this list "Fans of <the seed> also bought this.": the list is about the seed, not the person)
   with the stamp, the 300 px art with the play control at the host's spot, the item title and artist under it in
   the host's type, "supported by" on the right with our note (count and reason) and the first supporters' thumbs,
   the host's actions row (buy now, the heart and wishlist, Not for me), the track list under the art where the
   host's tracklist goes once the release lands, and the tags in the footer as the host draws them. */
export function RecCard({ title, artist, artUrl, itemUrl, artistUrl, avatarUrl, follow, reason, supporters, thumbs, tags, track, askPrice = false, playing = false, paused = false, heard = false, wishlisted = false, wishlistBusy = false, extras, footer, story = 'fans', seedTitle, likeHref, onLikePress, onPlay, onWishlist, onNotForMe, onMarkHeard }) {
  /* 010: the story line follows the source. A card only tags back draws no supporters note and no thumbs: no fan is counted. */
  const taste = story === 'taste';
  const titleNode = <div style={{ font: HOST.item, color: HOST.cardText, marginBottom: 2 }}>{title}</div>;
  /* The footer as the host's: "tags: " and the tag links in the host's blue; the given line until the tags are known. */
  const line = tags && tags.length
    ? <div style={{ font: HOST.meta, color: HOST.tagLabel }}>tags: {tags.map((t, i) => <React.Fragment key={t.url}>{i ? ', ' : ''}<a href={t.url} target="_blank" rel="noopener noreferrer" style={{ color: HOST.link, textDecoration: 'none' }}>{t.name}</a></React.Fragment>)}</div>
    : (footer ?? (supporters != null && !taste ? `recommended · ${n(supporters)} ${supporters === 1 ? 'supporter' : 'supporters'}` : 'recommended'));
  return (
    <Story title={taste ? <span style={{ fontWeight: 700, color: HOST.title }}>Close to what you buy.</span>
      /* 027 slice C: a Nearby albums card. The model is built from purchases, so the line says company, never sound. */
      : story === 'near' && seedTitle ? <React.Fragment><span style={{ fontWeight: 700, color: HOST.title }}>Bought in the same company as {seedTitle}</span>.</React.Fragment>
      : <React.Fragment><span style={{ fontWeight: 700, color: HOST.title }}>{seedTitle ? `Fans of ${seedTitle}` : 'Fans like you'}</span>{seedTitle ? ' also bought this.' : ' bought this.'}</React.Fragment>} stamp="recommended" footer={line} avatarUrl={avatarUrl} avatarHref={itemUrl} follow={follow}>
      <div style={{ display: 'flex', alignItems: 'flex-start' }}>
        <div style={{ width: HOST.art, flexShrink: 0 }}>
          <div style={{ position: 'relative', width: HOST.art, height: HOST.art, marginBottom: HOST.artGap, background: BP.rule, outline: `1px solid ${HOST.artOutline}`, outlineOffset: -1 }}>
            {artUrl ? <img src={artUrl} alt="" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
            <PlayOnArt playing={playing} paused={paused} onPlay={onPlay} />
            {/* The art's top row as on every card surface: the feed's playing chip first while the card is in the player
                (tweak 2026-10-14), then the heard chip (011). */}
            {playing || paused || heard || onMarkHeard ? (
              <div style={{ position: 'absolute', top: 0, left: 0, display: 'flex', alignItems: 'flex-start', pointerEvents: 'none' }}>
                {playing || paused ? <NowPlaying playing={playing} inline /> : null}
                <HeardChip inline heard={heard} onMark={onMarkHeard} />
              </div>
            ) : null}
          </div>
          <div style={{ width: HOST.art }}>
            {itemUrl ? <a href={itemUrl} target="_blank" rel="noopener noreferrer" style={{ color: HOST.cardText, textDecoration: 'none' }}>{titleNode}</a> : titleNode}
            {/* The artist line links to the band's page when known, as the host's item link does: the host's colour, no underline (2026-09-10 night). */}
            <div style={{ font: HOST.meta, color: HOST.cardText, marginBottom: HOST.titleGap }}>{artist ? (artistUrl ? <a href={artistUrl} target="_blank" rel="noopener noreferrer" style={{ color: HOST.cardText, textDecoration: 'none' }}>by {artist}</a> : `by ${artist}`) : ''}</div>
            {extras ? <WishlistExtras {...extras} listHeight="none" askPrice={askPrice} artist={undefined} artistUrl={undefined} label={undefined} cartState={NO_CART} /> : null}
          </div>
        </div>
        {/* Supported by, as the host's `.collected-by`: the header, our note (the mark, the count, the reason) where
            Bandpass draws it on Bandcamp's own cards, the first thumbs at 28 px in the host's rhythm, and more... to the item. */}
        <div style={{ marginLeft: HOST.colGap, minWidth: 0, flexGrow: 1 }}>
          {/* The host's header labels buyers; a card only tags back has none to label (UX review 2026-09-14). */}
          {taste ? null : <div style={{ font: HOST.deetsHeader, color: HOST.tagLabel }}>supported by</div>}
          <div style={{ font: HOST.meta, color: HOST.cardText, marginTop: HOST.titleGap }}>
            <SupportersNote supporters={taste ? undefined : supporters} reason={reason} />
            {thumbs && thumbs.length && !taste ? (
              <div style={{ marginLeft: -5, fontSize: 0 }}>
                {thumbs.map((t, i) => (
                  <a key={`${t.href ?? ''}#${i}`} href={t.href ?? undefined} target={t.href ? '_blank' : undefined} rel="noopener noreferrer" aria-label={t.name || 'A fan'}
                    style={{ display: 'inline-block', width: HOST.thumb, height: HOST.thumb, margin: '0 3px 6px 3px', verticalAlign: 'top' }}>
                    {t.url ? <img src={t.url} alt="" style={{ display: 'block', width: HOST.thumb, height: HOST.thumb, outline: `1px solid ${HOST.artOutline}`, outlineOffset: -1 }} />
                      : <span aria-hidden="true" style={{ display: 'block', width: HOST.thumb, height: HOST.thumb, background: BP.rule }}></span>}
                  </a>
                ))}
                {itemUrl ? <a href={itemUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'block', margin: '2px 0 0 3px', font: HOST.meta, color: HOST.link, textDecoration: 'none' }}>more...</a> : null}
              </div>
            ) : null}
          </div>
        </div>
      </div>
      <div style={{ margin: `0 ${-HOST.cardPad}px ${-HOST.bodyPadY}px` }}>
        <Actions>
          <BuyNowLink href={itemUrl} />
          {track ? <TrackAdd price={track.price} currency={track.currency} state={track.state} askPrice={askPrice} onAdd={track.onAdd} /> : null}
          <HostAction onClick={() => onWishlist?.(!wishlisted)} pressed={wishlisted} busy={wishlistBusy} blocked={wishlistBusy} icon={<IconHeart size={14} filled={wishlisted} />}>{wishlisted ? 'in wishlist' : 'wishlist'}</HostAction>
          <HostAction onClick={onNotForMe} ours>Not for me</HostAction>
          {likeHref ? <MoreLikeLink href={likeHref} title={title} onPress={onLikePress} /> : null}
        </Actions>
      </div>
    </Story>
  );
}

/* 027 AC-10: the links to the last Like this requests, in the content column where the empty line stands, in the column's own
   frame. A head, "Recent: 12 · Clear" (after the press "Cleared · Undo", in place, for as long as the caller offers it), then a row
   a request: the seed's title and artist as the server's answer named them, and when, in the kit's own form. A row is a link that
   opens that list in a new tab, as More like this does; 44 px tall by `min-height`. Nothing is kept of a result: opening one asks again.
   With no row and nothing to undo it draws nothing. */
function RecentRow({ it, now }) {
  const [hov, setHov] = React.useState(false);
  return (
    <a href={it.href} target="_blank" rel="noopener noreferrer" onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44, boxSizing: 'border-box', borderTop: RULE(), textDecoration: 'none', background: hov ? accent().passbandSoft : 'transparent' }}>
      <span style={{ ...text(500, 13, BP.ink, 1.3), ...clip }}>{it.title}</span>
      {it.artist ? <span style={{ ...text(400, 13, BP.muted, 1.3), ...clip }}>{it.artist}</span> : null}
      <span style={{ ...text(400, 12, BP.muted, 1.3), marginLeft: 'auto', whiteSpace: 'nowrap', flexShrink: 0 }}>{ago(it.at, now)}</span>
    </a>
  );
}
export function LikeRecents({ items = [], now, onClear, undo }) {
  if (!items.length && !undo) return null;
  return (
    <div role="group" aria-label="Recent lists" style={{ marginLeft: HOST.sidebar, width: HOST.cardW, boxSizing: 'border-box', background: HOST.card, border: `1px solid ${accent().ochre}`, borderLeft: `3px solid ${accent().ochre}`, padding: `0 ${HOST.cardPad}px`, fontFamily: BP.ui }}>
      <div style={{ ...text(400, 12, BP.muted), display: 'flex', alignItems: 'center', gap: 6, minHeight: 44 }}>
        <span>{undo ? 'Cleared ·' : `Recent: ${n(items.length)} ·`}</span>
        {undo ? <Action onClick={undo.onUndo}>Undo</Action> : <Action onClick={onClear}>Clear</Action>}
      </div>
      {items.map((it) => <RecentRow key={it.id} it={it} now={now} />)}
    </div>
  );
}

/* The recommendations feed in place of Bandcamp's story list: the cards one under another in the
   host's own rhythm, nothing above them (what the list was built from lives in the rail), the undo
   line when a card was just removed, twenty at a time; the sentinel at the end asks for the next
   page as it comes into view. */
export function RecommendFeed({ cards = [], more = false, loading = false, empty, recents, onMore, width = 645, accent: accentProp }) {
  setAccent(accentProp ?? null);
  const sentinel = React.useRef(null);
  React.useEffect(() => { onMore?.(sentinel.current); }, [onMore]);
  return (
    <section aria-label="Recommendations" style={{ width, boxSizing: 'border-box', paddingTop: HOST.storyGap, fontFamily: HOST.font }}>
      {/* 027: the Like this tab with no list chosen shows its links here; with none to show, the column's own line. */}
      {recents && (recents.items?.length || recents.undo) ? <LikeRecents {...recents} /> : empty ? (
        <div style={{ marginLeft: HOST.sidebar, width: HOST.cardW, boxSizing: 'border-box', background: HOST.card, border: `1px solid ${accent().ochre}`, borderLeft: `3px solid ${accent().ochre}`, padding: `${HOST.bodyPadY}px ${HOST.cardPad}px`, ...text(400, 13, BP.ink, 1.45), display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontFamily: BP.ui }}>
          <span>{empty.text}</span>
          {empty.action ? <Action onClick={empty.action.onPress}>{empty.action.label}</Action> : null}
        </div>
      ) : cards.map((c) => <RecCard key={c.id} {...c} />)}
      <div ref={sentinel} data-bandpass-slot="more" style={{ minHeight: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: BP.ui }}>
        <span style={text(400, 12, BP.muted, 1.3)}>{loading ? 'Loading more' : more ? '' : cards.length ? "That's all Bandpass can rank for now" : ''}</span>
      </div>
    </section>
  );
}

/* 023: the For you tab's own lines in the rail: when and where the list was built, the line that says it is being
   read or why it could not be (a failure in ink, as Like this draws one), and Hidden with Clear. Nothing else: the list
   is the server's, so there is no source or knob to set. Refresh list is the rail's footer action (the caller's
   `applyLabel`). With nothing to say the block is not drawn, so no empty ruled strip sits above the filters. */
export function RecsControls({ state = 'idle', hiddenCount = 0, built, newer, failedReason, onClearHidden }) {
  const status = state === 'generating' ? 'Reading the list…' : state === 'failed' ? (failedReason || 'Could not read the list. Try again') : null;
  if (!built && !newer && !status && !hiddenCount) return null;
  return (
    <div role="group" aria-label="For you" data-bandpass-row="recs-controls" style={{ padding: '4px 11px 8px', borderBottom: RULE(), fontFamily: BP.ui }}>
      {built ? <div style={{ ...text(400, 12, BP.ink, 1.4), padding: '6px 0 2px' }}>{built.line}</div> : null}
      {/* 023 tweak (2026-12-03): the server has a newer list than the one drawn; Refresh list, filled in the footer, reads it. */}
      {newer ? <div style={{ ...text(400, 12, BP.ink, 1.4), padding: built ? '0 0 2px' : '6px 0 2px' }}>{newer}</div> : null}
      {status ? <div style={text(400, 12, state === 'failed' ? BP.ink : BP.muted)}>{status}</div> : null}
      {hiddenCount ? (
        <div style={{ ...text(400, 12, BP.muted), display: 'flex', alignItems: 'center', gap: 6 }}>
          <span>Hidden: {n(hiddenCount)} ·</span>
          <Action onClick={onClearHidden}>Clear</Action>
        </div>
      ) : null}
    </div>
  );
}

/* 019 Like this: the tab's one field, the status line under it and the hidden row. Keys, input and pastes stop at the
   React root, so bubble-phase listeners on the page never see them; a capture-phase listener still can, and nothing in
   the DOM prevents that. Our own document shortcuts read the focus through the closed root (`ownShadow`). Escape clears
   the draft; Enter on an empty field does nothing. A failure (`tone: 'error'`) is drawn in ink, progress in the muted grey.
   Find similar is the rail's footer. 027: the status line has no button of its own; a failure's Try again is drawn in the
   column, where the list would be (RecommendFeed's `empty.action`). */
/* 027 slice C (AC-16, AC-22): Similar by, under the field: the tab's two engines as chips in its accent, so they do not read as more
   orders. One tab stop, the chosen chip; the arrows, Home and End move the focus and choose nothing (a press asks the server again).
   `blocked`: aria-disabled, a press ignored, the focus kept. One muted line under it, which describes it. */
function EngineGroup({ engines, engine, onEngine, group }) {
  const blocked = Boolean(group?.blocked);
  const onKey = (i) => (e) => {
    const n = engines.length; const to = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault(); e.currentTarget.parentElement?.children[to]?.focus();
  };
  return (
    <div style={{ paddingTop: 10 }}>
      <span id="bp-engine-head" style={{ ...micro, display: 'block', color: BP.muted, paddingBottom: 6 }}>Similar by</span>
      <div role="radiogroup" aria-labelledby="bp-engine-head" aria-describedby={group?.line ? 'bp-engine-line' : undefined} style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
        {engines.map((x, i) => {
          const on = x.id === engine;
          return <button key={x.id} type="button" role="radio" aria-checked={on} aria-disabled={blocked ? 'true' : undefined} tabIndex={on ? 0 : -1} onKeyDown={onKey(i)}
            onClick={blocked ? undefined : () => onEngine?.(x.id)}
            style={{ font: `500 12px/1 ${BP.ui}`, minHeight: 44, padding: '0 10px', cursor: blocked ? 'default' : 'pointer', whiteSpace: 'nowrap', background: on ? accent().ochreLight : accent().ground, border: `1px solid ${on ? accent().ochre : accent().hairline}`, color: on || !blocked ? BP.ink : BP.muted }}>{x.label}</button>;
        })}
      </div>
      {group?.line ? <div id="bp-engine-line" style={{ ...text(400, 12, BP.muted), paddingTop: 6 }}>{group.line}</div> : null}
    </div>
  );
}

export function LikeControls({ draft = '', onDraft, onSubmit, status, tone, note, hiddenCount = 0, onClearHidden, engines, engine, onEngine, engineGroup }) {
  const stop = (e) => e.nativeEvent?.stopPropagation?.();
  const onKey = (e) => {
    stop(e);
    if (e.key === 'Enter') { e.preventDefault(); if (draft.trim()) onSubmit?.(); }
    else if (e.key === 'Escape') { e.preventDefault(); onDraft?.(''); }
  };
  return (
    <div role="group" aria-label="Find music like a link" data-bandpass-row="like-controls" style={{ padding: '10px 11px 8px', borderBottom: RULE(), fontFamily: BP.ui }}>
      <label style={{ display: 'block' }}>
        <span style={{ ...micro, display: 'block', color: BP.muted, paddingBottom: 6 }}>Paste a Bandcamp link</span>
        <input type="text" inputMode="url" autoComplete="off" spellCheck={false} maxLength={400} value={draft}
          onChange={(e) => { stop(e); onDraft?.(e.currentTarget.value); }} onKeyDown={onKey} onKeyUp={stop} onPaste={stop} onBeforeInput={stop} onDrop={stop}
          style={{ boxSizing: 'border-box', width: '100%', minHeight: 44, padding: '0 10px', ...text(400, 13, BP.ink, 1.3), background: accent().ground, border: `1px solid ${accent().ochre}`, borderRadius: 0 }} />
      </label>
      {engines?.length ? <EngineGroup engines={engines} engine={engine} onEngine={onEngine} group={engineGroup} /> : null}
      {note ? <div style={{ ...text(400, 12, BP.muted), paddingTop: 6 }}>{note}</div> : null}
      {status ? <div style={{ ...text(400, 12, tone === 'error' ? BP.ink : BP.muted), paddingTop: 6 }}>{status}</div> : null}
      {hiddenCount ? (
        <div style={{ ...text(400, 12, BP.muted), display: 'flex', alignItems: 'center', gap: 6, paddingTop: 4 }}>
          <span>Hidden: {n(hiddenCount)} ·</span>
          <Action onClick={onClearHidden}>Clear</Action>
        </div>
      ) : null}
    </div>
  );
}

export function Recommend() { return null; }
