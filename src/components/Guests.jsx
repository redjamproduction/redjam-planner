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


export function GuestsBlock({ block, value, onChange, t, planner, tables = [] }) {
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
    download(writeXlsx([{ name: 'Guests', rows: [head.map((v) => ({ v, s: 'head' })), ...body], widths: [26, 20, 10, 14, 28, 16, 36, 11, 11, 16, 20, 12, 14] }]), `${fileBase}.xlsx`);
  };
  // Zola's own guest upload template, one row per household, ready for Add Guests > Upload Spreadsheet.
  const exportZola = async () => {
    const [{ toCsv: csv, download }, { zolaRows }] = await Promise.all([import('../lib/sheets.js'), import('../lib/zola.js')]);
    const rows = zolaRows(list.map((g) => ({ ...g, name: t(g.name || '') })));
    download(new Blob([csv(rows)], { type: 'text/csv;charset=utf-8' }), `${fileBase}-for-Zola.csv`);
  };
  const analyse = async (file) => {
    const [{ readTable }, { guestsFromSheets }, zola] = await Promise.all([import('../lib/sheets.js'), import('../lib/importers.js'), import('../lib/zola.js')]);
    const sheets = await readTable(file);
    if (zola.looksLikeZola(sheets, file.name)) return analyseZola(zola, sheets);
    const res = guestsFromSheets(sheets, { nameA: planner.nameA, nameB: planner.nameB, existing: list });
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
  // A Zola file: bring in everyone, update people already here (same ids, so seats stay).
  const analyseZola = ({ zolaGuests, mergeGuests }, sheets) => {
    const res = zolaGuests(sheets, { nameA: planner.nameA, nameB: planner.nameB });
    if (!res.guests.length) throw new Error('This looks like a Zola file, but we couldn’t find any guest names in it.');
    const m = mergeGuests(list, res.guests);
    const seated = new Set((tables || []).flatMap((x) => x.seats || []).filter(Boolean));
    const nowDeclined = m.rsvpChanged.filter((g) => g.rsvp === 'Declined' && seated.has(g.id));
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const households = new Set(m.list.filter((g) => res.guests.some((x) => x.name === g.name || x.email === g.email)).map((g) => g.household || g.id)).size;
    const lines = [
      `${plural(res.guests.length, 'guest')} in ${plural(households, 'household')}.`,
      m.added.length ? `${plural(m.added.length, 'new guest')} to add${m.added.length <= 4 ? `: ${m.added.map((g) => g.name).join(', ')}` : ''}.` : 'No new guests. Everyone is already on your list.',
      ...(m.updated.length ? [`${m.updated.length} already here will be updated${m.rsvpChanged.length ? ` (${plural(m.rsvpChanged.length, 'new RSVP')}${m.mealChanged.length ? `, ${plural(m.mealChanged.length, 'meal choice')}` : ''})` : m.mealChanged.length ? ` (${plural(m.mealChanged.length, 'meal choice')})` : ''}.`] : []),
      ...(res.events.length > 1 ? [`RSVPs for ${res.events.join(', ')}.`] : []),
      ...(nowDeclined.length ? [`${nowDeclined.map((g) => g.name).join(', ')} ${nowDeclined.length === 1 ? 'has' : 'have'} now declined but still ${nowDeclined.length === 1 ? 'has a seat' : 'have seats'} in your seating chart.`] : []),
    ];
    const total = m.added.length + m.updated.length;
    return {
      title: 'This is a Zola guest list',
      lines,
      choices: total ? [{ label: m.added.length && m.updated.length ? 'Add and update' : m.added.length ? `Add ${plural(m.added.length, 'guest')}` : 'Update my list', primary: true, run: () => onChange(m.list), done: `Done. ${[m.added.length && `${plural(m.added.length, 'guest')} added`, m.updated.length && `${m.updated.length} updated`].filter(Boolean).join(', ')}.` }] : [],
    };
  };
  // Other events from Zola (rehearsal, welcome party…): one quiet line, only when there are some.
  const events = useMemo(() => {
    const out = new Map();
    for (const g of list) for (const e of g.events || []) {
      if (!e.name || /wedding|reception|ceremony/i.test(e.name)) continue;
      const c = out.get(e.name) || { name: e.name, attending: 0, invited: 0 };
      c.invited++; if (e.rsvp === 'Attending') c.attending++; out.set(e.name, c);
    }
    return [...out.values()];
  }, [list]);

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
      {events.length > 0 && <p className="muted small event-counts">{events.map((e) => `${e.name}: ${e.attending} of ${e.invited} attending`).join(' · ')}</p>}
      <SheetTools
        what="from Excel or CSV"
        hint="Bring in a list from Excel, Google Sheets, Zola or another planner, or download yours to share."
        analyse={analyse}
        exports={[{ label: 'Download Excel', run: exportXlsx, disabled: !list.length }, { label: 'Download CSV', run: exportCsv, disabled: !list.length }, { label: 'Export for Zola', run: exportZola, disabled: !list.length }]}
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
