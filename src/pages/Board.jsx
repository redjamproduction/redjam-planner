import { useMemo, useState } from 'react';
import { isBlockHidden, visibleSections } from '../sections.js';
import { seedChecklist } from '../components/blocks.jsx';
import { IconBtn, uid, useIsMobile } from '../components/inputs.jsx';
import { celebrateTask, petals, chime } from '../lib/celebrate.js';

const COLS = [
  { id: 'todo', title: 'To do' },
  { id: 'doing', title: 'Working on' },
  { id: 'done', title: 'Done' },
];

// Every checklist in the planner, so the board edits the very same tasks.
// Every checklist in the planner (their own included), so the board edits the very same tasks.
const sourcesOf = (data) => visibleSections(data).flatMap((s) => s.blocks.filter((b) => b.type === 'checklist' && !isBlockHidden(data, s.id, b)).map((b) => ({ section: s.id, sectionTitle: s.title, key: b.k, block: b, id: `${s.id}.${b.k}` })));
const stageOf = (it) => (it.done ? 'done' : it.status === 'doing' ? 'doing' : 'todo');
const withStage = (it, stage) => ({ ...it, done: stage === 'done', status: stage === 'doing' ? 'doing' : '' });

export function sectionStage(stages, id, progress) {
  if (stages?.[id]) return stages[id];
  return progress >= 0.99 ? 'done' : progress > 0 ? 'doing' : 'todo';
}

