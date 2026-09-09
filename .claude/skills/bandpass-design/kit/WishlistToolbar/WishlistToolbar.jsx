import { BP, micro, numeric } from '../theme.js';
import { IconMark, IconPlay, IconPause } from '../Glyphs/Glyphs.jsx';

/* Zone B — the row between the tabs and the grid. This page has no gutter for the
   feed's rail, so if the ordering controls ever come here, this row is the rail. */
export function WishlistToolbar({
  items = 0, trackCount = 0, playing = false, playingIndex,
  loadedFor, orders = [], order, ordersEnabled = false,
  onPlayAll, onOrder, marked = true,
}) {
  const [hov, setHov] = React.useState(false);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 0', borderBottom: '1px solid #e6e0d4', fontFamily: BP.ui }}>
      {marked ? <IconMark size={14} /> : null}
      <button onClick={onPlayAll} onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
        style={{ ...micro, fontFamily: BP.ui, display: 'flex', alignItems: 'center', gap: 6, color: '#fff', background: hov ? '#a4650f' : BP.ochre, border: 0, padding: '6px 10px', cursor: 'pointer' }}>
        {playing ? <IconPause size={9} /> : <IconPlay size={9} />}
        {playing ? 'Pause all' : 'Play all'}
      </button>
      <span style={{ ...numeric, color: BP.muted }}>
        {items} items · {trackCount} tracks{playing && playingIndex != null ? ` · playing ${playingIndex} of ${trackCount}` : ''}
      </span>
      {orders.length ? <React.Fragment>
        <span style={{ width: 1, height: 16, background: '#e6e0d4' }}></span>
        <span style={{ ...micro, color: BP.muted }}>Order</span>
        {orders.map((o) => {
          const on = o.id === order;
          return <button key={o.id} onClick={() => ordersEnabled && onOrder?.(o.id)} disabled={!ordersEnabled}
            title={ordersEnabled ? undefined : 'Coming with the rail'}
            style={{ font: `500 12px/1 ${BP.ui}`, padding: '6px 8px', whiteSpace: 'nowrap', flexShrink: 0, cursor: ordersEnabled ? 'pointer' : 'default', opacity: ordersEnabled ? 1 : .5, background: on ? BP.ochre : '#fff', border: `1px solid ${on ? BP.ochre : '#dcd7cd'}`, color: on ? '#fff' : BP.muted }}>{o.label}</button>;
        })}
      </React.Fragment> : null}
      {loadedFor != null ? <span style={{ ...numeric, color: BP.muted, marginLeft: 'auto' }}>tracks loaded for {loadedFor} of {items}</span> : null}
    </div>
  );
}
