import { useMemo, useState } from 'react';
import { Block, IconBtn, uid } from './inputs.jsx';

// Tables hold guest ids from the Guests section, so names stay in sync.
export function SeatingBlock({ block, t = (x) => x, value, onChange, guests = [], ownGuests }) {
  const tables = value || [];
  const [picked, setPicked] = useState(null); // guest id selected for placing
  const [q, setQ] = useState('');
  const [showDeclined, setShowDeclined] = useState(false);
  const byId = useMemo(() => Object.fromEntries(guests.map((g) => [g.id, g])), [guests]);
  const seated = useMemo(() => new Set(tables.flatMap((t) => t.seats.filter(Boolean))), [tables]);
  const unseated = guests.filter((g) => !seated.has(g.id) && (showDeclined || g.rsvp !== 'Declined') && (!q || (g.name || '').toLowerCase().includes(q.toLowerCase())));

  const set = (next) => onChange(next);
  const unseat = (gid, ts) => ts.map((t) => ({ ...t, seats: t.seats.map((s) => (s === gid ? '' : s)) }));
  const place = (ti, si, gid) => {
    let next = unseat(gid, tables);
    next = next.map((t, j) => (j === ti ? { ...t, seats: t.seats.map((s, k) => (k === si ? gid : s)) } : t));
    set(next); setPicked(null);
  };
  const clickSeat = (ti, si) => {
    const cur = tables[ti].seats[si];
    if (picked) place(ti, si, picked);
    else if (cur) setPicked(cur);
  };
  const addTable = (shape) => set([...tables, { id: uid(), name: shape === 'head' ? 'Head table' : `Table ${tables.length + 1}`, shape: shape === 'head' ? 'rect' : shape, seats: Array(shape === 'rect' || shape === 'head' ? 10 : 8).fill('') }]);
  const resize = (ti, n) => {
    const t = tables[ti]; const count = Math.max(1, Math.min(30, n));
    const seats = count >= t.seats.length ? [...t.seats, ...Array(count - t.seats.length).fill('')] : t.seats.slice(0, count);
    set(tables.map((x, j) => (j === ti ? { ...x, seats } : x)));
  };
  const onDrop = (ti, si) => (e) => { e.preventDefault(); const gid = e.dataTransfer.getData('text/guest'); if (gid) place(ti, si, gid); };
  const drag = (gid) => (e) => { e.dataTransfer.setData('text/guest', gid); setPicked(gid); };
  const totalSeats = tables.reduce((a, t) => a + t.seats.length, 0);

  return (
    <Block
      title={block?.custom ? t(block.title) : 'Seating chart'}
      summary={`${seated.size} seated`}
      hint={guests.length ? 'Tap a guest, then tap a seat (or drag and drop). Tap a seated guest to move them. Names come from ' + (ownGuests ? 'the guest list in this section.' : 'your Guests list.') + '' : (ownGuests ? 'Add guests to the guest list in this section first, then seat them here.' : 'Add guests in the Guests section first, then seat them here.')}
      actions={<span className="pill">{seated.size} seated · {totalSeats} seats</span>}
    >
      <div className="seating">
        <aside className="unseated" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const gid = e.dataTransfer.getData('text/guest'); if (gid) { set(unseat(gid, tables)); setPicked(null); } }}>
          <h4>To seat ({unseated.length})</h4>
          <input className="in compact" type="search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="tiny"><input type="checkbox" checked={showDeclined} onChange={(e) => setShowDeclined(e.target.checked)} /> include declined</label>
          <ul>
            {unseated.map((g) => (
              <li key={g.id}>
                <button type="button" draggable onDragStart={drag(g.id)} className={`guest-chip ${picked === g.id ? 'on' : ''} ${g.rsvp === 'Attending' ? 'yes' : ''}`} onClick={() => setPicked(picked === g.id ? null : g.id)}>
                  {g.name || 'Unnamed'}
                </button>
              </li>
            ))}
          </ul>
          {picked && seated.has(picked) && <button type="button" className="link-btn" onClick={() => { set(unseat(picked, tables)); setPicked(null); }}>Unseat {byId[picked]?.name}</button>}
        </aside>
        <div className="tables">
          {tables.map((t, ti) => (
            <div className={`table-card ${t.shape}`} key={t.id}>
              <div className="table-tools">
                <input className="in compact bare title" value={t.name} aria-label="Table name" onChange={(e) => set(tables.map((x, j) => (j === ti ? { ...x, name: e.target.value } : x)))} />
                <span className="muted">{t.seats.filter(Boolean).length}/{t.seats.length}</span>
                <IconBtn label="Fewer seats" onClick={() => resize(ti, t.seats.length - 1)}>−</IconBtn>
                <IconBtn label="More seats" onClick={() => resize(ti, t.seats.length + 1)}>+</IconBtn>
                <IconBtn label="Remove table" onClick={() => { if (window.confirm(`Remove ${t.name}?`)) set(tables.filter((_, j) => j !== ti)); }}>×</IconBtn>
              </div>
              <div className="table-visual" style={{ '--n': t.seats.length }}>
                <div className="tbl"><span>{t.name}</span></div>
                {t.seats.map((gid, si) => {
                  const angle = (360 / t.seats.length) * si - 90;
                  const style = t.shape === 'round' ? { '--a': `${angle}deg` } : { '--i': si };
                  return (
                    <button
                      type="button" key={si} style={style}
                      className={`seat ${gid ? 'full' : ''} ${picked && gid === picked ? 'on' : ''} ${picked && !gid ? 'target' : ''}`}
                      onClick={() => clickSeat(ti, si)} onDragOver={(e) => e.preventDefault()} onDrop={onDrop(ti, si)}
                      draggable={!!gid} onDragStart={gid ? drag(gid) : undefined}
                      title={gid ? byId[gid]?.name : `Seat ${si + 1}`}
                    >
                      {gid ? (byId[gid]?.name || '?').split(' ').map((w) => w[0]).join('').slice(0, 3) : si + 1}
                    </button>
                  );
                })}
              </div>
              <ol className="seat-names">
                {t.seats.map((gid, si) => gid && <li key={si} value={si + 1}>{byId[gid]?.name || 'Removed guest'}</li>)}
              </ol>
            </div>
          ))}
          <div className="table-add">
            <button type="button" className="btn ghost" onClick={() => addTable('round')}>+ Round table</button>
            <button type="button" className="btn ghost" onClick={() => addTable('rect')}>+ Long table</button>
            {!tables.length && <button type="button" className="btn ghost" onClick={() => addTable('head')}>+ Head table</button>}
          </div>
        </div>
      </div>
    </Block>
  );
}
