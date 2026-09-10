import { BP, micro } from '../theme.js';
import { IconMark, IconPlay, IconPause } from '../Glyphs/Glyphs.jsx';
import { WishlistExtras } from '../WishlistExtras/WishlistExtras.jsx';

/* 009 Recommendations: the block above the story list, its cards and fan rows, and the
   panel that lives in the rail. Everything inline from the tokens, no class names, no
   stylesheet, so the host's CSS (and Bandcamp Enhancement Suite's) cannot reach in.
   Ochre carries no text anywhere here (AC-15): it is the block's one top edge, the mark,
   the underline under an action, and the fill behind ink on the filled controls. */

const RULE = `1px solid ${BP.ruleOchre}`;
const RESET = { appearance: 'none', font: 'inherit', color: 'inherit', background: 'transparent', border: 0, margin: 0, padding: 0, textAlign: 'left', boxSizing: 'border-box', cursor: 'pointer' };
/* The accessible fill: ink on ochreLight clears 4.5:1, ink or white on ochre does not. */
const FILL = { background: BP.ochreLight, color: BP.ink };
const text = (weight, size, color, lh = 1.4) => ({ font: `${weight} ${size}px/${lh} ${BP.ui}`, color });
const clip = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 };
/* Counts in prose take the locale's separator, in Inter: mono is for durations only. */
const n = (x) => (x == null ? '' : Number(x).toLocaleString());
const link = { ...text(500, 12, BP.ink, 1.3), textDecoration: 'underline', textDecorationColor: BP.ochre, textUnderlineOffset: 3 };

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
        cursor: blocked ? 'default' : 'pointer', color: blocked ? BP.muted : BP.ink, background: hov && !blocked ? BP.passbandSoft : 'transparent' }}>
      {children}
    </button>
  );
}

/* A native disclosure whose marker survives the inline summary: the caret is ours, toggled from the element's own state. */
function Disclosure({ summary, children }) {
  const [open, setOpen] = React.useState(false);
  return (
    <details style={{ display: 'inline' }} onToggle={(e) => setOpen(!!e.currentTarget.open)}>
      <summary style={{ ...text(500, 12, BP.ink, 1.4), cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, minHeight: 24, listStyle: 'none' }}>
        <span aria-hidden="true" style={{ display: 'inline-block', width: 0, height: 0, borderStyle: 'solid', borderWidth: open ? '5px 4px 0 4px' : '4px 0 4px 5px', borderColor: open ? `${BP.ink} transparent transparent transparent` : `transparent transparent transparent ${BP.ink}` }}></span>
        {summary}
      </summary>
      {children}
    </details>
  );
}

/* One release. Art square, the play control over it in the filled idiom, then the four
   lines and the actions; `extras` composes WishlistExtras for the track list and the cart
   row once the release lands (tracks load on dwell, so it is usually absent at first paint).
   No ochre edge: the block carries the one mark for all of them. */
export function RecCard({ title, artist, artUrl, itemUrl, reason, supporters, playing = false, wishlisted = false, wishlistBusy = false, extras, onPlay, onWishlist, onNotForMe }) {
  const [hov, setHov] = React.useState(false);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0, padding: 4, background: playing ? BP.passbandSoft : 'transparent', fontFamily: BP.ui }}>
      <div style={{ position: 'relative', aspectRatio: '1 / 1', background: BP.rule }}>
        {artUrl ? <img src={artUrl} alt="" style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }} /> : null}
        <button type="button" onClick={onPlay} aria-label={playing ? 'Pause' : 'Play'} aria-pressed={String(!!playing)}
          onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
          style={{ ...RESET, position: 'absolute', left: 0, bottom: 0, width: 44, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', ...FILL, boxShadow: hov ? `inset 0 0 0 2px ${BP.ink}` : 'none' }}>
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
        {itemUrl ? <a href={itemUrl} target="_blank" rel="noopener noreferrer" style={{ ...link, display: 'inline-flex', alignItems: 'center', minHeight: 44, margin: '-5px 0', whiteSpace: 'nowrap' }}>Open on Bandcamp</a> : null}
      </div>
      {extras ? <WishlistExtras {...extras} /> : null}
    </div>
  );
}

