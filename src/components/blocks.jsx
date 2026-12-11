import { useMemo, useState } from 'react';
import { celebrateBig, celebrateTask } from '../lib/celebrate.js';
import { spanText } from '../lib/timeline.js';
import { AutoTextarea, Block, Field, IconBtn, MobileRows, money, sum, uid, useIsMobile } from './inputs.jsx';

// ── Fields: a simple form ──────────────────────────────────────
export function FieldsBlock({ block, value = {}, onChange, t }) {
  return (
    <Block title={t(block.title)} summary={`${block.fields.filter((f) => value[f.k]).length} of ${block.fields.length} filled`}>
      <div className="form-grid">
        {block.fields.map((f) => (
          <label key={f.k} className={`fld ${f.wide || f.type === 'textarea' ? 'wide' : ''}`}>
            <span className="lbl">{t(f.label)}</span>
            <Field {...f} label={t(f.label)} t={t} value={value[f.k]} onChange={(v) => onChange({ ...value, [f.k]: v })} />
          </label>
        ))}
      </div>
    </Block>
  );
}

export function NotesBlock({ block, value, onChange, t }) {
  return (
    <Block title={t(block.title)} summary={value ? 'Written' : 'Empty'}>
      <AutoTextarea className="in notes" minRows={4} value={value} placeholder={block.placeholder} onChange={onChange} />
    </Block>
  );
}

// ── List: repeatable rows (table or cards) ───────────────────
const seedRows = (block, t) => (block.seed || []).map((r, i) => {
  const o = { id: `s${i}` };
  for (const [k, v] of Object.entries(r)) o[k] = typeof v === 'string' ? t(v) : v;
  return o;
});

export function ListBlock({ block, value, onChange, t }) {
  const mobile = useIsMobile();
  const rows = value ?? seedRows(block, t);
  const set = (next) => onChange(next);
  const edit = (i, k, v) => set(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const add = () => { const id = uid(); set([...rows, { id }]); return id; };
  const del = (i) => set(rows.filter((_, j) => j !== i));
  const move = (i, d) => {
    const j = i + d; if (j < 0 || j >= rows.length) return;
    const next = [...rows]; [next[i], next[j]] = [next[j], next[i]]; set(next);
  };
  const sortRows = () => {
    const keys = block.sortBy;
    set([...rows].sort((a, b) => {
      for (const k of keys) {
        const x = a[k] || '￿'; const y = b[k] || '￿';
        if (x !== y) return x < y ? -1 : 1;
      }
      return 0;
    }));
  };
  const moneyCols = block.cols.filter((c) => c.type === 'money');
  const actions = block.sortBy && rows.length > 1 ? <button type="button" className="link-btn" onClick={sortRows}>Sort by {block.sortBy.join(' & ')}</button> : null;

  const filled = rows.filter((r) => Object.entries(r).some(([k, v]) => k !== 'id' && v !== '' && v != null && !(block.seed && k === block.cols[0].k))).length;
  const summary = rows.length ? `${rows.length} ${rows.length === 1 ? 'item' : 'items'}${block.seed ? ` · ${filled} filled` : ''}` : 'Empty';

  if (mobile) {
    return (
      <Block title={t(block.title)} hint={block.hint} actions={actions} summary={summary}>
        <MobileRows
          rows={rows} cols={block.cols} t={t} onEdit={edit} onDelete={del} onMove={move}
          onAdd={add} addLabel={block.add || 'Add a row'} inline={block.cols.filter((c) => c.type === 'check').map((c) => c.k).slice(0, 1)}
        />
        {moneyCols.length > 0 && rows.length > 0 && <p className="mrow-total">Total {moneyCols.map((c) => `${t(c.label)}: ${money(sum(rows, c.k))}`).join(' · ')}</p>}
      </Block>
    );
  }

  if (block.layout === 'cards') {
    return (
      <Block title={t(block.title)} hint={block.hint} actions={actions} summary={summary}>
        <div className="cards">
          {rows.map((r, i) => (
            <div className="card" key={r.id}>
              <div className="card-tools"><IconBtn label="Move earlier" onClick={() => move(i, -1)}>←</IconBtn><IconBtn label="Move later" onClick={() => move(i, 1)}>→</IconBtn><IconBtn label="Remove" onClick={() => del(i)}>×</IconBtn></div>
              {block.cols.map((c) => (
                <label key={c.k} className="fld">
                  <span className="lbl">{t(c.label)}</span>
                  <Field {...c} label={t(c.label)} t={t} value={r[c.k]} onChange={(v) => edit(i, c.k, v)} />
                </label>
              ))}
            </div>
          ))}
        </div>
        <button type="button" className="add-btn" onClick={add}>+ {block.add || 'Add'}</button>
      </Block>
    );
  }

  return (
    <Block title={t(block.title)} hint={block.hint} actions={actions} summary={summary}>
      <div className="table-wrap">
        <table className="grid">
          <thead>
            <tr>
              {block.cols.map((c) => <th key={c.k} className={`col-${c.type || 'text'}`}>{t(c.label)}</th>)}
              <th className="col-tools" aria-label="Row tools" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.id}>
                {block.cols.map((c) => (
                  <td key={c.k} className={`col-${c.type || 'text'}`} data-label={t(c.label)}>
                    <Field {...c} compact label={t(c.label)} t={t} value={r[c.k]} onChange={(v) => edit(i, c.k, v)} />
                  </td>
                ))}
                <td className="col-tools">
                  <IconBtn label="Move up" onClick={() => move(i, -1)}>↑</IconBtn>
                  <IconBtn label="Move down" onClick={() => move(i, 1)}>↓</IconBtn>
                  <IconBtn label="Remove row" onClick={() => del(i)}>×</IconBtn>
                </td>
              </tr>
            ))}
          </tbody>
          {(block.totals || moneyCols.length > 0) && rows.length > 0 && (
            <tfoot>
              <tr>
                {block.cols.map((c, ci) => (
                  <td key={c.k} className={`col-${c.type || 'text'}`}>
                    {c.type === 'money' ? <strong>{money(sum(rows, c.k))}</strong> : ci === 0 ? <span className="lbl">Total</span> : null}
                  </td>
                ))}
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <button type="button" className="add-btn" onClick={add}>+ {block.add || 'Add a row'}</button>
    </Block>
  );
}