export default function Board({ planner, pid, update, t, progressOf, timeline }) {
  const data = planner.data || {};
  const mobile = useIsMobile();
  const [mode, setMode] = useState('tasks');
  const sources = sourcesOf(data);
  const [srcPick, setSrc] = useState('overview.checklist');
  const src = sources.some((x) => x.id === srcPick) ? srcPick : sources[0]?.id;
  // Start on the timeframe the couple is in now, so the board isn't overwhelming.
  const [group, setGroup] = useState(() => timeline?.current || 'All');
  const [showAll, setShowAll] = useState({});
  const [drag, setDrag] = useState(null);
  const [picked, setPicked] = useState(null);
  const [mobileCol, setMobileCol] = useState('todo');
  const [newText, setNewText] = useState('');

  const source = sources.find((s) => s.id === src) || sources[0] || { section: 'overview', key: 'checklist', block: { groups: [] }, id: 'none' };
  const items = data[source.section]?.[source.key] ?? seedChecklist(source.block, t);
  const groups = useMemo(() => [...new Set(items.map((i) => i.g))], [items]);
  const setItems = (next) => update(source.section, source.key, next);
  const lbl = (g) => (source.block.timeline && timeline ? timeline.label(g) : g);
  const shownItems = items.filter((i) => group === 'All' || i.g === group);

  const stages = data.board?.stages || {};
  const sectionCards = visibleSections(data).map((s) => ({ ...s, p: progressOf(s), stage: sectionStage(stages, s.id, progressOf(s)) }));

  const moveTask = (id, stage, e) => {
    const wasDone = items.find((i) => i.id === id)?.done;
    setItems(items.map((i) => (i.id === id ? withStage(i, stage) : i))); setPicked(null);
    if (stage === 'done' && !wasDone) {
      if (e?.clientX) { chime('task'); petals({ x: e.clientX, y: e.clientY, count: 14 }); } else celebrateTask(e);
    }
  };
  const moveSection = (id, stage, e) => {
    update('board', 'stages', { ...stages, [id]: stage }); setPicked(null);
    if (stage === 'done') { chime('task'); petals(e?.clientX ? { x: e.clientX, y: e.clientY, count: 16 } : { count: 16 }); }
  };
  const move = mode === 'tasks' ? moveTask : moveSection;

  const addTask = (e) => {
    e.preventDefault();
    const text = newText.trim(); if (!text) return;
    const g = group !== 'All' ? group : (groups[0] || 'Tasks');
    setItems([...items, { id: uid(), g, text, done: false, status: '' }]);
    setNewText('');
  };

  const cardsFor = (col) => (mode === 'tasks'
    ? shownItems.filter((i) => stageOf(i) === col)
    : sectionCards.filter((s) => s.stage === col));

  const renderCard = (c, col) => {
    const id = c.id;
    const isPicked = picked === id;
    const others = COLS.filter((x) => x.id !== col);
    return (
      <li
        key={id}
        className={`kcard ${isPicked ? 'picked' : ''} ${col}`}
        draggable={!mobile}
        onDragStart={(e) => { e.dataTransfer.setData('text/plain', id); setDrag(id); }}
        onDragEnd={() => setDrag(null)}
      >
        {mode === 'tasks' ? (
          <>
            <div className="kcard-top">
              <span className="kcard-group">{group === 'All' ? lbl(c.g) : ''}</span>
              <IconBtn label="Remove task" className="ghost" onClick={() => setItems(items.filter((i) => i.id !== id))}>×</IconBtn>
            </div>
            <input className="in bare kcard-text" value={c.text} aria-label="Task" onChange={(e) => setItems(items.map((i) => (i.id === id ? { ...i, text: e.target.value } : i)))} />
          </>
        ) : (
          <>
            <div className="kcard-top"><span className="kcard-group">Section {c.kicker}</span><span className="muted small">{Math.round(c.p * 100)}%</span></div>
            <a className="kcard-title" href={`#/p/${pid}/${c.id}`}>{c.title}</a>
            <span className="progress"><span style={{ width: `${Math.round(c.p * 100)}%` }} /></span>
          </>
        )}
        <div className="kcard-move">
          {(mobile || isPicked) ? others.map((o) => (
            <button type="button" key={o.id} className="link-btn" onClick={(e) => move(id, o.id, e)}>→ {o.title}</button>
          )) : <button type="button" className="link-btn kmove" onClick={() => setPicked(id)}>Move</button>}
        </div>
      </li>
    );
  };

  const doneCount = mode === 'tasks' ? shownItems.filter((i) => i.done).length : sectionCards.filter((s) => s.stage === 'done').length;
  const totalCount = mode === 'tasks' ? shownItems.length : sectionCards.length;

  return (
    <main className="section board-page">
      <div className="section-head">
        <p className="eyebrow">Planning board</p>
        <h1>Your board</h1>
        <p className="lede">See everything by stage. Drag cards between columns{mobile ? ' (or use the arrows)' : ''}; it’s the same list as your checklists, so changes show up everywhere.</p>
      </div>

      <div className="toolbar board-tools">
        <div className="seg">
          <button type="button" className={mode === 'tasks' ? 'on' : ''} onClick={() => setMode('tasks')}>Tasks</button>
          <button type="button" className={mode === 'sections' ? 'on' : ''} onClick={() => setMode('sections')}>Sections</button>
        </div>
        {mode === 'tasks' && (
          <>
            <select className="in" value={src} onChange={(e) => { setSrc(e.target.value); setGroup('All'); }} aria-label="Which list">
              {sources.map((s) => <option key={s.id} value={s.id}>{t(s.block.title)}{s.block.custom ? ` · ${s.sectionTitle}` : ''}</option>)}
            </select>
            <select className="in" value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Timeframe">
              <option value="All">All timeframes</option>
              {groups.map((g) => <option key={g} value={g}>{lbl(g)}{timeline?.current === g && source.block.timeline ? ' (now)' : ''}</option>)}
            </select>
          </>
        )}
        <span className="pill">{doneCount} / {totalCount} done</span>
      </div>

      {mobile && (
        <div className="seg kcol-tabs">
          {COLS.map((c) => <button type="button" key={c.id} className={mobileCol === c.id ? 'on' : ''} onClick={() => setMobileCol(c.id)}>{c.title} ({cardsFor(c.id).length})</button>)}
        </div>
      )}

      <div className="kanban">
        {COLS.filter((c) => !mobile || c.id === mobileCol).map((col) => (
          <section
            key={col.id}
            className={`kcol ${drag ? 'droppable' : ''}`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData('text/plain'); if (id) move(id, col.id, e); setDrag(null); }}
          >
            {!mobile && <h3 className="kcol-title">{col.title} <span className="muted">{cardsFor(col.id).length}</span></h3>}
            <ul className="kcards">
              {cardsFor(col.id).slice(0, showAll[col.id] ? 999 : 12).map((c) => renderCard(c, col.id))}
              {cardsFor(col.id).length > 12 && (
                <li><button type="button" className="link-btn" onClick={() => setShowAll({ ...showAll, [col.id]: !showAll[col.id] })}>{showAll[col.id] ? 'Show fewer' : `Show all ${cardsFor(col.id).length}`}</button></li>
              )}
              {!cardsFor(col.id).length && <li className="kempty">{col.id === 'done' ? 'Finished things land here' : 'Nothing here'}</li>}
            </ul>
            {mode === 'tasks' && col.id === 'todo' && (
              <form className="quick-add" onSubmit={addTask}>
                <input className="in" placeholder={`+ Add a task${group !== 'All' ? ` to ${group}` : ''}`} value={newText} onChange={(e) => setNewText(e.target.value)} />
              </form>
            )}
          </section>
        ))}
      </div>
    </main>
  );
}