/* One fan. The label is the username slug or "A fan"; the id is never in the copy or in
   an attribute (AC-18). Follow toggles in place; the error line sits under the row. */
export function FanRow({ url, label, sharedLine, unownedLine, following, followBusy = false, followError, onFollow, onNotForMe }) {
  return (
    <div style={{ borderTop: RULE, padding: '2px 4px', fontFamily: BP.ui }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 44 }}>
        <div style={{ flexGrow: 1, minWidth: 0 }}>
          {url
            ? <a href={url} target="_blank" rel="noopener noreferrer" style={{ ...text(500, 13, BP.ink, 1.3), textDecoration: 'underline', textDecorationColor: BP.ochre, textUnderlineOffset: 3 }}>{label}</a>
            : <span style={text(500, 13, BP.ink, 1.3)}>{label}</span>}
          <div style={text(400, 12, BP.muted, 1.35)}>{sharedLine}</div>
          {unownedLine ? <div style={text(400, 12, BP.muted, 1.35)}>{unownedLine}</div> : null}
        </div>
        <Action onClick={() => onFollow?.(!following)} pressed={following} busy={followBusy} blocked={followBusy}>
          {followBusy ? 'Following…' : following ? 'Following' : 'Follow'}
        </Action>
        <Action onClick={onNotForMe}>Not for me</Action>
      </div>
      {followError ? <div role="status" style={{ ...text(400, 12, BP.ink, 1.4), paddingBottom: 6 }}>{followError}</div> : null}
    </div>
  );
}

/* The block above the story list, in the story column's 645 px. Tier 1: one 2 px ochre top
   edge on the whole block and the mark at the rail's size on its left; the cards and rows
   inside carry none. Collapsed it is the header plus one strip of `strip` cards; Show all N
   expands in place; a strip of 0 is the header alone (Hide). The skip control is the first
   focusable so a keyboard reaches Bandcamp's first story in one press. */
