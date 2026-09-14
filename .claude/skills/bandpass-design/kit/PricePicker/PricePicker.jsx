import { BP, SYMBOLS, accent, fmtPrice } from '../theme.js';
import { IconMark } from '../Glyphs/Glyphs.jsx';

/* The price picker (2026-09-14): when "Buy at the minimum" is off, every cart control opens this small block
   beside itself before anything is posted. Minus and plus step one unit of the currency and never go under the
   minimum; the amount is also a text field (the person, 2026-09-14 evening: typed directly, the currency sign
   outside it so nobody types one), committed on blur or Enter and never under the minimum; Add posts at the
   shown amount; Cancel closes. A block we own: the ochre top edge, our ground, the mark; `dark` draws it on
   the bar's ink. 44 px hit boxes around small controls. */
const RESET = { appearance: 'none', font: 'inherit', color: 'inherit', background: 'transparent', border: 0, margin: 0, padding: 0, cursor: 'pointer', boxSizing: 'border-box' };

function Step({ label, onClick, disabled, dark }) {
  const [h, setH] = React.useState(false);
  const ink = dark ? BP.paper : BP.ink;
  return (
    <button type="button" aria-label={label} aria-disabled={disabled ? 'true' : undefined} onClick={() => { if (!disabled) onClick(); }}
      onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
      style={{ ...RESET, width: 44, minHeight: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', color: disabled ? (dark ? BP.onInk : BP.muted) : ink, cursor: disabled ? 'default' : 'pointer' }}>
      <span aria-hidden="true" style={{ width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', font: `500 16px/1 ${BP.ui}`, boxShadow: `inset 0 0 0 1px ${disabled ? (dark ? BP.ruleInk : BP.hairline) : (h ? ink : accent().hairline)}` }}>{label === 'Less' ? '−' : '+'}</span>
    </button>
  );
}

/* Currencies without a minor unit step by a hundred (a yen at a time is no step). */
const ZERO_MINOR = ['JPY', 'KRW', 'VND', 'CLP', 'ISK', 'HUF', 'TWD', 'PYG', 'UGX', 'XAF', 'XOF'];
export function PricePicker({ amount, min = 0, currency = 'USD', step: stepProp, label, dark = false, onChange, onConfirm, onCancel }) {
  const step = stepProp ?? (ZERO_MINOR.includes(currency) ? 100 : 1);
  const ink = dark ? BP.paper : BP.ink; const muted = dark ? BP.onInk : BP.muted;
  const ref = React.useRef(null);
  // Focus lands on Add, and goes back to the control that opened the picker when it closes (UX review 2026-09-14 evening).
  React.useEffect(() => {
    const root = ref.current?.getRootNode?.();
    const opener = root && 'activeElement' in root ? root.activeElement : null;
    ref.current?.querySelector?.('[data-confirm]')?.focus?.();
    return () => { try { if (opener && opener.isConnected) opener.focus(); } catch { /* gone */ } };
  }, []);
  const clamp = (n) => Math.max(min, Math.round(n * 100) / 100);
  const set = (n) => onChange?.(clamp(n));
  // The field shows the amount until a keystroke starts a draft; the draft commits on blur or Enter and the field shows the amount again.
  const [draft, setDraft] = React.useState(null);
  const commit = () => { if (draft === null) return; const n = Number(draft.trim().replace(',', '.')); if (draft.trim() !== '' && Number.isFinite(n) && n >= 0) { const v = clamp(n); if (v !== amount) onChange?.(v); } setDraft(null); };
  const sym = SYMBOLS[currency] || currency;
  return (
    <div ref={ref} role="group" aria-label="Your price" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel?.(); } }}
      style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: 4, padding: '4px 8px 4px 6px', background: dark ? BP.ink : BP.ground, color: ink, boxShadow: `inset 0 3px 0 ${accent().ochre}, inset 0 0 0 1px ${dark ? BP.ruleInk : BP.hairline}`, fontFamily: BP.ui }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, paddingLeft: 2 }}>
        <IconMark size={11} />
        {label ? <span style={{ font: `400 11px/1.3 ${BP.ui}`, color: muted, maxWidth: 140, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span> : null}
      </span>
      <Step label="Less" onClick={() => set(amount - step)} disabled={amount <= min} dark={dark} />
      <span aria-hidden="true" style={{ font: `400 13px/1 ${BP.ui}`, fontVariantNumeric: 'tabular-nums', color: muted }}>{sym}</span>
      <input type="text" inputMode="decimal" aria-label={`Amount in ${currency}`} value={draft ?? String(amount)}
        onInput={(e) => setDraft(e.currentTarget.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }}
        style={{ ...RESET, font: `500 13px/1 ${BP.ui}`, fontVariantNumeric: 'tabular-nums', color: ink, width: 64, minHeight: 32, textAlign: 'center', cursor: 'text', boxShadow: `inset 0 -1px 0 ${dark ? BP.onInk : BP.muted}` }} />
      <Step label="More" onClick={() => set(amount + step)} dark={dark} />
      <button type="button" data-confirm onClick={onConfirm}
        style={{ ...RESET, minHeight: 44, padding: '0 8px', display: 'inline-flex', alignItems: 'center' }}>
        <span style={{ font: `500 11px/1.3 ${BP.ui}`, padding: '5px 9px', background: accent().ochreLight, color: BP.ink, whiteSpace: 'nowrap' }}>Add · {fmtPrice(amount, currency)}</span>
      </button>
      <button type="button" onClick={onCancel} style={{ ...RESET, minHeight: 44, padding: '0 6px', font: `500 12px/1.3 ${BP.ui}`, color: ink, textDecoration: 'underline', textDecorationColor: accent().ochre, textUnderlineOffset: 3 }}>Cancel</button>
    </div>
  );
}
