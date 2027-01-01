import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { celebrateBig, chime, setSound, soundOn } from '../lib/celebrate.js';
import { primeSpeech } from '../lib/speech.js';
import { unlockAudio } from '../voice/live/unlock.js';

const loadVoice = () => import('../voice/VoiceRoot.jsx');
const VoiceMode = lazy(loadVoice);
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase.js';
import { deletePlanner, inviteLink, unlinkPro, usePlanner } from '../lib/store.js';
import { SECTIONS, SECTION_PRESETS, CUSTOM_PART_TYPES, blockId, blockTitle, hiddenOf, isBlockHidden, makeCustomPart, newSectionId, sectionsOf, storeOf, visibleSections } from '../sections.js';
import { Logo } from '../components/Logo.jsx';
import { TrialBanner, TrialEnded, useTrialOver } from '../components/Trial.jsx';
import { planTimeline } from '../lib/timeline.js';
import { seedChecklist, ChecklistBlock, CompareBlock, FieldsBlock, ListBlock, NotesBlock, PaletteBlock } from '../components/blocks.jsx';
import { GuestsBlock, guestStats } from '../components/Guests.jsx';
import { BudgetBlock, budgetTotals } from '../components/Budget.jsx';
import { SeatingBlock } from '../components/Seating.jsx';
import { MoodboardBlock } from '../components/Moodboard.jsx';
import { AutoTextarea, Block, BlockCtx, ConfirmBtn, money, openBus, useIsMobile } from '../components/inputs.jsx';
import { AestheticBlock } from '../components/Aesthetic.jsx';
import Board from './Board.jsx';
import { go } from '../lib/route.js';
import { spotlight } from '../lib/spotlight.js';


const isFilled = (v) => {
  if (v == null || v === '' || v === false) return false;
  if (Array.isArray(v)) return v.some(isFilled);
  if (typeof v === 'object') return Object.entries(v).some(([k, x]) => k !== 'id' && isFilled(x));
  return true;
};

export function sectionProgress(section, data = {}) {
  const blocks = section.blocks.filter((b) => b.type !== 'moodboard' && b.type !== 'aesthetic' && !isBlockHidden(data, section.id, b));
  if (!blocks.length) return 0;
  let score = 0;
  for (const b of blocks) {
    const [s, k] = storeOf(section, b);
    const v = data[s]?.[k];
    if (b.type === 'checklist' && Array.isArray(v)) score += v.length ? v.filter((i) => i.done).length / v.length : 0;
    else if (b.type === 'list' && b.seed && Array.isArray(v)) score += v.some((r) => Object.entries(r).some(([kk, x]) => !['id', ...Object.keys(b.seed[0] || {})].includes(kk) && isFilled(x))) ? 1 : 0;
    else if (b.type === 'budget') score += Number(v?.total) > 0 ? 1 : 0;
    else score += isFilled(v) ? 1 : 0;
  }
  return score / blocks.length;
}

const STATUS = { saved: 'All changes saved', pending: 'Saving soon…', saving: 'Saving…', offline: 'Offline: will save when you reconnect', error: 'Could not save. Retrying when you edit again.' };