// ── Checklist: grouped to-dos with progress ──────────────────
export const seedChecklist = (block, t) => block.groups.flatMap(([g, items], gi) => items.map((text, i) => ({ id: `s${gi}_${i}`, g: t(g), text: t(text), done: false })));

export function ChecklistBlock({ block, value, onChange, t, timeline }) {
  const tl = block.timeline && timeline?.dated ? timeline : null;
  const stageLabel = (g) => (tl ? tl.label(g) : g);
  const items = value ?? seedChecklist(block, t);
  const groups = useMemo(() => {
    const order = block.groups.map(([g]) => t(g));
    for (const it of items) if (!order.includes(it.g)) order.push(it.g);
    return order;
  }, [items, block.groups, t]);
  const [adding, setAdding] = useState({});
  const [hideDone, setHideDone] = useState(false);
  const [reorder, setReorder] = useState(false);
  const done = items.filter((i) => i.done).length;
  // Move a task up/down within its stage, or into another stage (kept at the end).
  const moveItem = (id, dir) => {
    const it = items.find((x) => x.id === id);
    const same = items.filter((x) => x.g === it.g);
    const j = same.findIndex((x) => x.id === id) + dir;
    if (j < 0 || j >= same.length) return;
    const other = same[j];
    const a = items.indexOf(it); const b = items.indexOf(other);
    const next = [...items]; next[a] = other; next[b] = it; onChange(next);
  };
  const moveToGroup = (id, g) => {
    const it = items.find((x) => x.id === id);
    onChange([...items.filter((x) => x.id !== id), { ...it, g }]);
  };
  const set = (next) => onChange(next);

  return (
    <Block
      title={t(block.title)}
      summary={`${done} / ${items.length} done`}
      actions={(
        <>
          <span className="pill">{done} / {items.length}</span>
          <button type="button" className="link-btn" onClick={() => setHideDone(!hideDone)}>{hideDone ? 'Show done' : 'Hide done'}</button>
          {items.length > 1 && <button type="button" className={`link-btn ${reorder ? 'on' : ''}`} onClick={() => setReorder(!reorder)} aria-pressed={reorder}>{reorder ? 'Done reordering' : 'Reorder'}</button>}
        </>
      )}
    >
      <div className="progress"><span style={{ width: `${items.length ? (done / items.length) * 100 : 0}%` }} /></div>
      {block.timeline && (
        <p className="timeline-note muted">
          {!tl ? 'Add your wedding date in Settings and these stages will fit your own timeline.'
            : tl.compressed ? `Fitted to the ${spanText(tl.monthsAvailable)} you have to plan. The dates under each stage update if your wedding date changes.`
              : 'Dates under each stage are worked out from your wedding date.'}
        </p>
      )}
      <div className="check-groups">
        {groups.map((g) => {
          const gi = items.filter((i) => i.g === g);
          return (
            <div className={`check-group${tl?.stage(g)?.current ? ' is-now' : ''}`} key={g}>
              <h4>
                {stageLabel(g)} <span className="muted">{gi.filter((i) => i.done).length}/{gi.length}</span>
                {tl?.stage(g)?.current && <span className="now-tag">Now</span>}
                {tl?.stage(g) && <span className="stage-dates">{tl.stage(g).dates}</span>}
              </h4>
              <ul className="checklist">
                {gi.filter((i) => !hideDone || !i.done).map((it) => (
                  <li key={it.id} className={it.done ? 'done' : ''}>
                    <label className="check">
                      <input
                        type="checkbox" checked={!!it.done}
                        onChange={(e) => {
                          const next = items.map((x) => (x.id === it.id ? { ...x, done: e.target.checked, status: '' } : x));
                          set(next);
                          if (e.target.checked) {
                            const grp = next.filter((x) => x.g === it.g);
                            if (grp.length > 2 && grp.every((x) => x.done)) celebrateBig(`${stageLabel(it.g)}: all done`, `Every task in this stage of your ${t(block.title).toLowerCase()} is ticked off.`);
                            else celebrateTask(e);
                          }
                        }}
                      />
                      <span />
                    </label>
                    <input className="in bare" value={it.text} aria-label="Task" onChange={(e) => set(items.map((x) => (x.id === it.id ? { ...x, text: e.target.value } : x)))} />
                    {it.status === 'doing' && !it.done && <span className="doing-tag">In progress</span>}
                    {reorder ? (
                      <span className="move-btns">
                        <IconBtn label="Move up" onClick={() => moveItem(it.id, -1)}>↑</IconBtn>
                        <IconBtn label="Move down" onClick={() => moveItem(it.id, 1)}>↓</IconBtn>
                        {groups.length > 1 && (
                          <select className="in move-stage" value={it.g} onChange={(e) => moveToGroup(it.id, e.target.value)} aria-label="Move to stage">
                            {groups.map((x) => <option key={x} value={x}>{stageLabel(x)}</option>)}
                          </select>
                        )}
                      </span>
                    ) : <IconBtn label="Remove" className="ghost" onClick={() => set(items.filter((x) => x.id !== it.id))}>×</IconBtn>}
                  </li>
                ))}
              </ul>
              <form
                className="quick-add"
                onSubmit={(e) => {
                  e.preventDefault();
                  const text = (adding[g] || '').trim(); if (!text) return;
                  set([...items, { id: uid(), g, text, done: false }]);
                  setAdding({ ...adding, [g]: '' });
                }}
              >
                <input className="in bare" placeholder="+ Add a task" value={adding[g] || ''} onChange={(e) => setAdding({ ...adding, [g]: e.target.value })} />
              </form>
            </div>
          );
        })}
      </div>
    </Block>
  );
}

