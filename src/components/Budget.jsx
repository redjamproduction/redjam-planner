import { useState } from 'react';
import { Block, Field, IconBtn, MobileRows, money, sum, uid, useIsMobile } from './inputs.jsx';
import { BudgetCharts } from './BudgetCharts.jsx';
import { chime, petals } from '../lib/celebrate.js';
import { BUDGET_SEED } from '../sections.js';
import { SheetTools } from './SheetTools.jsx';

const num = (v) => { const n = Number(v); return Number.isFinite(n) && v !== '' && v != null ? n : null; };
// One clean table (re-importable) plus a summary sheet.
async function exportBudget(plan, title) {
  const { writeXlsx, download } = await import('../lib/sheets.js');
  const head = ['Category', 'Item', 'Vendor', 'Estimated', 'Actual', 'Paid so far', 'Still to pay', 'Balance due date', 'Paid in full'].map((v) => ({ v, s: 'head' }));
  const rows = [head];
  const toPay = (i) => (i.paid ? 0 : Math.max(0, (num(i.actual) ?? num(i.est) ?? 0) - (num(i.deposit) ?? 0)));
  for (const c of plan.cats) {
    for (const i of c.items) {
      rows.push([c.name, i.name || '', i.vendor || '', { v: num(i.est), s: 'money' }, { v: num(i.actual), s: 'money' }, { v: num(i.deposit), s: 'money' }, { v: toPay(i), s: 'money' }, i.due ? { v: i.due, s: 'date' } : '', !!i.paid]);
    }
  }
  const tot = budgetTotals(plan);
  const items = plan.cats.flatMap((c) => c.items);
  rows.push([]);
  rows.push([{ v: 'Total', s: 'bold' }, '', '', { v: tot.est, s: 'moneyBold' }, { v: tot.actual, s: 'moneyBold' }, { v: tot.paid, s: 'moneyBold' }, { v: items.reduce((a, i) => a + toPay(i), 0), s: 'moneyBold' }]);
  if (tot.total) rows.push([{ v: 'Total budget', s: 'bold' }, '', '', { v: tot.total, s: 'moneyBold' }]);
  const summary = [['Category', 'Estimated', 'Actual', 'Paid so far', 'Still to pay'].map((v) => ({ v, s: 'head' }))];
  for (const c of plan.cats) {
    summary.push([c.name, { v: sum(c.items, 'est'), s: 'money' }, { v: sum(c.items, 'actual'), s: 'money' }, { v: c.items.reduce((a, i) => a + (i.paid ? (num(i.actual) ?? num(i.est) ?? 0) : (num(i.deposit) ?? 0)), 0), s: 'money' }, { v: c.items.reduce((a, i) => a + toPay(i), 0), s: 'money' }]);
  }
  summary.push([], [{ v: 'Total', s: 'bold' }, { v: tot.est, s: 'moneyBold' }, { v: tot.actual, s: 'moneyBold' }, { v: tot.paid, s: 'moneyBold' }, { v: items.reduce((a, i) => a + toPay(i), 0), s: 'moneyBold' }]);
  if (tot.total) {
    summary.push([{ v: 'Total budget', s: 'bold' }, { v: tot.total, s: 'moneyBold' }]);
    const planned = items.reduce((a, i) => a + (num(i.actual) ?? num(i.est) ?? 0), 0);
    summary.push([{ v: tot.total - planned < 0 ? 'Over budget by' : 'Left to allocate', s: 'bold' }, { v: Math.abs(tot.total - planned), s: 'moneyBold' }]);
  }
  const blob = writeXlsx([
    { name: 'Budget', rows, widths: [26, 30, 22, 13, 13, 13, 13, 16, 12] },
    { name: 'Summary', rows: summary, widths: [30, 14, 14, 14, 14] },
  ]);
  download(blob, `${title}-budget.xlsx`);
}

const seed = (t) => ({
  total: '',
  cats: BUDGET_SEED.map(([name, items], ci) => ({
    id: `c${ci}`, name: t(name), items: items.map((n, i) => ({ id: `c${ci}_${i}`, name: t(n) })),
  })),
});