export default function Planner({ pid, sectionId = 'home', user, isStudio }) {
  const { planner, error, status, update: rawUpdate, updateMeta, flush } = usePlanner(pid);
  const lastLocal = useRef(0);
  const update = useCallback((...a) => { lastLocal.current = Date.now(); rawUpdate(...a); }, [rawUpdate]);
  const [sound, setSoundState] = useState(soundOn);
  const [voice, setVoice] = useState(false);
  // Load voice mode quietly in the background so it opens instantly when tapped.
  useEffect(() => { const id = setTimeout(() => { loadVoice().catch(() => {}); }, 2500); return () => clearTimeout(id); }, []);
  const dataRef = useRef(null);
  // Celebrate when one of *your* edits completes a section or passes a milestone.
  const prevProg = useRef(null);
  useEffect(() => {
    if (!planner) return;
    const d = planner.data || {};
    const vis = visibleSections(d);
    const per = Object.fromEntries(vis.map((s) => [s.id, sectionProgress(s, d)]));
    const overall = vis.length ? Object.values(per).reduce((a, b) => a + b, 0) / vis.length : 0;
    const prev = prevProg.current;
    prevProg.current = { per, overall };
    if (!prev || Date.now() - lastLocal.current > 4000) return;
    const done = vis.find((s) => per[s.id] >= 0.99 && (prev.per[s.id] ?? 1) < 0.99);
    const mile = [0.25, 0.5, 0.75, 1].find((m) => overall >= m - 0.001 && prev.overall < m - 0.001);
    if (mile) celebrateBig(mile === 1 ? 'Your planner is complete!' : `${Math.round(mile * 100)}% of your planner done`, mile === 1 ? 'Every section finished. Now enjoy the day.' : 'Look how far you’ve come.');
    else if (done) celebrateBig(`${done.title}: complete`, 'One more part of your day, all planned.');
  }, [planner]);
  const trialOver = useTrialOver(planner?.trialEndsAt);
  const [navOpen, setNavOpen] = useState(false);
  const t = useCallback((s) => (typeof s === 'string' && planner ? s.replace(/\{A\}/g, planner.nameA || 'Partner 1').replace(/\{B\}/g, planner.nameB || 'Partner 2') : s), [planner]);
  const timeline = useMemo(() => planTimeline(planner), [planner?.weddingDate, planner?.dateSetAt, planner?.createdAt]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setNavOpen(false); }, [sectionId]);
  useEffect(() => {
    if (planner) document.title = `${planner.nameA} & ${planner.nameB} · Wedding Planner`;
  }, [planner]);

  if (error) {
    return (
      <div className="center-page">
        <Logo />
        <p>{error === 'permission-denied' || error === 'not-found' ? 'This planner was not found, or you do not have access to it.' : `Something went wrong (${error}).`}</p>
        <a className="btn" href="#/">Back to my planners</a>
      </div>
    );
  }
  if (!planner) return <div className="center-page"><Logo /><p className="muted">Opening your planner…</p></div>;
  // A lead's trial ran out: locked (the rules refuse edits too) until the studio unlocks it.
  if (trialOver && !isStudio) return <TrialEnded names={`${planner.nameA} & ${planner.nameB}`} />;

  const data = planner.data || {};
  dataRef.current = data;
  const hidden = hiddenOf(data);
  const allSections = sectionsOf(data);
  const shownSections = visibleSections(data);
  const section = shownSections.find((s) => s.id === sectionId) || allSections.find((s) => s.id === sectionId);
  const hiddenCount = allSections.length - shownSections.length;
  const mine = makeCustomizer(data, update, allSections);
  const setHidden = (kind, key, on) => {
    const next = { sections: { ...hidden.sections }, blocks: { ...hidden.blocks } };
    if (on) next[kind][key] = true; else delete next[kind][key];
    update('prefs', 'hidden', next);
  };
  const ctxHide = { hidden, setHidden, showAll: () => update('prefs', 'hidden', { sections: {}, blocks: {} }), mine, allSections };
  // A wedding planner linked to this couple.
  const isPro = (planner.proUids || []).includes(user.uid);

  return (
    <div className={`app ${voice ? 'voice-open' : ''}`}>
      <aside className={`sidebar ${navOpen ? 'open' : ''}`}>
        <Logo small />
        <a className={`couple ${sectionId === 'home' ? 'active' : ''}`} href={`#/p/${pid}`}>
          <span className="names">{planner.nameA} &amp; {planner.nameB}</span>
          <span className="muted">{planner.weddingDate ? new Date(`${planner.weddingDate}T12:00`).toLocaleDateString(undefined, { dateStyle: 'long' }) : 'Overview'}</span>
        </a>
        <a className={`board-link ${sectionId === 'board' ? 'active' : ''}`} href={`#/p/${pid}/board`}>▦ Planning board</a>
        <nav>
          {shownSections.map((s) => {
            const p = sectionProgress(s, data);
            return (
              <a key={s.id} href={`#/p/${pid}/${s.id}`} className={s.id === sectionId ? 'active' : ''}>
                <span className="num">{s.kicker}</span>
                <span className="label">{s.title}</span>
                <span className={`dot ${p >= 0.99 ? 'full' : p > 0 ? 'some' : ''}`} aria-label={`${Math.round(p * 100)}% started`} />
              </a>
            );
          })}
        </nav>
        <div className="side-foot">
          <a href={`#/p/${pid}/customize`} className={sectionId === 'customize' ? 'active' : ''}>Reorder &amp; customize{hiddenCount ? ` (${hiddenCount} hidden)` : ''}</a>
          <a href={`#/p/${pid}/settings`} className={sectionId === 'settings' ? 'active' : ''}>Settings &amp; sharing</a>
          {isPro && <a href="#/">My couples</a>}
          {isStudio && <a href="#/studio">Studio view</a>}
          <button type="button" className="link-btn" onClick={async () => { await flush(); signOut(auth); }}>Sign out</button>
        </div>
      </aside>
      {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} />}

      <div className="main">
        <header className="mainbar">
          <button type="button" className="menu-btn" onClick={() => setNavOpen(true)} aria-label="Open menu">☰</button>
          <span className={`save-status ${status}`} role="status">{STATUS[status]}</span>
          <button
            type="button" className="voice-btn" aria-pressed={voice}
            onClick={() => {
              // Unlock speech (iPhone and Chrome both want it to start from a tap).
              if (!voice) { unlockAudio(); primeSpeech(); }
              setVoice(!voice);
            }}
          >
            <span className="voice-btn-dot" aria-hidden="true" />{voice ? 'Voice on' : 'Talk it through'}
          </button>
          <button type="button" className="link-btn sound-btn" onClick={() => { setSound(!sound); setSoundState(!sound); }} title="Celebration sounds" aria-pressed={sound}>{sound ? '♪ Sound on' : '♪ Sound off'}</button>
          <button type="button" className="link-btn print-btn" onClick={() => window.print()}>Print</button>
        </header>

        {planner.trialEndsAt && !isStudio && <TrialBanner endsAt={planner.trialEndsAt} />}
        {planner.draft && <DraftBanner planner={planner} pid={pid} />}
        {sectionId === 'home' && <Dashboard planner={planner} pid={pid} t={t} timeline={timeline} />}
        {sectionId === 'board' && <Board planner={planner} pid={pid} update={update} t={t} timeline={timeline} progressOf={(s) => sectionProgress(s, data)} />}
        {sectionId === 'customize' && <Customize pid={pid} t={t} {...ctxHide} />}
        {sectionId === 'settings' && <Settings planner={planner} pid={pid} updateMeta={updateMeta} user={user} isPro={isPro} />}
        <TabBar pid={pid} sectionId={sectionId} openMenu={() => setNavOpen(true)} />
        {voice && (
          <Suspense fallback={null}>
            <VoiceMode
              onClose={() => setVoice(false)}
              api={{
                pid, planner, t, timeline, update,
                getData: () => dataRef.current,
                sections: () => visibleSections(dataRef.current || {}),
                progressOf: (s) => sectionProgress(s, dataRef.current || {}),
                goSection: (id) => { if (sectionId !== id) go(`/p/${pid}/${id}`); },
                allSections: () => sectionsOf(dataRef.current || {}),
                // Pages that aren't sections: home (overview), board, customize, settings.
                goPlace: (place) => { const to = place === 'home' ? 'home' : place; if (sectionId !== to) go(to === 'home' ? `/p/${pid}` : `/p/${pid}/${to}`); },
                // Point at something on the page now on screen (after any navigation has happened).
                spotlight: (spot) => setTimeout(() => {
                  const id = window.location.hash.split('/')[3];
                  const sec = id ? sectionsOf(dataRef.current || {}).find((x) => x.id === id) : null;
                  spotlight(spot, { section: sec, blockId, isHidden: (b) => isBlockHidden(dataRef.current || {}, sec.id, b) });
                }, 300),
                focusBlock: (secId, b) => setTimeout(() => {
                  const bid = blockId(b);
                  openBus.dispatchEvent(new CustomEvent('set', { detail: { ids: [`${secId}:${bid}`], open: true } }));
                  setTimeout(() => document.getElementById(`b-${secId}-${bid}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
                }, 120),
                celebrate: () => chime('task'),
              }}
            />
          </Suspense>
        )}
        {section && (
          <main className="section" key={section.id}>
            <div className="section-head">
              <div className="section-head-top">
                <p className="eyebrow">Section {section.kicker}</p>
                <span className="row-btns">
                  {section.custom && <ConfirmBtn label="Delete section" confirm="Delete this section and everything in it?" onConfirm={() => { mine.deleteSection(section.id); go(`/p/${pid}`); }} />}
                  {!hidden.sections[section.id] && <button type="button" className="link-btn" onClick={() => { setHidden('sections', section.id, true); go(`/p/${pid}`); }} title="Hide this section from your planner. Nothing is deleted.">Hide section</button>}
                </span>
              </div>
              {section.custom ? (
                <>
                  <input className="h1-in" value={section.title} placeholder="Name this section" aria-label="Section name" onChange={(e) => mine.renameSection(section.id, { title: e.target.value })} />
                  <AutoTextarea className="in bare lede-in" minRows={1} value={section.intro} placeholder="A line about what this section is for (optional)" onChange={(v) => mine.renameSection(section.id, { intro: v })} />
                </>
              ) : (
                <>
                  <h1>{section.title}</h1>
                  <p className="lede">{section.intro}</p>
                </>
              )}
            </div>
            {hidden.sections[section.id] && (
              <div className="hidden-banner">
                <span>This section is hidden from your planner. Everything in it is kept.</span>
                <button type="button" className="btn ghost" onClick={() => setHidden('sections', section.id, false)}>Show it again</button>
              </div>
            )}
            <SectionJump section={section} t={t} data={data} />
            {section.custom && !section.blocks.length && <p className="empty-note muted">Your own section. Add a checklist, a list or notes below to get started.</p>}
            {section.blocks.map((b, i) => {
              if (isBlockHidden(data, section.id, b)) return null;
              const shownIds = section.blocks.filter((x) => !isBlockHidden(data, section.id, x)).map(blockId);
              const [s, k] = storeOf(section, b);
              const props = { block: b, t, timeline, value: data[s]?.[k], onChange: (v) => update(s, k, v) };
              const key = `${b.type}-${k || i}`;
              const hideKey = `${section.id}:${blockId(b)}`;
              const bid = blockId(b);
              const ctx = {
                sectionId: section.id, index: i, bid, onHide: () => setHidden('blocks', hideKey, true),
                onMove: (dir) => mine.moveBlock(section, bid, dir, shownIds),
                canUp: shownIds[0] !== bid, canDown: shownIds[shownIds.length - 1] !== bid,
                onDelete: b.custom ? () => mine.deletePart(section.id, b.k) : null,
              };
              return <BlockCtx.Provider key={key} value={ctx}>{(() => { switch (b.type) {
                case 'fields': return <FieldsBlock key={key} {...props} />;
                case 'notes': return <NotesBlock key={key} {...props} />;
                case 'list': return <ListBlock key={key} {...props} />;
                case 'checklist': return <ChecklistBlock key={key} {...props} />;
                case 'compare': return <CompareBlock key={key} {...props} />;
                case 'palette': return <PaletteBlock key={key} {...props} />;
                case 'guests': {
                  const seatK = b.custom ? section.blocks.find((x) => x.custom && x.type === 'seating')?.k : null;
                  return <GuestsBlock key={key} {...props} planner={planner} tables={b.custom ? (seatK ? data[section.id]?.[seatK] : []) : data.seating?.tables} />;
                }
                case 'budget': return <BudgetBlock key={key} {...props} fileName={`${planner.nameA}-${planner.nameB}${b.custom ? `-${b.title}` : ''}`} />;
                case 'seating': {
                  const own = section.custom || b.custom ? section.blocks.find((x) => x.custom && x.type === 'guests') : null;
                  return <SeatingBlock key={key} {...props} ownGuests={!!own} guests={own ? data[section.id]?.[own.k] : data.guests?.list} />;
                }
                case 'moodboard': return <MoodboardBlock key={key} {...props} pid={pid} />;
                case 'aesthetic': return <AestheticBlock key={key} pid={pid} data={data.inspiration} update={update} />;
                default: return null;
              } })()}</BlockCtx.Provider>;
            })}
            <HiddenParts section={section} data={data} t={t} setHidden={setHidden} />
            <AddPart onAdd={(type, title) => mine.addPart(section.id, type, title)} />
            <SectionPager pid={pid} id={section.id} list={shownSections} />
          </main>
        )}
      </div>
    </div>
  );
}

function HiddenParts({ section, data, t, setHidden }) {
  const parts = section.blocks.filter((b) => isBlockHidden(data, section.id, b));
  if (!parts.length) return null;
  return (
    <div className="hidden-parts">
      <span className="lbl">Hidden here ({parts.length})</span>
      {parts.map((b) => (
        <button type="button" key={blockId(b)} className="hidden-chip" onClick={() => setHidden('blocks', `${section.id}:${blockId(b)}`, false)} title="Show this again">
          {t(blockTitle(b))} <span>Show</span>
        </button>
      ))}
    </div>
  );
}

// Couples' own order, sections and parts. Everything lives in data.prefs, so it
// syncs to a partner and costs nothing extra (still one document per couple).
const moveIn = (ids, id, dir, among = ids) => {
  const vi = among.indexOf(id); const target = among[vi + dir];
  if (vi < 0 || target == null) return ids;
  const next = ids.filter((x) => x !== id);
  const ti = next.indexOf(target);
  next.splice(dir > 0 ? ti + 1 : ti, 0, id);
  return next;
};
function makeCustomizer(data, update, allSections) {
  const p = data.prefs || {};
  const custom = p.custom || [];
  const extra = p.extra || {};
  return {
    setOrder: (ids) => update('prefs', 'order', ids),
    moveSection: (id, dir) => update('prefs', 'order', moveIn(allSections.map((s) => s.id), id, dir)),
    moveBlock: (section, bid, dir, among) => update('prefs', 'blockOrder', { ...(p.blockOrder || {}), [section.id]: moveIn(section.blocks.map(blockId), bid, dir, among) }),
    setBlockOrder: (secId, ids) => update('prefs', 'blockOrder', { ...(p.blockOrder || {}), [secId]: ids }),
    addSection: (title, presetId = 'blank') => {
      const id = newSectionId();
      const preset = SECTION_PRESETS.find((x) => x.id === presetId) || SECTION_PRESETS[0];
      update('prefs', 'custom', [...custom, { id, title: title || (preset.id === 'event' ? 'Our other ceremony' : 'My section'), intro: '' }]);
      if (preset.parts.length) update('prefs', 'extra', { ...extra, [id]: preset.parts.map(([type, name]) => makeCustomPart(type, name)) });
      return id;
    },
    renameSection: (id, patch) => update('prefs', 'custom', custom.map((c) => (c.id === id ? { ...c, ...patch } : c))),
    deleteSection: (id) => update('prefs', 'custom', custom.filter((c) => c.id !== id)),
    addPart: (secId, type, title) => update('prefs', 'extra', { ...extra, [secId]: [...(extra[secId] || []), makeCustomPart(type, title)] }),
    renamePart: (secId, k, title) => update('prefs', 'extra', { ...extra, [secId]: (extra[secId] || []).map((b) => (b.k === k ? { ...b, title } : b)) }),
    deletePart: (secId, k) => update('prefs', 'extra', { ...extra, [secId]: (extra[secId] || []).filter((b) => b.k !== k) }),
  };
}

function AddPart({ onAdd }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState('checklist');
  const [title, setTitle] = useState('');
  if (!open) return <button type="button" className="add-part-btn" onClick={() => setOpen(true)}>+ Add your own part to this section</button>;
  return (
    <form className="add-part" onSubmit={(e) => { e.preventDefault(); onAdd(type, title.trim()); setTitle(''); setOpen(false); }}>
      <p className="lbl">Add your own part</p>
      <div className="part-types" role="radiogroup" aria-label="Kind of part">
        {CUSTOM_PART_TYPES.map((x) => (
          <button type="button" role="radio" aria-checked={type === x.type} key={x.type} className={type === x.type ? 'on' : ''} onClick={() => setType(x.type)}>
            <strong>{x.label}</strong><span>{x.hint}</span>
          </button>
        ))}
      </div>
      <div className="add-part-row">
        <input className="in" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Name it, e.g. Welcome bags" aria-label="Part name" />
        <button className="btn" type="submit">Add</button>
        <button type="button" className="link-btn" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

function Customize({ pid, t, hidden, setHidden, showAll, mine, allSections }) {
  const [open, setOpen] = useState(null);
  const [drag, setDrag] = useState(null);
  const [over, setOver] = useState(null);
  const [newTitle, setNewTitle] = useState('');
  const [preset, setPreset] = useState('event');
  useEffect(() => {
    if (!sessionStorage.getItem('rj-add-section')) return;
    sessionStorage.removeItem('rj-add-section');
    const el = document.getElementById('add-section');
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); el?.querySelector('input')?.focus({ preventScroll: true });
  }, []);
  const anyHidden = Object.keys(hidden.sections).length + Object.keys(hidden.blocks).length;
  const ids = allSections.map((s) => s.id);
  const drop = (target) => {
    if (!drag || drag === target) return;
    const next = ids.filter((x) => x !== drag);
    next.splice(next.indexOf(target) + (ids.indexOf(drag) < ids.indexOf(target) ? 1 : 0), 0, drag);
    mine.setOrder(next); setDrag(null); setOver(null);
  };
  return (
    <main className="section">
      <div className="section-head">
        <p className="eyebrow">Your planner, your way</p>
        <h1>Reorder &amp; customize</h1>
        <p className="lede">Put sections in the order that suits you, hide what you won’t need, and add your own. Hiding never deletes anything: switch it back on any time and everything you wrote is still there.</p>
      </div>
      <div className="row-btns cz-top">
        {anyHidden > 0 && <button type="button" className="btn ghost" onClick={showAll}>Show everything again</button>}
      </div>
      <ul className="customize">
        {allSections.map((s, si) => {
          const secHidden = !!hidden.sections[s.id];
          const parts = s.blocks.filter((b) => b.title || ['aesthetic', 'seating', 'guests'].includes(b.type));
          const partIds = parts.map(blockId);
          const partsHidden = parts.filter((b) => hidden.blocks[`${s.id}:${blockId(b)}`]).length;
          return (
            <li
              key={s.id} className={`${secHidden ? 'off' : ''} ${over === s.id && drag !== s.id ? 'drop-here' : ''} ${drag === s.id ? 'dragging' : ''}`}
              draggable={open !== s.id} onDragStart={(e) => { setDrag(s.id); e.dataTransfer.effectAllowed = 'move'; }}
              onDragOver={(e) => { if (drag) { e.preventDefault(); setOver(s.id); } }} onDragLeave={() => setOver(null)}
              onDrop={(e) => { e.preventDefault(); drop(s.id); }} onDragEnd={() => { setDrag(null); setOver(null); }}
            >
              <div className="cz-row">
                <span className="grip" aria-hidden="true" title="Drag to reorder">⋮⋮</span>
                <label className="switch">
                  <input type="checkbox" checked={!secHidden} onChange={(e) => setHidden('sections', s.id, !e.target.checked)} aria-label={`Show ${s.title}`} />
                  <span />
                </label>
                <a className="cz-title" href={`#/p/${pid}/${s.id}`}>{s.title}{s.custom && <span className="mine-tag">Yours</span>}</a>
                <span className="muted small cz-status">{secHidden ? 'Hidden' : partsHidden ? `${partsHidden} part${partsHidden > 1 ? 's' : ''} hidden` : ''}</span>
                <button type="button" className="link-btn" onClick={() => setOpen(open === s.id ? null : s.id)}>{open === s.id ? 'Done' : 'Parts'}</button>
                <span className="move-btns">
                  <button type="button" className="icon-btn" disabled={si === 0} onClick={() => mine.moveSection(s.id, -1)} aria-label={`Move ${s.title} up`}>↑</button>
                  <button type="button" className="icon-btn" disabled={si === allSections.length - 1} onClick={() => mine.moveSection(s.id, 1)} aria-label={`Move ${s.title} down`}>↓</button>
                </span>
              </div>
              {open === s.id && (
                <div className="cz-parts-wrap">
                  {parts.length ? (
                    <ul className="cz-parts">
                      {parts.map((b, bi) => {
                        const k = `${s.id}:${blockId(b)}`;
                        const reorder = (dir) => mine.setBlockOrder(s.id, moveIn(s.blocks.map(blockId), blockId(b), dir, partIds));
                        return (
                          <li key={k}>
                            <label className="switch small">
                              <input type="checkbox" checked={!hidden.blocks[k]} disabled={secHidden} onChange={(e) => setHidden('blocks', k, !e.target.checked)} aria-label={`Show ${t(blockTitle(b))}`} />
                              <span />
                            </label>
                            {b.custom
                              ? <input className="in bare cz-part-name" value={b.title} onChange={(e) => mine.renamePart(s.id, b.k, e.target.value)} aria-label="Part name" />
                              : <span className="cz-part-name">{t(blockTitle(b))}</span>}
                            {b.custom && <ConfirmBtn label="Delete" confirm="Delete?" onConfirm={() => mine.deletePart(s.id, b.k)} />}
                            <span className="move-btns">
                              <button type="button" className="icon-btn" disabled={bi === 0} onClick={() => reorder(-1)} aria-label="Move up">↑</button>
                              <button type="button" className="icon-btn" disabled={bi === parts.length - 1} onClick={() => reorder(1)} aria-label="Move down">↓</button>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : <p className="muted small">No parts yet.</p>}
                  <AddPart onAdd={(type, title) => mine.addPart(s.id, type, title)} />
                  {s.custom && <div className="cz-delete"><ConfirmBtn label="Delete this section" confirm="Delete this section and everything in it?" onConfirm={() => mine.deleteSection(s.id)} /></div>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <form className="add-section" id="add-section" onSubmit={(e) => { e.preventDefault(); const id = mine.addSection(newTitle.trim(), preset); setNewTitle(''); go(`/p/${pid}/${id}`); }}>
        <p className="lbl">Something we haven’t covered? Add your own section</p>
        <p className="muted small">Use every tool in the planner: checklists, budgets, guest lists, seating, schedules, mood boards and more. Great for a traditional ceremony on another day, a welcome party or a honeymoon.</p>
        <div className="part-types presets" role="radiogroup" aria-label="Start from">
          {SECTION_PRESETS.map((x) => (
            <button type="button" role="radio" aria-checked={preset === x.id} key={x.id} className={preset === x.id ? 'on' : ''} onClick={() => setPreset(x.id)}>
              <strong>{x.label}</strong><span>{x.hint}</span>
            </button>
          ))}
        </div>
        <div className="add-part-row">
          <input className="in" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Name your own section, e.g. Welcome party" aria-label="New section name" />
          <button className="btn" type="submit">Add a section</button>
        </div>
      </form>
    </main>
  );
}

function SectionJump({ section, t, data }) {
  const titled = section.blocks.map((b) => ({ i: blockId(b), b, title: b.title || (b.type === 'aesthetic' ? 'Your aesthetic' : b.type === 'seating' ? 'Seating chart' : b.type === 'budget' ? 'Budget' : '') })).filter((x) => x.title && !isBlockHidden(data, section.id, x.b));
  if (titled.length < 3) return null;
  const go = (i) => {
    openBus.dispatchEvent(new CustomEvent('set', { detail: { ids: [`${section.id}:${i}`], open: true } }));
    setTimeout(() => document.getElementById(`b-${section.id}-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
  };
  return (
    <div className="jump">
      <div className="jump-chips">
        {titled.map((b) => <button type="button" key={b.i} onClick={() => go(b.i)}>{t(b.title)}</button>)}
      </div>
      <div className="jump-all">
        <button type="button" className="link-btn" onClick={() => openBus.dispatchEvent(new CustomEvent('set', { detail: { ids: titled.map((b) => `${section.id}:${b.i}`), open: true } }))}>Open all</button>
        <button type="button" className="link-btn" onClick={() => openBus.dispatchEvent(new CustomEvent('set', { detail: { ids: titled.map((b) => `${section.id}:${b.i}`), open: false } }))}>Close all</button>
      </div>
    </div>
  );
}

function TabBar({ pid, sectionId, openMenu }) {
  const mobile = useIsMobile();
  if (!mobile) return null;
  const tabs = [
    ['home', 'Home', '⌂'], ['board', 'Board', '▦'], ['overview', 'Checklist', '✓'], ['guests', 'Guests', '♡'],
  ];
  return (
    <nav className="tabbar">
      {tabs.map(([id, label, icon]) => (
        <a key={id} href={id === 'home' ? `#/p/${pid}` : `#/p/${pid}/${id}`} className={sectionId === id ? 'on' : ''}><span>{icon}</span>{label}</a>
      ))}
      <button type="button" onClick={openMenu}><span>☰</span>All</button>
    </nav>
  );
}

function SectionPager({ pid, id, list }) {
  const i = list.findIndex((s) => s.id === id);
  const prev = i >= 0 ? list[i - 1] : null; const next = i >= 0 ? list[i + 1] : null;
  return (
    <nav className="pager">
      {prev ? <a href={`#/p/${pid}/${prev.id}`}>← {prev.title}</a> : <a href={`#/p/${pid}`}>← Overview</a>}
      {next && <a href={`#/p/${pid}/${next.id}`}>{next.title} →</a>}
    </nav>
  );
}

function daysUntil(date) {
  if (!date) return null;
  const d = new Date(`${date}T00:00`); const now = new Date(); now.setHours(0, 0, 0, 0);
  return Math.round((d - now) / 86400000);
}

function Dashboard({ planner, pid, t, timeline }) {
  const data = planner.data || {};
  const days = daysUntil(planner.weddingDate);
  const checklist = data.overview?.checklist;
  const done = checklist ? checklist.filter((i) => i.done).length : 0;
  const totalTasks = checklist ? checklist.length : SECTIONS.find((s) => s.id === 'overview').blocks[0].groups.reduce((a, [, items]) => a + items.length, 0);
  const g = guestStats(data.guests?.list);
  const b = budgetTotals(data.budget?.plan);
  // Next up: unfinished tasks from stages that are due now or overdue first.
  const nextTasks = (checklist || seedChecklist(SECTIONS.find((s) => s.id === 'overview').blocks.find((x) => x.timeline), t)).filter((i) => !i.done)
    .map((i, n) => ({ i, n, s: timeline.stage(i.g) }))
    .sort((x, y) => ((y.s?.past || y.s?.current ? 1 : 0) - (x.s?.past || x.s?.current ? 1 : 0)) || x.n - y.n)
    .slice(0, 5).map((x) => x.i);

  const upcoming = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const items = [
      ...(data.overview?.keyDates || []).filter((r) => r.date).map((r) => ({ date: r.date, time: r.time, what: r.event, where: r.address })),
      ...(data.overview?.appointments || []).filter((r) => r.date).map((r) => ({ date: r.date, time: r.time, what: r.service, where: r.company })),
      ...b.upcoming.map((r) => ({ date: r.due, what: `Payment due: ${r.name}`, where: r.vendor })),
    ];
    return items.filter((x) => x.date >= today).sort((x, y) => (x.date + (x.time || '') < y.date + (y.time || '') ? -1 : 1)).slice(0, 6);
  }, [data, b.upcoming]);

  return (
    <main className="section dashboard">
      <div className="hero">
        <p className="eyebrow">The wedding of</p>
        <h1>{planner.nameA} <em>&amp;</em> {planner.nameB}</h1>
        <p className="lede">
          {planner.weddingDate ? new Date(`${planner.weddingDate}T12:00`).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }) : 'Your date is still to be set'}
          {planner.location ? ` · ${planner.location}` : ''}
        </p>
        {days != null && days >= 0 && <p className="countdown"><strong>{days}</strong> {days === 1 ? 'day' : 'days'} to go</p>}
        {days != null && days < 0 && <p className="countdown">Married! Congratulations.</p>}
      </div>

      <ProgressHero data={data} done={done} totalTasks={totalTasks} />

      <div className="stats dash-stats">
        <a href={`#/p/${pid}/overview`}><strong>{done}/{totalTasks}</strong><span>Tasks done</span></a>
        <a href={`#/p/${pid}/guests`}><strong>{g.total}</strong><span>Guests ({g.attending} attending)</span></a>
        <a href={`#/p/${pid}/budget`}><strong>{b.total ? money(b.total) : '—'}</strong><span>{b.total ? `${money(b.actual || b.est)} planned` : 'Set your budget'}</span></a>
        <a href={`#/p/${pid}/seating`}><strong>{(data.seating?.tables || []).length}</strong><span>Tables</span></a>
      </div>

      <div className="dash-cols">
        <Block title="Coming up">
          {upcoming.length ? (
            <ul className="upcoming">
              {upcoming.map((u, i) => (
                <li key={i}><span className="date">{new Date(`${u.date}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}{u.time ? ` · ${u.time}` : ''}</span><span>{u.what}</span><span className="muted">{u.where}</span></li>
              ))}
            </ul>
          ) : <p className="muted">Add key dates, appointments and payment due dates and they will show up here.</p>}
        </Block>
        <Block title="Next on your list">
          {nextTasks.length ? (
            <ul className="next-tasks">{nextTasks.map((x) => <li key={x.id}><span className="muted">{timeline.label(x.g)}</span> {x.text}</li>)}</ul>
          ) : <p className="muted"><a href={`#/p/${pid}/overview`}>Open your planning checklist</a> to get started.</p>}
        </Block>
      </div>

      <h2 className="sec-title">Your planner <span className="sec-links"><a className="link-btn" href={`#/p/${pid}/customize`}>Reorder &amp; customize{sectionsOf(data).length - visibleSections(data).length ? ` (${sectionsOf(data).length - visibleSections(data).length} hidden)` : ''}</a><a className="link-btn" href={`#/p/${pid}/customize`} onClick={() => sessionStorage.setItem('rj-add-section', '1')}>+ Add a section</a><a className="link-btn" href={`#/p/${pid}/board`}>Board view</a></span></h2>
      <div className="section-grid">
        {visibleSections(data).map((s) => {
          const p = sectionProgress(s, data);
          return (
            <a key={s.id} href={`#/p/${pid}/${s.id}`} className="section-card">
              <span className="num">{s.kicker}</span>
              <span className="title">{s.title}</span>
              <span className="progress"><span style={{ width: `${Math.round(p * 100)}%` }} /></span>
            </a>
          );
        })}
      </div>
    </main>
  );
}

const MILESTONES = [
  [0, 'Just getting started', 'Every plan begins with a single tick.'],
  [0.1, 'Finding your rhythm', 'Lovely start. Keep going.'],
  [0.25, 'A quarter of the way', 'The big pieces are coming together.'],
  [0.5, 'Halfway there', 'Half of your planner, done.'],
  [0.75, 'Nearly there', 'The finishing touches are in sight.'],
  [0.99, 'Ready to say I do', 'Everything is planned. Enjoy it.'],
];

function Ring({ value, size = 168, stroke = 6, children }) {
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${Math.round(value * 100)}% complete`}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line-2)" strokeWidth={stroke} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--accent)" strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, value))} transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className="ring-fill"
        />
      </svg>
      <div className="ring-in">{children}</div>
    </div>
  );
}

function ProgressHero({ data, done, totalTasks }) {
  const vis = visibleSections(data);
  const per = vis.map((s) => sectionProgress(s, data));
  const overall = per.length ? per.reduce((a, b) => a + b, 0) / per.length : 0;
  const complete = per.filter((p) => p >= 0.99).length;
  const started = per.filter((p) => p > 0).length;
  const stage = [...MILESTONES].reverse().find(([m]) => overall >= m) || MILESTONES[0];
  const next = [0.25, 0.5, 0.75, 1].find((m) => overall < m - 0.001);
  return (
    <div className="progress-hero">
      <Ring value={overall}>
        <strong>{Math.round(overall * 100)}<small>%</small></strong>
        <span>planned</span>
      </Ring>
      <div className="ph-text">
        <p className="eyebrow">Your progress</p>
        <h3>{stage[1]}</h3>
        <p className="muted">{stage[2]}</p>
        <div className="ph-bars">
          <div>
            <span className="lbl">Checklist</span>
            <span className="progress"><span style={{ width: `${totalTasks ? (done / totalTasks) * 100 : 0}%` }} /></span>
            <span className="ph-num">{done} of {totalTasks} tasks</span>
          </div>
          <div>
            <span className="lbl">Sections</span>
            <span className="progress"><span style={{ width: `${vis.length ? (complete / vis.length) * 100 : 0}%` }} /></span>
            <span className="ph-num">{complete} complete · {started} started</span>
          </div>
        </div>
        {next && <p className="ph-next">Next milestone: {Math.round(next * 100)}%</p>}
      </div>
    </div>
  );
}

// Shown while a wedding planner's setup is waiting for the couple to take it over.
function DraftBanner({ planner, pid }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="draft-banner">
      <p><strong>Waiting for {planner.nameA} &amp; {planner.nameB} to join.</strong> <span className="muted">Send them their invite link. They’ll own this planner once they join.</span></p>
      <span className="row-btns">
        <button type="button" className="btn ghost" onClick={() => { navigator.clipboard?.writeText(inviteLink(planner.joinCode)); setCopied(true); setTimeout(() => setCopied(false), 2500); }}>{copied ? 'Link copied' : 'Copy invite link'}</button>
        <a className="link-btn" href={`#/p/${pid}/settings`}>Settings</a>
      </span>
    </div>
  );
}

function Settings({ planner, pid, updateMeta, user, isPro }) {
  const [form, setForm] = useState({ nameA: planner.nameA, nameB: planner.nameB, weddingDate: planner.weddingDate || '', location: planner.location || '' });
  const [saved, setSaved] = useState(false);
  const [proErr, setProErr] = useState('');
  const link = inviteLink(planner.joinCode);
  const pros = (planner.proUids || []).map((uid) => ({ uid, ...(planner.pros?.[uid] || {}) }));
  const removePro = async (uid) => {
    setProErr('');
    try { await unlinkPro(pid, uid); if (uid === user.uid) go('/'); } catch (e) { setProErr(e.message); }
  };
  const f = (k) => ({ value: form[k], onChange: (e) => { setForm({ ...form, [k]: e.target.value }); setSaved(false); } });
  const backup = () => {
    const blob = new Blob([JSON.stringify({ ...planner, exportedAt: new Date().toISOString() }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `wedding-planner-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  };
  return (
    <main className="section">
      <div className="section-head"><p className="eyebrow">Settings</p><h1>Settings &amp; sharing</h1></div>
      <Block title="Your wedding">
        <form className="form-grid" onSubmit={async (e) => { e.preventDefault(); await updateMeta(form.weddingDate !== (planner.weddingDate || '') ? { ...form, dateSetAt: new Date().toISOString().slice(0, 10) } : form); setSaved(true); }}>
          <label className="fld"><span className="lbl">First name</span><input className="in" required {...f('nameA')} /></label>
          <label className="fld"><span className="lbl">Partner’s first name</span><input className="in" required {...f('nameB')} /></label>
          <label className="fld"><span className="lbl">Wedding date</span><input className="in" type="date" {...f('weddingDate')} /></label>
          <label className="fld"><span className="lbl">Where</span><input className="in" {...f('location')} /></label>
          <div className="wide"><button className="btn" type="submit">Save</button> {saved && <span className="muted">Saved</span>}</div>
        </form>
      </Block>
      <Block
        title={planner.draft ? 'Invite the couple' : 'Invite your partner'}
        hint={planner.draft
          ? 'Send this link or code to the couple. The first of them to join becomes the owner of this planner; their partner uses the same link.'
          : 'Share this link or code. Once they create an account, they can see and edit everything with you, in real time.'}
      >
        <p className="invite-code">{planner.joinCode}</p>
        <div className="row-btns">
          <button type="button" className="btn ghost" onClick={() => navigator.clipboard?.writeText(link)}>Copy invite link</button>
        </div>
        {!planner.draft && <p className="muted small">People with access: {(planner.memberEmails || []).filter(Boolean).join(', ')}</p>}
      </Block>
      {pros.length > 0 && (
        <Block
          title={pros.length > 1 ? 'Your wedding planners' : 'Your wedding planner'}
          hint={pros.some((p) => p.uid !== planner.setupBy)
            ? 'They can see and help with everything in this planner. Removing them stops their access straight away.'
            : 'They can see and help with everything in this planner.'}
        >
          <ul className="pro-list">
            {pros.map((p) => (
              <li key={p.uid}>
                <span>{p.name || 'Wedding planner'}{p.business ? <span className="muted"> · {p.business}</span> : null}{p.uid === user.uid ? <span className="muted"> (you)</span> : null}</span>
                {p.uid === user.uid
                  ? !planner.draft && <ConfirmBtn label="Stop seeing this couple" confirm="Remove yourself from this couple?" yes="Yes, remove me" onConfirm={() => removePro(p.uid)} />
                  : p.uid === planner.setupBy
                    ? <span className="muted small">Set up your planner</span>
                    : !isPro && <ConfirmBtn label="Remove" confirm={`Remove ${p.name || 'this planner'}’s access?`} yes="Yes, remove" onConfirm={() => removePro(p.uid)} />}
              </li>
            ))}
          </ul>
          {proErr && <p className="error">{proErr}</p>}
        </Block>
      )}
      <Block title="Your data">
        <div className="row-btns">
          <button type="button" className="btn ghost" onClick={backup}>Download a backup</button>
          {(planner.ownerUid === user.uid || (planner.draft && isPro)) && (
            <button
              type="button" className="link-btn danger"
              onClick={async () => { if (window.prompt(planner.draft ? 'This permanently deletes this planner you set up. Type DELETE to confirm.' : 'This permanently deletes your planner for both of you. Type DELETE to confirm.') === 'DELETE') { await deletePlanner(pid, planner.joinCode); go('/'); } }}
            >Delete planner</button>
          )}
        </div>
      </Block>
    </main>
  );
}
