import { BP, micro, accent, setAccent } from '../theme.js';
import { IconMark, IconPlay, IconPause } from '../Glyphs/Glyphs.jsx';
import { WishlistExtras } from '../WishlistExtras/WishlistExtras.jsx';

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
  if (m < 60) return `${m} min ago`;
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
      style={{ ...RESET, ...link, fontSize: small ? 11 : 12, display: 'inline-flex', alignItems: 'center', minHeight: 44, whiteSpace: 'nowrap',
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

/* One release. Art square, the play control over it in the filled idiom, the four lines and the
   actions, then `extras` (WishlistExtras) once the release lands. A 1 px edge in the accent says the
   card is Bandpass's, not Bandcamp's: in the recommendations feed every card carries it. */
export function RecCard({ title, artist, artUrl, itemUrl, reason, supporters, playing = false, wishlisted = false, wishlistBusy = false, extras, onPlay, onWishlist, onNotForMe }) {
  const [hov, setHov] = React.useState(false);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, padding: 6, background: playing ? accent().passbandSoft : BP.ground, border: `1px solid ${accent().ochre}`, boxSizing: 'border-box', fontFamily: BP.ui }}>
      <div style={{ position: 'relative', aspectRatio: '1 / 1', background: BP.rule }}>
        {artUrl ? <img src={artUrl} alt="" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
        <button type="button" onClick={onPlay} aria-label={playing ? 'Pause' : 'Play'} aria-pressed={String(!!playing)}
          onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
          style={{ ...RESET, position: 'absolute', left: 0, bottom: 0, width: 44, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', ...FILL(), boxShadow: hov ? `inset 0 0 0 2px ${BP.ink}` : 'none' }}>
          {playing ? <IconPause size={14} /> : <IconPlay size={14} />}
        </button>
      </div>
      <div style={{ ...text(500, 13, BP.ink, 1.3), ...clip, marginTop: 4 }}>{title}</div>
      <div style={{ ...text(400, 12, BP.muted, 1.3), ...clip }}>{artist}</div>
      <div style={text(400, 12, BP.muted, 1.35)}>{reason}</div>
      {supporters != null ? <div style={text(400, 12, BP.muted, 1.3)}>{n(supporters)} supporters</div> : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0 12px', padding: '5px 0' }}>
        <Action tight onClick={() => onWishlist?.(!wishlisted)} pressed={wishlisted} busy={wishlistBusy} blocked={wishlistBusy}>{wishlisted ? 'Wishlisted' : 'Wishlist'}</Action>
        <Action tight onClick={onNotForMe}>Not for me</Action>
        {itemUrl ? <a href={itemUrl} target="_blank" rel="noopener noreferrer" style={{ ...link(), display: 'inline-flex', alignItems: 'center', minHeight: 44, margin: '-5px 0', whiteSpace: 'nowrap' }}>Open on Bandcamp</a> : null}
      </div>
      {extras ? <WishlistExtras {...extras} /> : null}
    </div>
  );
}

/* One person: a smaller card in the same grid. No art; the label (their page slug, or "A fan"),
   the shared and unowned lines, then Play, which queues their known purchases as a run, Follow,
   and Not for me. The id is never in the copy or an attribute (AC-18). */
export function FanCard({ url, label, sharedLine, unownedLine, count, playing = false, following = false, followBusy = false, followError, onPlay, onFollow, onNotForMe }) {
  const [hov, setHov] = React.useState(false);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, padding: 6, background: playing ? accent().passbandSoft : BP.ground, border: `1px solid ${accent().ochre}`, boxSizing: 'border-box', fontFamily: BP.ui }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button type="button" onClick={onPlay} aria-label={playing ? 'Pause' : 'Play'} aria-pressed={String(!!playing)} disabled={!count}
          onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
          style={{ ...RESET, width: 44, minHeight: 44, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', ...FILL(), opacity: count ? 1 : 0.5, boxShadow: hov && count ? `inset 0 0 0 2px ${BP.ink}` : 'none' }}>
          {playing ? <IconPause size={14} /> : <IconPlay size={14} />}
        </button>
        <div style={{ minWidth: 0 }}>
          {url ? <a href={url} target="_blank" rel="noopener noreferrer" style={{ ...link(), ...clip, display: 'block', fontSize: 13 }}>{label}</a> : <span style={{ ...text(500, 13, BP.ink, 1.3), ...clip, display: 'block' }}>{label}</span>}
          <span style={{ ...text(400, 11, BP.muted, 1.3), display: 'block' }}>{count ? `${n(count)} recent ${count === 1 ? 'purchase' : 'purchases'} to play` : 'Nothing to play yet'}</span>
        </div>
      </div>
      <div style={text(400, 12, BP.muted, 1.35)}>{sharedLine}</div>
      {unownedLine ? <div style={text(400, 12, BP.muted, 1.35)}>{unownedLine}</div> : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0 12px', padding: '3px 0 0' }}>
        <Action tight onClick={() => onFollow?.(!following)} pressed={following} busy={followBusy} blocked={followBusy}>{followBusy ? 'Following…' : following ? 'Following' : 'Follow'}</Action>
        <Action tight onClick={onNotForMe}>Not for me</Action>
      </div>
      {followError ? <div style={{ ...text(400, 12, BP.ink, 1.4), paddingTop: 2 }}>{followError}</div> : null}
    </div>
  );
}

/* The recommendations feed: replaces Bandcamp's story list while its tab is active. A short header
   (how the list was built, and the held-out score behind a disclosure), then the cards three to a
   row, twenty at a time; the sentinel at the end asks for the next page as it comes into view. */
export function RecommendFeed({ header, cards = [], more = false, loading = false, empty, undo, onMore, reducedMotion = false, width = 645, accent: accentProp }) {
  setAccent(accentProp ?? null);
  const h = header;
  const extended = h.extendedAt == null ? 'not updated yet' : `updated ${ago(h.extendedAt, h.now)}`;
  const scored = h.score ? `Of ${n(h.score.heldOut)} purchases held back, ${n(h.score.recovered)} came back in the top ${n(h.score.k)}` : 'Not scored yet';
  const early = h.early || h.fans < (h.earlyFans ?? 100);
  const sentinel = React.useRef(null);
  React.useEffect(() => { onMore?.(sentinel.current); }, [onMore]);
  return (
    <section aria-label="Recommendations" style={{ position: 'relative', width, boxSizing: 'border-box', background: BP.ground, border: `1px solid ${accent().hairline}`, borderTop: `3px solid ${accent().ochre}`, padding: '8px 12px 10px', marginBottom: 12, fontFamily: BP.ui }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <span style={{ display: 'inline-flex', paddingTop: 3 }}><IconMark size={14} /></span>
        <div style={{ minWidth: 0, flexGrow: 1 }}>
          <div style={text(400, 13, BP.ink, 1.4)}>Built from {n(h.fans)} fans and {n(h.items)} releases · {extended}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span style={text(400, 12, BP.muted, 1.4)}>{scored}</span>
            <Disclosure summary="How this is scored">
              <p style={{ ...text(400, 12, BP.muted, 1.45), margin: '4px 0 0' }}>Before building the list, a random tenth of your purchases (at most 100) is held back; the walk runs without them, and the score is how many of them it puts in its top 100 anyway. Then the list you see is built with everything.</p>
            </Disclosure>
          </div>
          {early ? <div style={text(400, 12, BP.ink)}>Early: Bandpass has {n(h.fans)} fans of the {n(h.earlyFans ?? 100)} it needs</div> : null}
          <div style={{ ...text(400, 12, BP.muted, 1.4) }}>{h.asked} · {h.generatedLabel}</div>
        </div>
        <div data-bandpass-slot="undo" style={{ marginLeft: 'auto', width: 150, flexShrink: 0, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
          {undo ? <React.Fragment>
            <span style={{ ...text(400, 12, BP.muted, 1.3), ...clip }}>{undo.label}</span>
            <Action onClick={undo.onUndo}>Undo</Action>
          </React.Fragment> : null}
        </div>
      </div>
      {empty ? (
        <div style={{ ...text(400, 13, BP.ink, 1.45), borderTop: RULE(), paddingTop: 10, marginTop: 6, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span>{empty.text}</span>
          {empty.action ? <Action onClick={empty.action.onPress}>{empty.action.label}</Action> : null}
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', columnGap: 12, rowGap: 12, borderTop: RULE(), paddingTop: 10, marginTop: 6 }}>
          {cards.map((c) => (c.kind === 'fan' ? <FanCard key={`f${c.id}`} {...c} /> : <RecCard key={c.id} {...c} />))}
        </div>
      )}
      <div ref={sentinel} data-bandpass-slot="more" style={{ minHeight: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: 8 }}>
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
const WHAT = [{ value: 'releases', label: 'Releases' }, { value: 'fans', label: 'Fans' }, { value: 'both', label: 'Both' }];
const TASTE = [{ value: 0, label: 'Familiar' }, { value: 1, label: 'Balanced' }, { value: 2, label: 'Adventurous' }];
const SEED = [{ value: 'all', label: 'All' }, { value: '30d', label: 'Last 30 days' }, { value: '90d', label: 'Last 90 days' }];

/* The recommendations tab's controls in the rail: what to build the feed from. Build feed is the
   rail's footer action (the caller's `applyLabel`), so this block carries no button of its own. */
export function RecsControls({ settings, explore, graph, collecting = false, state = 'idle', hiddenCount = 0, onChange, onOpenOptions, onClearHidden }) {
  const set = (patch) => onChange?.({ ...settings, ...patch });
  const status = graph ? `Fan pages collected: ${n(graph.fans)}${collecting ? ' · collecting' : ''}` : 'Nothing collected yet';
  return (
    <div role="group" aria-label="Build the recommendations" data-bandpass-row="recs-controls" style={{ padding: '4px 11px 8px', borderBottom: RULE(), fontFamily: BP.ui }}>
      <Segmented label="What" options={WHAT} value={settings.what} onPick={(v) => set({ what: v })} />
      <Segmented label="Taste" options={TASTE} value={settings.taste} onPick={(v) => set({ taste: v })} />
      <Segmented label="Seed" options={SEED} value={settings.seed} onPick={(v) => set({ seed: v })} />
      <div style={{ ...text(400, 11, BP.muted, 1.35), marginTop: 2 }}>{settings.seed === 'all' ? 'Every purchase seeds the walk; the wishlist at half weight' : `Purchases in the window seed the walk, and only what neighbours bought in it can come back`}</div>
      <div style={{ ...text(400, 12, BP.muted), display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
        <span>Exploration {explore} ·</span>
        <Action onClick={onOpenOptions}>change</Action>
      </div>
      <div style={text(400, 12, BP.muted)}>{state === 'failed' ? 'Could not build. Try again' : status}</div>
      {hiddenCount ? (
        <div style={{ ...text(400, 12, BP.muted), display: 'flex', alignItems: 'center', gap: 6 }}>
          <span>Hidden: {n(hiddenCount)} ·</span>
          <Action onClick={onClearHidden}>Clear</Action>
        </div>
      ) : null}
    </div>
  );
}

export function Recommend() { return null; }
