import { BP, HOST, micro, accent, setAccent, fmtPrice } from '../theme.js';
import { IconPlay, IconPause, IconHeart, IconCart, IconAlbum, IconOwned } from '../Glyphs/Glyphs.jsx';
import { WishlistExtras } from '../WishlistExtras/WishlistExtras.jsx';
import { SupportersNote, HeardChip, NowPlaying, CoverGlyph } from '../FeedMarks/FeedMarks.jsx';
import { PricePicker } from '../PricePicker/PricePicker.jsx';

/* 009 Recommendations (2026-09-10 rework): the recommendations feed that replaces Bandcamp's
   stories while its tab is active, its release and person cards, and the controls in the rail. Everything inline from the tokens, no class names, no
   stylesheet, so the host's CSS (and Bandcamp Enhancement Suite's) cannot reach in.
   Ochre carries no text anywhere here (AC-15): it is the block's one top edge, the mark,
   the underline under an action, and the fill behind ink on the filled controls. */

const RULE = () => `1px solid ${accent().ruleOchre}`;
const RESET = { appearance: 'none', font: 'inherit', color: 'inherit', background: 'transparent', border: 0, margin: 0, padding: 0, textAlign: 'left', boxSizing: 'border-box', cursor: 'pointer' };
/* The accessible fill: ink on ochreLight clears 4.5:1, ink or white on ochre does not. */
const FILL = () => ({ background: accent().ochreLight, color: BP.ink });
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
   for a person, whose photo the graph never keeps; never the mark, since the work is theirs), and under it the host's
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
/* More like this (2026-11-17): ours in the row, as Not for me; a link to the person's feed with Like this seeded by the card. */
function MoreLikeLink({ href, title }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={title ? `More like ${title}` : undefined}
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
export function RecCard({ title, artist, artUrl, itemUrl, artistUrl, avatarUrl, follow, reason, supporters, thumbs, tags, track, askPrice = false, playing = false, paused = false, heard = false, wishlisted = false, wishlistBusy = false, extras, footer, story = 'fans', seedTitle, likeHref, onPlay, onWishlist, onNotForMe, onMarkHeard }) {
  /* 010: the story line follows the source. A card only tags back draws no supporters note and no thumbs: no fan is counted. */
  const taste = story === 'taste';
  const titleNode = <div style={{ font: HOST.item, color: HOST.cardText, marginBottom: 2 }}>{title}</div>;
  /* The footer as the host's: "tags: " and the tag links in the host's blue; the given line until the tags are known. */
  const line = tags && tags.length
    ? <div style={{ font: HOST.meta, color: HOST.tagLabel }}>tags: {tags.map((t, i) => <React.Fragment key={t.url}>{i ? ', ' : ''}<a href={t.url} target="_blank" rel="noopener noreferrer" style={{ color: HOST.link, textDecoration: 'none' }}>{t.name}</a></React.Fragment>)}</div>
    : (footer ?? (supporters != null && !taste ? `recommended · ${n(supporters)} ${supporters === 1 ? 'supporter' : 'supporters'}` : 'recommended'));
  return (
    <Story title={taste ? <span style={{ fontWeight: 700, color: HOST.title }}>Close to what you buy.</span> : <React.Fragment><span style={{ fontWeight: 700, color: HOST.title }}>{seedTitle ? `Fans of ${seedTitle}` : 'Fans like you'}</span>{seedTitle ? ' also bought this.' : ' bought this.'}</React.Fragment>} stamp="recommended" footer={line} avatarUrl={avatarUrl} avatarHref={itemUrl} follow={follow}>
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
          {likeHref ? <MoreLikeLink href={likeHref} title={title} /> : null}
        </Actions>
      </div>
    </Story>
  );
}

/* One of a person's purchases as a row (2026-09-15 evening): the number, the title, the album glyph after it so the titles
   align, the artist, then the row's own heart, the owned mark's slot and the cart in the wishlist card's compact rhythm. The row plays; the two icons
   are siblings, never nested. */
const ROW_H = 28;
function PurchaseRow({ it, i, onPlay, onWishlist, onCart }) {
  const [h, setH] = React.useState(false);
  const [hw, setHw] = React.useState(false);
  const [hc, setHc] = React.useState(false);
  const wishOn = Boolean(it.wishlisted);
  const cart = it.cartState ?? 'idle';
  // The list shows ten rows: the playing one scrolls into view within it, so play past the tenth is never out of sight (the person, 2026-10-07).
  const rowRef = React.useRef(null);
  React.useEffect(() => { if (it.playing) rowRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [it.playing]);
  /* The icon slots take the row's full 44 px width, the smallest targets in the product (UX review 2026-09-15); the glyphs in the
     card's own text ink, the hover in the accent's passband as everywhere Bandpass draws a control. */
  const icon = (hov, on) => ({ ...RESET, width: 44, minHeight: ROW_H, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: on ? BP.ink : HOST.cardText, background: hov ? accent().passbandSoft : 'transparent' });
  const name = `Play ${it.title}${it.artist ? ` by ${it.artist}` : ''}${it.album ? ', album' : ''}`;
  return (
    <div onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)} style={{ display: 'flex', alignItems: 'center', background: it.playing ? accent().passband : (h ? HOST.tagrow : 'transparent') }}>
      <button type="button" ref={rowRef} onClick={onPlay} aria-label={name} aria-current={it.playing ? 'true' : undefined}
        style={{ ...RESET, flexGrow: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6, minHeight: ROW_H, padding: '2px 0', color: it.playing ? HOST.title : HOST.cardText, fontWeight: it.playing ? 700 : 400 }}>
        <span style={{ width: 18, flexShrink: 0, color: HOST.tagLabel, fontVariantNumeric: 'tabular-nums' }}>{i + 1}.</span>
        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {it.title}
          {it.album ? <span style={{ display: 'inline-flex', verticalAlign: -1, marginLeft: 5, color: HOST.tagLabel }}><IconAlbum size={12} /></span> : null}
          {it.artist ? <span style={{ color: HOST.cardText }}> by {it.artist}</span> : null}
        </span>
      </button>
      <button type="button" onClick={() => { if (!it.wishlistBusy) onWishlist?.(!wishOn); }} aria-label={wishOn ? `${it.title} is in your wishlist` : `Add ${it.title} to your wishlist`} aria-pressed={String(wishOn)} aria-busy={it.wishlistBusy ? 'true' : undefined}
        onMouseEnter={() => setHw(true)} onMouseLeave={() => setHw(false)} style={{ ...icon(hw, wishOn), opacity: it.wishlistBusy ? 0.5 : 1 }}>
        <IconHeart size={14} filled={wishOn} />
      </button>
      {/* The owned mark in a slot of its own, right of the heart (the person, 2026-09-15 night); the slot stays so the carts align. */}
      <span style={{ width: 20, minHeight: ROW_H, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: BP.ink }}>{it.owned ? <IconOwned size={12} /> : null}</span>
      {/* The cart stays on an owned or unpurchasable item so the rows look alike, disabled (the person, 2026-09-15 night). */}
      <button type="button" onClick={() => { if (cart === 'idle') onCart?.(); }} aria-label={cart === 'incart' ? `${it.title} is in your cart` : cart === 'unavailable' ? `${it.title} can't be added to cart` : `Add ${it.title} to cart`} aria-pressed={cart === 'incart' ? 'true' : undefined} aria-busy={cart === 'pending' ? 'true' : undefined} aria-disabled={cart === 'unavailable' ? 'true' : undefined}
        onMouseEnter={() => setHc(true)} onMouseLeave={() => setHc(false)} style={{ ...icon(hc && cart !== 'unavailable', cart === 'incart'), opacity: cart === 'pending' ? 0.5 : cart === 'unavailable' ? 0.35 : 1, cursor: cart === 'unavailable' ? 'default' : 'pointer' }}>
        <IconCart size={14} filled={cart === 'incart'} />
      </button>
    </div>
  );
}