export function RecommendBlock({ header, releases = [], fans = [], expanded = false, strip = 6, undo, empty, onShowAll, onHide, onOpenPanel, onSkip, reducedMotion = false, width = 645 }) {
  const cards = expanded ? releases : releases.slice(0, strip);
  /* Collapsed, fan rows show only where the strip has room left after the cards (one strip tall, AC-15). */
  const rows = expanded ? fans : fans.slice(0, Math.max(0, strip - cards.length));
  const total = releases.length + fans.length;
  const hidden = total - cards.length - rows.length;
  const h = header;
  const extended = h.extendedAt == null ? 'not extended yet' : `extended ${ago(h.extendedAt, h.now)}`;
  const scored = h.score ? `Of ${n(h.score.heldOut)} purchases held back, ${n(h.score.recovered)} came back in the top ${n(h.score.k)}` : 'Not scored yet';
  const early = h.early || (h.fans != null && h.fans < 100);
  return (
    <section aria-label="Recommendations from Bandpass"
      style={{ position: 'relative', width, boxSizing: 'border-box', background: BP.ground, border: `1px solid ${BP.hairline}`, borderTop: `2px solid ${BP.ochre}`, padding: '8px 12px 10px', marginBottom: 12, fontFamily: BP.ui, transition: reducedMotion ? 'none' : 'opacity 160ms' }}>
      <div style={{ position: 'absolute', top: 0, right: 12 }}>
        <Action onClick={onSkip} small>Skip to the feed</Action>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 9, paddingRight: 110 }}>
        <span style={{ paddingTop: 3 }}><IconMark size={14} /></span>
        <div style={{ minWidth: 0 }}>
          <div style={text(400, 13, BP.ink)}>Built from {n(h.fans)} fans and {n(h.items)} releases · {extended}</div>
          <div style={{ ...text(400, 12, BP.muted), display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '0 8px' }}>
            <span>{scored}</span>
            <Disclosure summary="How this is scored">
              <div style={{ ...text(400, 12, BP.muted), maxWidth: '60ch', padding: '2px 0 4px' }}>
                Before each list, a random tenth of your purchases (at most 100) is set aside. A model built without them ranks everything; the count is how many of those purchases it put in its top {n(h.score?.k ?? 100)}. The list you see is then built from everything. A higher count after a change in taste, seed or graph means the change helped.
              </div>
            </Disclosure>
          </div>
          {early ? <div style={text(400, 12, BP.ink)}>Early: Bandpass has {n(h.fans)} fans of the 100 it needs</div> : null}
          <div style={text(400, 12, BP.muted)}>{h.asked} · Exploration {h.explore} · {h.generatedLabel}</div>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 2 }}>
        {hidden > 0 ? <Action onClick={onShowAll}>Show all {n(total)}</Action> : null}
        {cards.length || rows.length ? <Action onClick={onHide}>Hide</Action> : null}
        <Action onClick={onOpenPanel}>Open panel</Action>
        {/* The undo slot keeps its width whether or not an undo is waiting, so the row never reflows on a removal (item 9). */}
        <div data-bandpass-slot="undo" style={{ marginLeft: 'auto', width: 150, flexShrink: 0, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
          {undo ? <React.Fragment>
            <span style={{ ...text(400, 12, BP.muted, 1.3), ...clip }}>{undo.label}</span>
            <Action onClick={undo.onUndo}>Undo</Action>
          </React.Fragment> : null}
        </div>
      </div>
      {empty ? (
        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0 12px', borderTop: RULE, paddingTop: 4 }}>
          <span style={text(400, 13, BP.ink)}>{empty.text}</span>
          {empty.action ? <Action onClick={empty.action.onPress}>{empty.action.label}</Action> : null}
        </div>
      ) : null}
      {cards.length ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', columnGap: 15, rowGap: 10, borderTop: RULE, paddingTop: 10 }}>
          {cards.map((c) => <RecCard key={c.id} {...c} />)}
        </div>
      ) : null}
      {rows.length ? (
        <div style={{ marginTop: cards.length ? 8 : 0 }}>
          {rows.map((f) => <FanRow key={f.fanId} {...f} />)}
        </div>
      ) : null}
    </section>
  );
}

/* One option of a segmented row: a real radio button drawn small inside its 44 px hit box. */
function Seg({ children, on, onClick, innerRef }) {
  const [hov, setHov] = React.useState(false);
  return (
    <button type="button" role="radio" aria-checked={String(!!on)} ref={innerRef} onClick={onClick}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ ...RESET, flexGrow: 1, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
      <span style={{ ...text(500, 12, BP.ink, 1), display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '100%', minHeight: 26, padding: '0 6px', boxSizing: 'border-box', whiteSpace: 'nowrap',
        ...(on ? FILL : { background: hov ? BP.passbandSoft : 'transparent', color: BP.ink }), boxShadow: on ? 'none' : `inset 0 0 0 1px ${BP.hairline}` }}>
        {children}
      </span>
    </button>
  );
}
function Segmented({ label, options, value, onPick, firstRef }) {
  return (
    <div style={{ padding: '4px 0' }}>
      <div style={{ ...micro, color: BP.muted, marginBottom: 2 }}>{label}</div>
      <div role="radiogroup" aria-label={label} style={{ display: 'flex', gap: 4 }}>
        {options.map(([v, name], i) => <Seg key={String(v)} on={v === value} onClick={() => onPick(v)} innerRef={i === 0 ? firstRef : undefined}>{name}</Seg>)}
      </div>
    </div>
  );
}

const WHAT = [['releases', 'Releases'], ['fans', 'Fans'], ['both', 'Both']];
const TASTE = [[0, 'Familiar'], [1, 'Balanced'], [2, 'Adventurous']];
const SEED = [['all', 'Whole collection'], ['90d', 'Last 90 days']];
const COUNT = [[20, '20'], [50, '50']];

/* The panel, drawn by the caller in the rail's `extra` slot under the Recommendations row so
   it pushes the rail's own rows down and never covers the host's block. Focus moves to the
   first control on mount; Escape and Close call onClose and the caller returns focus to Open. */
