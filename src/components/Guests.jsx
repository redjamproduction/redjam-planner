import { useMemo, useState } from 'react';
import { Block, Field, IconBtn, MobileRows, uid, useIsMobile } from './inputs.jsx';
import { GUEST_FIELDS } from '../sections.js';
import { SheetTools } from './SheetTools.jsx';

const RSVP_COLS = ['name', 'invited', 'rsvp', 'meal', 'dietary', 'gift', 'thanked'];

export function guestStats(list = []) {
  const s = { total: list.length, attending: 0, declined: 0, pending: 0 };
  for (const g of list) {
    if (g.rsvp === 'Attending') s.attending++; else if (g.rsvp === 'Declined') s.declined++; else s.pending++;
  }
  return s;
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
  const fileBase = `${planner.nameA}-${planner.nameB}-${block.custom ? t(block.title) : 'guest-list'}`;
  const tableRows = () => [GUEST_FIELDS.map((c) => t(c.label)), ...list.map((g) => GUEST_FIELDS.map((c) => (c.type === 'check' ? (g[c.k] ? 'Yes' : '') : c.k === 'rsvp' ? (g.rsvp || 'Pending') : t(g[c.k] ?? ''))))];
  const exportCsv = async () => {
    const { toCsv: csv, download } = await import('../lib/sheets.js');
    download(new Blob([csv(tableRows())], { type: 'text/csv;charset=utf-8' }), `${fileBase}.csv`);
  };
  const exportXlsx = async () => {
    const { writeXlsx, download } = await import('../lib/sheets.js');
    const [head, ...body] = tableRows();
    download(writeXlsx([{ name: 'Guests', rows: [head.map((v) => ({ v, s: 'head' })), ...body], widths: [26, 10, 14, 28, 16, 36, 11, 11, 16, 20, 12, 14] }]), `${fileBase}.xlsx`);
  };
  const analyse = async (file) => {
    const [{ readTable }, { guestsFromSheets }] = await Promise.all([import('../lib/sheets.js'), import('../lib/importers.js')]);
    const res = guestsFromSheets(await readTable(file), { nameA: planner.nameA, nameB: planner.nameB, existing: list });
    if (!res || (!res.guests.length && !res.skipped)) throw new Error('We couldn’t find any guest names in that file. It needs a column of names (or first and last names).');
    const n = res.guests.length;
    return {
      title: n ? `Found ${n} new guest${n === 1 ? '' : 's'}` : 'Everyone in that file is already on your list',
      lines: [
        ...(n ? [`For example: ${res.guests.slice(0, 4).map((g) => g.name).join(', ')}${n > 4 ? '…' : ''}`] : []),
        ...(res.skipped ? [`${res.skipped} already on your list will be skipped.`] : []),
        `Columns we used: ${res.matched.join(', ')}`,
      ],
      choices: n ? [{ label: `Add ${n} guest${n === 1 ? '' : 's'}`, primary: true, run: () => onChange([...list, ...res.guests]), done: `Added ${n} guest${n === 1 ? '' : 's'}.` }] : [],
    };
  };

  return (
    <Block
      title={t(block.title)}
      summary={`${stats.total} guests · ${stats.attending} attending`}
      actions={null}
      hint={block.view === 'rsvp' ? 'This is the same guest list as the Guests section, showing invites, RSVPs and thank yous.' : null}
    >
      <div className="stats">
        <div><strong>{stats.total}</strong><span>Invited</span></div>
        <div><strong>{stats.attending}</strong><span>Attending</span></div>
        <div><strong>{stats.pending}</strong><span>Awaiting reply</span></div>
        <div><strong>{stats.declined}</strong><span>Declined</span></div>
      </div>
      <SheetTools
        what="from Excel or CSV"
        hint="Bring in a list from Excel, Google Sheets or another planner, or download yours to share."
        analyse={analyse}
        exports={[{ label: 'Download Excel', run: exportXlsx, disabled: !list.length }, { label: 'Download CSV', run: exportCsv, disabled: !list.length }]}
      />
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
