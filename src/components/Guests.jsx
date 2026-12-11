import { useMemo, useState } from 'react';
import { Block, Field, IconBtn, MobileRows, uid, useIsMobile } from './inputs.jsx';
import { GUEST_FIELDS } from '../sections.js';

const RSVP_COLS = ['name', 'invited', 'rsvp', 'meal', 'dietary', 'gift', 'thanked'];

export function guestStats(list = []) {
  const s = { total: list.length, attending: 0, declined: 0, pending: 0 };
  for (const g of list) {
    if (g.rsvp === 'Attending') s.attending++; else if (g.rsvp === 'Declined') s.declined++; else s.pending++;
  }
  return s;
}

function toCsv(list, cols, t) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = cols.map((c) => esc(t(c.label))).join(',');
  const body = list.map((g) => cols.map((c) => esc(c.type === 'check' ? (g[c.k] ? 'Yes' : '') : g[c.k])).join(',')).join('\n');
  return `${head}\n${body}`;
}

export function GuestsBlock({ block, value, onChange, t, planner }) {
  const list = value || [];
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('All');
  const [quick, setQuick] = useState('');
  const [bulk, setBulk] = useState(false);
  const mobile = useIsMobile();
  const cols = block.view === 'rsvp' ? GUEST_FIELDS.filter((c) => RSVP_COLS.includes(c.k)) : GUEST_FIELDS;
  const stats = guestStats(list);

  const shown = useMemo(() => list
    .map((g, i) => ({ g, i }))
    .filter(({ g }) => (filter === 'All' || (g.rsvp || 'Pending') === filter))
    .filter(({ g }) => !q || JSON.stringify(g).toLowerCase().includes(q.toLowerCase())), [list, q, filter]);

  const edit = (i, k, v) => onChange(list.map((g, j) => (j === i ? { ...g, [k]: v } : g)));
  const addNames = (text) => {
    const names = text.split('\n').map((s) => s.trim()).filter(Boolean);
    if (names.length) onChange([...list, ...names.map((name) => ({ id: uid(), name, rsvp: 'Pending' }))]);
  };
  const exportCsv = () => {
    const blob = new Blob([toCsv(list, GUEST_FIELDS, t)], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${planner.nameA}-${planner.nameB}-guest-list.csv`.replace(/\s+/g, '-');
    a.click(); URL.revokeObjectURL(a.href);
  };

  return (
    <Block
      title={t(block.title)}
      summary={`${stats.total} guests · ${stats.attending} attending`}
      actions={<button type="button" className="link-btn" onClick={exportCsv} disabled={!list.length}>Download CSV</button>}
      hint={block.view === 'rsvp' ? 'This is the same guest list as the Guests section, showing invites, RSVPs and thank yous.' : null}
    >
      <div className="stats">
        <div><strong>{stats.total}</strong><span>Invited</span></div>
        <div><strong>{stats.attending}</strong><span>Attending</span></div>
        <div><strong>{stats.pending}</strong><span>Awaiting reply</span></div>
        <div><strong>{stats.declined}</strong><span>Declined</span></div>
      </div>
      <div className="toolbar">
        <input className="in" type="search" placeholder="Search guests" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg">
          {['All', 'Attending', 'Pending', 'Declined'].map((f) => (
            <button type="button" key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>{f}</button>
          ))}
        </div>
      </div>
      {mobile ? (
        <MobileRows
          rows={shown.map(({ g }) => ({ ...g, rsvp: g.rsvp || 'Pending' }))} cols={cols} t={t} inline={['rsvp']} placeholder="Unnamed guest"
          onEdit={(i, k, v) => edit(shown[i].i, k, v)} onDelete={(i) => onChange(list.filter((_, j) => j !== shown[i].i))}
        />
      ) : (
      <div className="table-wrap">
        <table className="grid guests">
          <thead><tr>{cols.map((c) => <th key={c.k} className={`col-${c.type || 'text'}`}>{t(c.label)}</th>)}<th className="col-tools" /></tr></thead>
          <tbody>
            {shown.map(({ g, i }) => (
              <tr key={g.id}>
                {cols.map((c) => (
                  <td key={c.k} className={`col-${c.type || 'text'}`} data-label={t(c.label)}>
                    <Field {...c} compact t={t} label={t(c.label)} value={c.k === 'rsvp' ? (g.rsvp || 'Pending') : g[c.k]} onChange={(v) => edit(i, c.k, v)} />
                  </td>
                ))}
                <td className="col-tools"><IconBtn label="Remove guest" onClick={() => onChange(list.filter((_, j) => j !== i))}>×</IconBtn></td>
              </tr>
            ))}
            {!shown.length && <tr><td colSpan={cols.length + 1} className="empty">{list.length ? 'No guests match.' : 'No guests yet. Add names below.'}</td></tr>}
          </tbody>
        </table>
      </div>
      )}
      {bulk ? (
        <div className="bulk">
          <textarea className="in" rows={6} placeholder={'Paste names, one per line\nAunt Mary\nUncle Joe'} value={quick} onChange={(e) => setQuick(e.target.value)} />
          <div className="row-btns">
            <button type="button" className="btn" onClick={() => { addNames(quick); setQuick(''); setBulk(false); }}>Add guests</button>
            <button type="button" className="link-btn" onClick={() => setBulk(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <form className="quick-add row" onSubmit={(e) => { e.preventDefault(); addNames(quick); setQuick(''); }}>
          <input className="in" placeholder="Type a name and press Enter" value={quick} onChange={(e) => setQuick(e.target.value)} />
          <button type="submit" className="btn ghost">Add</button>
          <button type="button" className="link-btn" onClick={() => setBulk(true)}>Paste a list</button>
        </form>
      )}
    </Block>
  );
}