/* A recommended person in the same frame: the story line "<slug> buys what you buy." with the slug as a link,
   the body's lines (what they own of yours, what you don't), Play (their known purchases as a run) beside them,
   their purchases as rows, Follow and Not for me in the actions row, and the footer. The id is never in the copy or an attribute (AC-18). */
export function FanCard({ url, label, avatarUrl, sharedLine, unownedLine, count, playing = false, following = false, followBusy = false, followError, footer, items = [], canMore = false, moreBusy = false, pricing, onPlay, onPlayItem, onWishlistItem, onCartItem, onMore, onFollow, onNotForMe }) {
  const [hov, setHov] = React.useState(false);
  const name = url ? <a href={url} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 700, color: HOST.title, textDecoration: 'none' }}>{label}</a> : <span style={{ fontWeight: 700, color: HOST.title }}>{label}</span>;
  return (
    <Story title={<React.Fragment>{name} buys what you buy.</React.Fragment>} stamp="fan to follow" footer={footer ?? 'recommended'} avatarUrl={avatarUrl} avatarHref={url}>
      <div style={{ display: 'flex', gap: HOST.cardPad, alignItems: 'flex-start' }}>
        <button type="button" onClick={() => { if (count) onPlay?.(); }} aria-label={playing ? 'Pause' : 'Play'} aria-pressed={String(!!playing)} aria-disabled={count ? undefined : 'true'}
          onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
          style={{ ...RESET, width: HOST.play, minHeight: HOST.play, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', ...FILL(), opacity: count ? 1 : 0.5, boxShadow: hov && count ? `inset 0 0 0 2px ${BP.ink}` : 'none' }}>
          {playing ? <IconPause size={18} /> : <IconPlay size={18} />}
        </button>
        <div style={{ minWidth: 0, flexGrow: 1, font: HOST.meta, color: HOST.cardText, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div>{sharedLine}</div>
          {unownedLine ? <div>{unownedLine}</div> : null}
          {!count && !items.length ? <div>Nothing to play yet</div> : null}
          {followError ? <div style={{ ...text(400, 12, BP.ink, 1.4) }}>{followError}</div> : null}
        </div>
      </div>
      {/* Their recent purchases as rows (2026-09-15): ten rows tall, the rest by scroll; a press plays the run from that item;
          the last row asks for twenty more. The price picker, when the person asks for a price, sits under the row it is for. */}
      {items.length ? (
        <div role="group" aria-label="Their purchases" style={{ marginTop: HOST.titleGap, maxHeight: ROW_H * 10, overflowY: 'auto', font: HOST.meta, color: HOST.cardText }}>
          {items.map((it, i) => (
            <React.Fragment key={it.id}>
              <PurchaseRow it={it} i={i} onPlay={() => onPlayItem?.(i)} onWishlist={(on) => onWishlistItem?.(i, on)} onCart={() => onCartItem?.(i)} />
              {pricing && pricing.index === i ? <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '4px 0' }}><PricePicker amount={pricing.amount} min={pricing.min} currency={pricing.currency} label={it.title} onChange={pricing.onChange} onCancel={pricing.onCancel} onConfirm={pricing.onConfirm} /></div> : null}
            </React.Fragment>
          ))}
          {canMore ? <HostAction ours onClick={onMore} busy={moreBusy} blocked={moreBusy}>{moreBusy ? 'Loading…' : 'Load 20 more'}</HostAction> : null}
        </div>
      ) : null}
      <div style={{ margin: `0 ${-HOST.cardPad}px ${-HOST.bodyPadY}px` }}>
        <Actions>
          <HostAction onClick={() => onFollow?.(!following)} pressed={following} busy={followBusy} blocked={followBusy}>{followBusy ? 'Following…' : following ? 'Following' : 'Follow'}</HostAction>
          <HostAction onClick={onNotForMe} ours>Not for me</HostAction>
        </Actions>
      </div>
    </Story>
  );
}

/* The recommendations feed in place of Bandcamp's story list: the cards one under another in the
   host's own rhythm, nothing above them (what the list was built from lives in the rail), the undo
   line when a card was just removed, twenty at a time; the sentinel at the end asks for the next
   page as it comes into view. */
export function RecommendFeed({ cards = [], more = false, loading = false, empty, onMore, width = 645, accent: accentProp }) {
  setAccent(accentProp ?? null);
  const sentinel = React.useRef(null);
  React.useEffect(() => { onMore?.(sentinel.current); }, [onMore]);
  return (
    <section aria-label="Recommendations" style={{ width, boxSizing: 'border-box', paddingTop: HOST.storyGap, fontFamily: HOST.font }}>
      {empty ? (
        <div style={{ marginLeft: HOST.sidebar, width: HOST.cardW, boxSizing: 'border-box', background: HOST.card, border: `1px solid ${accent().ochre}`, borderLeft: `3px solid ${accent().ochre}`, padding: `${HOST.bodyPadY}px ${HOST.cardPad}px`, ...text(400, 13, BP.ink, 1.45), display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', fontFamily: BP.ui }}>
          <span>{empty.text}</span>
          {empty.action ? <Action onClick={empty.action.onPress}>{empty.action.label}</Action> : null}
        </div>
      ) : cards.map((c) => (c.kind === 'fan' ? <FanCard key={`f${c.id}`} {...c} /> : <RecCard key={c.id} {...c} />))}
      <div ref={sentinel} data-bandpass-slot="more" style={{ minHeight: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: BP.ui }}>
        <span style={text(400, 12, BP.muted, 1.3)}>{loading ? 'Loading more' : more ? '' : cards.length ? "That's all Bandpass can rank for now" : ''}</span>
      </div>
    </section>
  );
}

function Seg({ children, on, onClick, innerRef }) {
  const [hov, setHov] = React.useState(false);
  return (
    <button type="button" role="radio" aria-checked={String(!!on)} onClick={onClick} ref={innerRef}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ ...RESET, flex: '1 1 0', minHeight: 44, padding: '0 6px', ...text(on ? 500 : 400, 12, BP.ink, 1.2), textAlign: 'center', ...(on ? FILL() : { background: 'transparent' }), boxShadow: hov ? `inset 0 0 0 2px ${BP.ink}` : `inset 0 0 0 1px ${accent().hairline}` }}>
      {children}
    </button>
  );
}
function Segmented({ label, options, value, onPick, firstRef }) {
  return (
    <div style={{ padding: '6px 0 2px' }}>
      <div style={{ ...micro, color: BP.muted, marginBottom: 4 }}>{label}</div>
      <div role="radiogroup" aria-label={label} style={{ display: 'flex', gap: 4 }}>
        {options.map((o, i) => <Seg key={String(o.value)} on={o.value === value} onClick={() => onPick(o.value)} innerRef={i === 0 ? firstRef : undefined}>{o.label}</Seg>)}
      </div>
    </div>
  );
}
/* 012: three separate sources, no Both (the person's call, 2026-10-14). */
const WHAT = [{ value: 'albums', label: 'Albums' }, { value: 'labels', label: 'Labels' }, { value: 'fans', label: 'Fans' }];
const TASTE = [{ value: 0, label: 'Familiar' }, { value: 1, label: 'Balanced' }, { value: 2, label: 'Adventurous' }];
const SEED = [{ value: 'all', label: 'All' }, { value: '30d', label: 'Last 30 days' }, { value: '90d', label: 'Last 90 days' }];

/* The recommendations tab's controls in the rail: what to build the feed from. Build feed is the
   rail's footer action (the caller's `applyLabel`), so this block carries no button of its own. */
export function RecsControls({ settings, explore, graph, collecting = false, state = 'idle', step, hiddenCount = 0, built, bandsLine, failedReason, onChange, onOpenOptions, onClearHidden, whatOptions = WHAT }) {
  const set = (patch) => onChange?.({ ...settings, ...patch });
  /* `collecting` is the pass's own line ("collecting buyer lists · 312 of 1,916") or false while it rests. */
  /* 010: what the graph holds, every count from one read ("7,975 fans · 1,030 releases · 412 bands · 96 labels"); the pass's own clause on a line of its own under it. */
  const held = graph ? [`${n(graph.fans)} ${graph.fans === 1 ? 'fan' : 'fans'}`, `${n(graph.items)} ${graph.items === 1 ? 'release' : 'releases'}`, graph.bands ? `${n(graph.bands)} ${graph.bands === 1 ? 'band' : 'bands'}` : null, graph.labels ? `${n(graph.labels)} ${graph.labels === 1 ? 'label' : 'labels'}` : null].filter(Boolean).join(' · ') : null;
  const status = held ?? 'Nothing collected yet';
  const phase = typeof collecting === 'string' && collecting ? collecting : collecting ? 'collecting' : null;
  return (
    <div role="group" aria-label="Build the recommendations" data-bandpass-row="recs-controls" style={{ padding: '4px 11px 8px', borderBottom: RULE(), fontFamily: BP.ui }}>
      {built ? (
        <div style={{ padding: '6px 0 4px', borderBottom: RULE(), marginBottom: 2 }}>
          <div style={text(400, 12, BP.ink, 1.4)}>{built.line}</div>
          {built.early ? <div style={text(400, 12, BP.ink, 1.4)}>Early: {n(built.fans)} fans of the {n(built.earlyFans ?? 100)} it needs</div> : null}
        </div>
      ) : null}
      <Segmented label="What" options={whatOptions} value={settings.what} onPick={(v) => set({ what: v })} />
      <Segmented label="Taste" options={TASTE} value={settings.taste} onPick={(v) => set({ taste: v })} />
      <Segmented label="Seed" options={SEED} value={settings.seed} onPick={(v) => set({ seed: v })} />
      <div style={{ ...text(400, 12, BP.muted), display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
        <span>Exploration {explore} ·</span>
        <Action onClick={onOpenOptions}>change</Action>
      </div>
      <div style={text(400, 12, BP.muted)}>{state === 'generating' ? (step ? `Building the feed · ${step}` : 'Building the feed…') : state === 'failed' ? `Could not build. Try again${failedReason ? ` · ${failedReason}` : ''}` : status}</div>
      {phase && state !== 'generating' ? <div style={text(400, 12, BP.muted)}>{phase}</div> : null}
      {bandsLine ? <div style={text(400, 12, BP.muted)}>{bandsLine}</div> : null}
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
   Find similar is the rail's footer. */
export function LikeControls({ draft = '', onDraft, onSubmit, status, tone, action, onActed, note, hiddenCount = 0, onClearHidden }) {
  // 020: the button leaves with its sentence, so a press that was taken tells the rail, which moves focus to its footer action;
  // a press that was refused (`false`) leaves the button, and focus, where they are.
  const press = () => { if (action.onPress?.() !== false) onActed?.(); };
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
      {note ? <div style={{ ...text(400, 12, BP.muted), paddingTop: 6 }}>{note}</div> : null}
      {status ? <div style={{ ...text(400, 12, tone === 'error' ? BP.ink : BP.muted), paddingTop: 6 }}>{status}</div> : null}
      {status && action ? <div><Action tight onClick={press}>{action.label}</Action></div> : null}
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