export function RecommendPanel({ settings, explore, graph, collecting = false, state = 'idle', progress, hiddenCount = 0, reducedMotion = false, onChange, onGenerate, onCancel, onClose, onOpenOptions, onClearHidden }) {
  const first = React.useRef(null);
  React.useEffect(() => { first.current?.focus?.(); }, []);
  const set = (patch) => onChange?.({ ...settings, ...patch });
  const generating = state === 'generating';
  const pct = progress && progress.of > 0 ? Math.min(100, Math.round((progress.done / progress.of) * 100)) : 0;
  const status = graph ? `Graph: ${n(graph.fans)} fans${collecting ? ' · collecting' : ''}` : 'Nothing collected yet';
  const [genHov, setGenHov] = React.useState(false);
  return (
    <div role="group" aria-label="Generate recommendations" data-bandpass-row="recommend-panel"
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose?.(); } }}
      style={{ padding: '6px 11px 8px', background: BP.passbandSoft, borderBottom: RULE, flexShrink: 0, fontFamily: BP.ui }}>
      <Segmented label="What" options={WHAT} value={settings.what} onPick={(v) => set({ what: v })} firstRef={first} />
      <Segmented label="Taste" options={TASTE} value={settings.taste} onPick={(v) => set({ taste: v })} />
      <Segmented label="Seed" options={SEED} value={settings.seed} onPick={(v) => set({ seed: v })} />
      <button type="button" role="switch" aria-checked={String(!!settings.recent)} aria-label="Recent" onClick={() => set({ recent: !settings.recent })}
        style={{ ...RESET, display: 'flex', alignItems: 'center', gap: 9, width: '100%', minHeight: 44 }}>
        <span style={{ width: 13, height: 13, flexShrink: 0, background: settings.recent ? BP.ochre : 'transparent', boxShadow: `inset 0 0 0 1px ${settings.recent ? BP.ochre : BP.hairline}` }}></span>
        <span style={{ flexGrow: 1, minWidth: 0 }}>
          <span style={text(settings.recent ? 500 : 400, 13, BP.ink, 1.3)}>Recent</span>
          <span style={{ ...text(400, 11.5, BP.muted, 1.3), display: 'block' }}>Bought by your neighbours in the last 90 days</span>
        </span>
      </button>
      <Segmented label="Count" options={COUNT} value={settings.count} onPick={(v) => set({ count: v })} />
      <div style={{ ...text(400, 12, BP.muted), display: 'flex', alignItems: 'center', gap: 6 }}>
        <span>Exploration {explore} ·</span>
        <Action onClick={onOpenOptions}>change</Action>
      </div>
      <div role="status" aria-live="polite" style={text(400, 12, BP.muted)}>
        {state === 'failed' ? 'Could not generate. Try again' : status}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
        <button type="button" onClick={generating ? onCancel : onGenerate} aria-live={generating ? 'polite' : undefined}
          onMouseEnter={() => setGenHov(true)} onMouseLeave={() => setGenHov(false)}
          style={{ ...RESET, display: 'inline-flex', alignItems: 'center', minHeight: 44 }}>
          <span style={{ ...micro, fontFamily: BP.ui, ...FILL, padding: '6px 10px', whiteSpace: 'nowrap', boxShadow: genHov ? `inset 0 0 0 2px ${BP.ink}` : 'none' }}>
            {generating ? 'Cancel' : state === 'done' ? 'Regenerate' : 'Generate'}
          </span>
        </button>
        {generating ? (
          <div role="progressbar" aria-label="Generating" aria-valuemin="0" aria-valuemax={progress?.of ?? 0} aria-valuenow={progress?.done ?? 0}
            style={{ height: 2, flexGrow: 1, background: BP.passband }}>
            <div style={{ height: '100%', width: `${pct}%`, background: BP.ochre, transition: reducedMotion ? 'none' : 'width 240ms' }}></div>
          </div>
        ) : null}
        <span style={{ marginLeft: 'auto' }}><Action onClick={onClose}>Close</Action></span>
      </div>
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