// ── Compare: three options side by side + questions to ask ───
export function CompareBlock({ block, value, onChange, t }) {
  const v = value || {};
  const options = v.options || [{}, {}, {}];
  const [openQs, setOpenQs] = useState(false);
  const set = (patch) => onChange({ ...v, options, ...patch });
  const editOpt = (i, k, val) => set({ options: options.map((o, j) => (j === i ? { ...o, [k]: val } : o)) });
  const editYn = (i, q, val) => editOpt(i, 'yn', { ...(options[i].yn || {}), [q]: val });

  return (
    <Block
      title={t(block.title)}
      summary={v.chosen != null && options[v.chosen]?.name ? `★ ${options[v.chosen].name}` : `${options.filter((o) => o.name).length} options`}
      actions={options.length < 5 && <button type="button" className="link-btn" onClick={() => set({ options: [...options, {}] })}>+ Option</button>}
    >
      <div className="compare" style={{ '--n': options.length }}>
        {options.map((o, i) => (
          <div className={`opt ${v.chosen === i ? 'chosen' : ''}`} key={i}>
            <div className="opt-head">
              <span className="lbl">Option {i + 1}</span>
              <button type="button" className={`star ${v.chosen === i ? 'on' : ''}`} onClick={() => set({ chosen: v.chosen === i ? null : i })}>
                {v.chosen === i ? '★ Our choice' : '☆ Choose'}
              </button>
            </div>
            {block.fields.map((f) => (
              <label key={f.k} className="fld">
                <span className="lbl">{t(f.label)}</span>
                <Field {...f} compact label={t(f.label)} t={t} value={o[f.k]} onChange={(val) => editOpt(i, f.k, val)} />
              </label>
            ))}
          </div>
        ))}
      </div>
      {block.yn && (
        <details className="yn">
          <summary>Yes / no questions ({block.yn.length})</summary>
          <div className="table-wrap">
            <table className="grid yn-table">
              <thead><tr><th>Question</th>{options.map((o, i) => <th key={i}>{o.name || `Option ${i + 1}`}</th>)}</tr></thead>
              <tbody>
                {block.yn.map((q, qi) => (
                  <tr key={qi}>
                    <td>{q}</td>
                    {options.map((o, i) => (
                      <td key={i} className="col-yn">
                        <select className={`in compact yn-${(o.yn?.[qi] || '').toLowerCase()}`} value={o.yn?.[qi] || ''} onChange={(e) => editYn(i, qi, e.target.value)} aria-label={q}>
                          <option value="">—</option><option>Yes</option><option>No</option><option>Maybe</option>
                        </select>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
      {block.questions && (
        <details className="yn" open={openQs} onToggle={(e) => setOpenQs(e.currentTarget.open)}>
          <summary>Questions to ask ({block.questions.length})</summary>
          <ol className="questions">
            {block.questions.map((q, qi) => (
              <li key={qi}>
                <span>{q}</span>
                <AutoTextarea className="in compact" minRows={1} placeholder="Answers / notes" value={v.answers?.[qi]} onChange={(val) => onChange({ ...v, options, answers: { ...(v.answers || {}), [qi]: val } })} />
              </li>
            ))}
          </ol>
        </details>
      )}
    </Block>
  );
}

// ── Palette ─────────────────────────────────────────────────
export function PaletteBlock({ block, value, onChange, t }) {
  const colors = value || [];
  const set = (next) => onChange(next);
  return (
    <Block title={t(block.title)} summary={`${colors.length} colors`} hint="Tap a swatch to pick a color. Paste hex codes from Pinterest or your stationer.">
      <div className="palette">
        {colors.map((c, i) => (
          <div className="swatch" key={c.id}>
            <label className="chip" style={{ background: c.hex }}>
              <input type="color" value={c.hex} onChange={(e) => set(colors.map((x, j) => (j === i ? { ...x, hex: e.target.value } : x)))} aria-label="Color" />
            </label>
            <input className="in compact" value={c.hex} aria-label="Hex code" onChange={(e) => set(colors.map((x, j) => (j === i ? { ...x, hex: e.target.value } : x)))} />
            <input className="in compact" value={c.name || ''} placeholder="Name" aria-label="Color name" onChange={(e) => set(colors.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <IconBtn label="Remove color" className="ghost" onClick={() => set(colors.filter((_, j) => j !== i))}>×</IconBtn>
          </div>
        ))}
        {colors.length < 10 && (
          <button type="button" className="swatch add" onClick={() => set([...colors, { id: uid(), hex: ['#72403e', '#d8d1c6', '#5e5850', '#eae5dd', '#2e2a26'][colors.length % 5], name: '' }])}>
            <span className="chip">+</span><span className="lbl">Add color</span>
          </button>
        )}
      </div>
    </Block>
  );
}
