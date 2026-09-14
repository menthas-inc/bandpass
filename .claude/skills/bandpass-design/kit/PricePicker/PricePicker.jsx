import { BP, accent, fmtPrice, micro, numeric } from '../theme.js';
import { IconMark } from '../Glyphs/Glyphs.jsx';

/* The price picker (2026-09-14): when "Buy at the minimum" is off, every cart control opens this small block
   beside itself before anything is posted. Minus and plus step one unit of the currency and never go under the
   minimum; Add posts at the shown amount; Cancel closes. A block we own: the ochre top edge, our ground, the
   mark; `dark` draws it on the bar's ink. 44 px hit boxes around small controls. */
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

export function PricePicker({ amount, min = 0, currency = 'USD', step = 1, label, dark = false, onChange, onConfirm, onCancel }) {
  const ink = dark ? BP.paper : BP.ink; const muted = dark ? BP.onInk : BP.muted;
  const ref = React.useRef(null);
  React.useEffect(() => { ref.current?.querySelector?.('[data-confirm]')?.focus?.(); }, []);
  const set = (n) => onChange?.(Math.max(min, Math.round(n * 100) / 100));
  return (
    <div ref={ref} role="group" aria-label="Your price" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel?.(); } }}
      style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: 4, padding: '4px 8px 4px 6px', background: dark ? BP.ink : BP.ground, color: ink, boxShadow: `inset 0 3px 0 ${accent().ochre}, inset 0 0 0 1px ${dark ? BP.ruleInk : BP.hairline}`, fontFamily: BP.ui }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, paddingLeft: 2 }}>
        <IconMark size={11} />
        {label ? <span style={{ ...micro, color: muted, maxWidth: 140, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span> : null}
      </span>
      <Step label="Less" onClick={() => set(amount - step)} disabled={amount - step < min} dark={dark} />
      <span aria-live="polite" style={{ ...numeric, fontSize: 13, color: ink, minWidth: 48, textAlign: 'center' }}>{fmtPrice(amount, currency)}</span>
      <Step label="More" onClick={() => set(amount + step)} dark={dark} />
      <button type="button" data-confirm onClick={onConfirm}
        style={{ ...RESET, minHeight: 44, padding: '0 8px', display: 'inline-flex', alignItems: 'center' }}>
        <span style={{ ...micro, fontFamily: BP.ui, padding: '5px 9px', background: accent().ochreLight, color: BP.ink, whiteSpace: 'nowrap' }}>Add · {fmtPrice(amount, currency)}</span>
      </button>
      <button type="button" onClick={onCancel} style={{ ...RESET, minHeight: 44, padding: '0 6px', font: `500 12px/1.3 ${BP.ui}`, color: ink, textDecoration: 'underline', textDecorationColor: accent().ochre, textUnderlineOffset: 3 }}>Cancel</button>
    </div>
  );
}