const COLS = [
  { k: 'name', label: 'Item' }, { k: 'vendor', label: 'Vendor' }, { k: 'est', label: 'Estimated', type: 'money' },
  { k: 'actual', label: 'Actual', type: 'money' }, { k: 'deposit', label: 'Paid so far', type: 'money' },
  { k: 'due', label: 'Balance due', type: 'date' }, { k: 'paid', label: 'Paid in full', type: 'check' },
];

export function budgetTotals(plan) {
  const items = (plan?.cats || []).flatMap((c) => c.items);
  return {
    total: Number(plan?.total) || 0,
    est: sum(items, 'est'),
    actual: sum(items, 'actual'),
    paid: items.reduce((a, i) => a + (i.paid ? Number(i.actual || i.est) || 0 : Number(i.deposit) || 0), 0),
    upcoming: items.filter((i) => i.due && !i.paid).sort((a, b) => (a.due < b.due ? -1 : 1)),
  };
}

export function BudgetBlock({ block, value, onChange, t, fileName = 'wedding' }) {
  // Couples' own budgets (e.g. a second ceremony) start empty rather than with wedding categories.
  const plan = value ?? (block?.custom ? { total: '', cats: [] } : seed(t));
  const [open, setOpen] = useState(() => new Set());
  const mobile = useIsMobile();
  const tot = budgetTotals(plan);
  const set = (patch) => onChange({ ...plan, ...patch });
  const editCat = (ci, patch) => set({ cats: plan.cats.map((c, j) => (j === ci ? { ...c, ...patch } : c)) });
  const editItem = (ci, ii, k, v) => {
    if (k === 'paid' && v) { chime('task'); petals({ count: 10 }); }
    editCat(ci, { items: plan.cats[ci].items.map((it, j) => (j === ii ? { ...it, [k]: v } : it)) });
  };
  // Same rule as the chart: each line counts its actual cost if known, otherwise its estimate.
  const committed = plan.cats.flatMap((c) => c.items).reduce((a, i) => a + (num(i.actual) ?? num(i.est) ?? 0), 0);
  const left = tot.total - committed;

  return (
    <>
      <Block title={block?.custom ? t(block.title) : 'At a glance'} fixed={!block?.custom}>
        <div className="stats">
          <label className="stat-in">
            <span>Total budget</span>
            <Field type="money" value={plan.total} onChange={(v) => set({ total: v })} label="Total budget" />
          </label>
          <div><strong>{money(tot.est)}</strong><span>Estimated</span></div>
          <div><strong>{money(tot.actual)}</strong><span>Actual</span></div>
          <div><strong>{money(tot.paid)}</strong><span>Paid so far</span></div>
          <div className={left < 0 ? 'over' : ''}><strong>{money(Math.abs(left))}</strong><span>{left < 0 ? 'Over budget' : 'Left to allocate'}</span></div>
        </div>
        <BudgetCharts plan={plan} tot={tot} />
        <SheetTools
          what="from Excel or CSV"
          hint="Bring in a budget you started in Excel or Google Sheets, or download this one to use anywhere."
          exports={[{ label: 'Download Excel', run: () => exportBudget(plan, fileName), disabled: !plan.cats.some((c) => c.items.length) }]}
          analyse={async (file) => {
            const [{ readTable }, { budgetFromSheets, mergeBudget }] = await Promise.all([import('../lib/sheets.js'), import('../lib/importers.js')]);
            const imp = budgetFromSheets(await readTable(file));
            if (!imp) throw new Error('We couldn’t find any budget lines in that file. It needs a column of items and a column of amounts.');
            const hasData = plan.cats.some((c) => c.items.some((i) => i.est || i.actual || i.deposit || i.vendor));
            return {
              title: `Found ${imp.count} line${imp.count === 1 ? '' : 's'} in ${imp.cats.length} categor${imp.cats.length === 1 ? 'y' : 'ies'}`,
              lines: [
                `Estimated total ${money(imp.est)}${imp.total ? ` · total budget ${money(imp.total)}` : ''}`,
                `Categories: ${imp.cats.slice(0, 6).map((c) => c.name).join(', ')}${imp.cats.length > 6 ? ` and ${imp.cats.length - 6} more` : ''}`,
                `Columns we used: ${imp.matched.join(', ')}`,
                hasData ? 'Add to my budget keeps what you have and fills in matching items. Replace swaps your budget for this one.' : 'This will replace the starter categories with your spreadsheet.',
              ],
              choices: hasData
                ? [
                  { label: 'Add to my budget', primary: true, run: () => onChange(mergeBudget(plan, imp, 'add')), done: `Added ${imp.count} lines to your budget.` },
                  { label: 'Replace my budget', run: () => onChange(mergeBudget(plan, imp, 'replace')), done: `Your budget now has ${imp.count} lines from the spreadsheet.` },
                ]
                : [{ label: 'Import', primary: true, run: () => onChange(mergeBudget(plan, imp, 'replace')), done: `Imported ${imp.count} lines.` }],
            };
          }}
        />
      </Block>

      {plan.cats.map((c, ci) => {
        const isOpen = open.has(c.id);
        return (
          <section className="block budget-cat" key={c.id}>
            <header className="block-head clickable" onClick={() => { const n = new Set(open); if (isOpen) n.delete(c.id); else n.add(c.id); setOpen(n); }}>
              <h3><span className="caret">{isOpen ? '▾' : '▸'}</span> {c.name}</h3>
              <div className="block-actions"><span className="muted">{money(sum(c.items, 'est'))} est · {money(sum(c.items, 'actual'))} actual</span></div>
            </header>
            {isOpen && (
              <>
                <label className="fld inline"><span className="lbl">Category name</span><input className="in compact" value={c.name} onChange={(e) => editCat(ci, { name: e.target.value })} /></label>
                {mobile ? (
                  <MobileRows
                    rows={c.items} cols={COLS} inline={['est']} placeholder="New line"
                    onEdit={(ii, k, v) => editItem(ci, ii, k, v)} onDelete={(ii) => editCat(ci, { items: c.items.filter((_, j) => j !== ii) })}
                    rowClass={(r) => (r.paid ? 'done' : '')}
                  />
                ) : (
                <div className="table-wrap">
                  <table className="grid">
                    <thead><tr>{COLS.map((col) => <th key={col.k} className={`col-${col.type || 'text'}`}>{col.label}</th>)}<th className="col-tools" /></tr></thead>
                    <tbody>
                      {c.items.map((it, ii) => (
                        <tr key={it.id} className={it.paid ? 'done' : ''}>
                          {COLS.map((col) => (
                            <td key={col.k} className={`col-${col.type || 'text'}`} data-label={col.label}>
                              <Field {...col} compact value={it[col.k]} onChange={(v) => editItem(ci, ii, col.k, v)} />
                            </td>
                          ))}
                          <td className="col-tools"><IconBtn label="Remove" onClick={() => editCat(ci, { items: c.items.filter((_, j) => j !== ii) })}>×</IconBtn></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                )}
                <div className="row-btns">
                  <button type="button" className="add-btn" onClick={() => editCat(ci, { items: [...c.items, { id: uid() }] })}>+ Add a line</button>
                  <button type="button" className="link-btn danger" onClick={() => { if (window.confirm(`Remove the whole "${c.name}" category?`)) set({ cats: plan.cats.filter((_, j) => j !== ci) }); }}>Remove category</button>
                </div>
              </>
            )}
          </section>
        );
      })}
      <button type="button" className="add-btn" onClick={() => { const id = uid(); set({ cats: [...plan.cats, { id, name: 'New category', items: [{ id: uid() }] }] }); setOpen(new Set([...open, id])); }}>+ Add a category</button>

      {tot.upcoming.length > 0 && (
        <Block title="Payment tracker" sub="pay" summary={`${tot.upcoming.length} payments due`}>
          <ul className="upcoming">
            {tot.upcoming.map((i) => <li key={i.id}><span className="date">{new Date(`${i.due}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</span><span>{i.name}{i.vendor ? ` · ${i.vendor}` : ''}</span><strong>{money((Number(i.actual || i.est) || 0) - (Number(i.deposit) || 0))}</strong></li>)}
          </ul>
        </Block>
      )}
    </>
  );
}
