// What Gemini may do in the planner: read a section, and save into the very same
// fields the screens use. Nothing else. Every change can be undone.
import { BUDGET_SEED, blockId, blockTitle, isBlockHidden, storeOf } from '../../sections.js';
import { seedChecklist } from '../../components/blocks.jsx';
import { money } from '../../components/inputs.jsx';
import { PLACES, SPOTS } from '../guide.js';
import { bestMatch, parseAmount, parseColors, parseNumber, parseSpokenDate, parseSpokenTime, splitNames, yesNo } from '../parse.js';

const uid = () => Math.random().toString(36).slice(2, 10);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const sentence = (s) => { const x = String(s ?? '').trim().replace(/\s+/g, ' '); return x ? x[0].toUpperCase() + x.slice(1) : x; };
const short = (s, n = 160) => { const x = String(s ?? ''); return x.length > n ? `${x.slice(0, n)}…` : x; };
const SHORT = { home: 'your overview', board: 'the Planning board', customize: 'Reorder & customize', settings: 'Settings & sharing' };
const SUPPORTED = ['fields', 'notes', 'checklist', 'list', 'compare', 'palette', 'moodboard', 'budget', 'guests', 'seating'];
const KIND = { fields: 'details', notes: 'notes', checklist: 'checklist', list: 'list', compare: 'comparison', palette: 'colors', moodboard: 'mood words', budget: 'budget', guests: 'guest list', seating: 'seating' };

// ── function declarations (plain JSON schema, which the Live API accepts) ──
const S = (description) => ({ type: 'string', description });
const obj = (properties, required = [], description) => ({ type: 'object', properties, required, ...(description ? { description } : {}) });
const arr = (items, description) => ({ type: 'array', items, ...(description ? { description } : {}) });
const SECTION = S('Section id from the list you were given, e.g. "budget" or "guests".');
const PAIRS = (description) => arr(obj({ key: S('Field or column key from open_section.'), value: S('The value.') }, ['key', 'value']), description);
const fromPairs = (v) => (Array.isArray(v) ? Object.fromEntries(v.filter((x) => x && x.key).map((x) => [x.key, x.value])) : (v || {}));
const PART = S('Part id from open_section. Leave out to use the first part of that kind in the section.');

export const DECLARATIONS = [
  { name: 'open_section', description: 'Show a section on screen and read what is already filled in and what is missing. Call before asking about a section.', parameters: obj({ section: SECTION }, ['section']) },
  { name: 'save_details', description: 'Save one or more fields of a details part (dates as YYYY-MM-DD, times as HH:MM 24-hour, money as plain numbers, yes/no as true/false).', parameters: obj({ section: SECTION, part: PART, values: PAIRS('Fields to save.') }, ['section', 'values']) },
  { name: 'write_notes', description: 'Add to (or replace) the free text of a notes part.', parameters: obj({ section: SECTION, part: PART, text: S('Their words, lightly tidied.'), replace: { type: 'boolean', description: 'True only if they asked to replace what is there.' } }, ['section', 'text']) },
  { name: 'update_tasks', description: 'Tick off tasks, mark them in progress or not done, and add new tasks to a checklist.', parameters: obj({ section: SECTION, part: PART, updates: arr(obj({ task: S('Task text, or close to it.'), status: { type: 'string', enum: ['done', 'in_progress', 'not_done'] } }, ['task', 'status'])), add: arr(S('A new task.')) }, ['section']) },
  { name: 'save_rows', description: 'Add rows to a list part, or update a row (matched by its first column).', parameters: obj({ section: SECTION, part: PART, rows: arr(obj({ cells: PAIRS('Include the first column so the row can be found.') }, ['cells'])) }, ['section', 'rows']) },
  { name: 'compare_options', description: 'Add or update options in a comparison part (like vendors), and optionally choose a favorite.', parameters: obj({ section: SECTION, part: PART, options: arr(obj({ cells: PAIRS('Must include the name field.') }, ['cells'])), favorite: S('Name of their chosen option, if they have one.') }, ['section']) },
  { name: 'add_colors', description: 'Add colors to a palette by name, like "dusty rose" or "sage".', parameters: obj({ section: SECTION, part: PART, colors: arr(S('Color name.')) }, ['colors']) },
  { name: 'describe_look', description: 'Save the words describing the look and feel for a mood board.', parameters: obj({ section: SECTION, part: PART, words: S('A few describing words, comma separated.') }, ['words']) },
  { name: 'update_budget', description: 'Set the total budget and/or record costs. kind: estimate, actual (final cost), deposit (paid so far) or paid_in_full.', parameters: obj({ section: S('Section id; leave out for the main budget.'), part: PART, total: { type: 'number' }, costs: arr(obj({ item: S('What it is, e.g. "photographer" or "flowers".'), category: S('Budget category, if new.'), amount: { type: 'number' }, kind: { type: 'string', enum: ['estimate', 'actual', 'deposit', 'paid_in_full'] } }, ['item', 'amount', 'kind'])) }) },
  { name: 'update_guests', description: 'Add guests and update guest details (RSVP, meal, dietary needs, invite sent, gift received, thank you sent, side, email, phone, address).', parameters: obj({ section: S('Section id; leave out for the main guest list.'), part: PART, add: arr(S('Full name of a guest.')), updates: arr(obj({ name: S('Guest name as on the list.'), rsvp: { type: 'string', enum: ['Pending', 'Attending', 'Declined'] }, meal: S('Meal choice.'), dietary: S('Dietary needs.'), invited: { type: 'boolean' }, gift: { type: 'boolean' }, thanked: { type: 'boolean' }, side: S('Whose side: a partner\'s first name, or Both.'), email: S('Email.'), phone: S('Phone.'), address: S('Address.') }, ['name'])) }) },
  { name: 'seat_guests', description: 'Seat guests at tables. table is a number, or "head" for the head table.', parameters: obj({ section: S('Section id; leave out for the main seating chart.'), part: PART, seats: arr(obj({ guest: S('Guest name.'), table: S('Table number, or "head".') }, ['guest', 'table'])) }, ['seats']) },
  { name: 'show_on_screen', description: 'When they ask how to use the planner app, open the right page and point at the button or area on their screen, then explain. place: home, board, customize, settings or a section id. spot: what to point at.', parameters: obj({ place: S('home, board, customize, settings, or a section id. Leave out to stay on the current page.'), spot: { type: 'string', enum: Object.keys(SPOTS), description: 'What to point at on that page.' } }) },
  { name: 'undo_last', description: 'Undo the most recent change.' },
  { name: 'planner_overview', description: 'How far along each section is, in the couple\'s order.' },
  { name: 'end_conversation', description: 'Close voice mode after saying goodbye, when they want to stop.' },
];

export function createTools(api, { onChange, onEnd } = {}) {
  const overlay = new Map();
  const undoStack = [];
  const t = (s) => api.t(s);
  const get = (s, k) => (overlay.has(`${s}.${k}`) ? overlay.get(`${s}.${k}`) : api.getData()?.[s]?.[k]);
  const write = (s, k, v, label) => {
    undoStack.push({ s, k, prev: clone(get(s, k)), label });
    overlay.set(`${s}.${k}`, v);
    api.update(s, k, v);
  };
  const sections = () => api.sections();
  const findSection = (id) => {
    const list = sections();
    if (!id) return null;
    return list.find((s) => s.id === id) || bestMatch(String(id), list, (s) => s.title, 0.5) || null;
  };
  const partsOf = (section) => {
    const data = api.getData();
    return section.blocks.filter((b) => SUPPORTED.includes(b.type) && !isBlockHidden(data, section.id, b));
  };
  const findPart = (section, part, type) => {
    const parts = partsOf(section);
    const pool = type ? parts.filter((b) => (Array.isArray(type) ? type.includes(b.type) : b.type === type)) : parts;
    if (part) {
      const hit = pool.find((b) => blockId(b) === part) || bestMatch(String(part), pool, (b) => t(blockTitle(b)), 0.5);
      if (hit) return hit;
    }
    return pool[0] || null;
  };
  // Main lists live in their own sections; a custom section can have its own.
  const resolve = (sectionId, part, type, fallbackSection) => {
    const section = findSection(sectionId) || (fallbackSection && findSection(fallbackSection));
    if (!section) return { error: `No section called "${sectionId}". Use an id from the list.` };
    let block = findPart(section, part, type);
    if (!block && fallbackSection && section.id !== fallbackSection) {
      const main = findSection(fallbackSection);
      block = main && findPart(main, null, type);
      if (block) return { section: main, block, store: storeOf(main, block) };
    }
    if (!block) return { error: `${section.title} has no ${Array.isArray(type) ? type.map((x) => KIND[x]).join(' or ') : KIND[type] || 'such'} part.` };
    api.goSection?.(section.id);
    api.focusBlock?.(section.id, block);
    return { section, block, store: storeOf(section, block) };
  };

  // ── values ──
  function valueFor(col, v) {
    if (v === null || v === undefined) return null;
    const str = String(v).trim();
    switch (col.type) {
      case 'date': return /^\d{4}-\d{2}-\d{2}$/.test(str) ? str : parseSpokenDate(str) || null;
      case 'time': { const m = str.match(/^(\d{1,2}):(\d{2})$/); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : parseSpokenTime(str) || null; }
      case 'money': { const n = typeof v === 'number' ? v : parseAmount(str); return n == null ? null : String(n); }
      case 'number': { const n = typeof v === 'number' ? v : parseNumber(str); return n == null ? null : String(n); }
      case 'check': if (typeof v === 'boolean') return v; if (/^(true|false)$/i.test(str)) return /^true$/i.test(str); return yesNo(str) ? yesNo(str) !== 'no' : null;
      case 'select': { const o = bestMatch(str, (col.options || []).filter(Boolean), (x) => t(x), 0.5); return o ? t(o) : null; }
      default: return sentence(str);
    }
  }
  const colInfo = (c) => ({ key: c.k, label: t(c.label), type: c.type || 'text', ...(c.options ? { options: c.options.filter(Boolean).map(t) } : {}) });
  const filled = (v) => v !== undefined && v !== null && v !== '' && v !== false;

  // ── reading a section ──
  function describe(section, b) {
    const [s, k] = storeOf(section, b);
    const v = get(s, k);
    const base = { part: blockId(b), kind: KIND[b.type], title: t(blockTitle(b)) };
    switch (b.type) {
      case 'fields': {
        const val = v || {};
        return { ...base, fields: b.fields.map((f) => ({ ...colInfo(f), value: filled(val[f.k]) ? val[f.k] : null })) };
      }
      case 'notes': return { ...base, text: v ? short(v, 300) : null };
      case 'checklist': {
        const items = v ?? seedChecklist(b, t);
        const tl = b.timeline && api.timeline?.dated ? api.timeline : null;
        const open = items.filter((i) => !i.done);
        const due = (g) => (tl ? (tl.stage(g)?.current || tl.stage(g)?.past ? 0 : 1) : 0);
        open.sort((a, c) => due(a.g) - due(c.g));
        return { ...base, done: items.length - open.length, total: items.length, currentStage: tl?.current ? tl.label(tl.current) : undefined, openTasks: open.slice(0, 20).map((i) => ({ task: i.text, stage: tl ? tl.label(i.g) : i.g, ...(i.status === 'doing' ? { status: 'in progress' } : {}) })) };
      }
      case 'list': {
        const rows = v ?? (b.seed || []).map((r) => Object.fromEntries(Object.entries(r).map(([kk, x]) => [kk, typeof x === 'string' ? t(x) : x])));
        return { ...base, columns: b.cols.map(colInfo), rows: rows.slice(0, 25).map((r) => Object.fromEntries(b.cols.filter((c) => filled(r[c.k])).map((c) => [c.k, short(r[c.k], 60)]))) };
      }
      case 'compare': {
        const val = v || {};
        return { ...base, fields: b.fields.map(colInfo), options: (val.options || []).filter((o) => o.name).map((o) => Object.fromEntries(Object.entries(o).filter(([, x]) => filled(x)))), favorite: Number.isInteger(val.chosen) ? val.options?.[val.chosen]?.name : undefined };
      }
      case 'palette': return { ...base, colors: (v || []).map((c) => c.name || c.hex) };
      case 'moodboard': return { ...base, words: v?.words || null, note: 'Photos are added on screen.' };
      case 'budget': {
        const p = budgetOf(b, s, k);
        return { ...base, total: Number(p.total) || null, categories: p.cats.map((c) => ({ name: c.name, items: c.items.map((i) => ({ name: i.name, ...(filled(i.est) ? { estimate: Number(i.est) } : {}), ...(filled(i.actual) ? { actual: Number(i.actual) } : {}), ...(filled(i.deposit) ? { paidSoFar: Number(i.deposit) } : {}), ...(i.paid ? { paidInFull: true } : {}) })) })) };
      }
      case 'guests': {
        const list = v || [];
        return { ...base, count: list.length, attending: list.filter((g) => g.rsvp === 'Attending').length, guests: list.slice(0, 80).map((g) => [g.name, g.rsvp && g.rsvp !== 'Pending' ? g.rsvp : '', g.meal ? `meal: ${g.meal}` : ''].filter(Boolean).join(' · ')) };
      }
      case 'seating': {
        const guests = guestsFor(section);
        const name = (id) => guests.find((g) => g.id === id)?.name;
        return { ...base, tables: (v || []).map((x) => ({ table: x.name, seats: x.seats.length, guests: x.seats.map(name).filter(Boolean) })), guestCount: guests.length };
      }
      default: return base;
    }
  }
  const budgetOf = (b, s, k) => get(s, k) ?? (b.custom ? { total: '', cats: [] } : { total: '', cats: BUDGET_SEED.map(([name, items], ci) => ({ id: `c${ci}`, name: t(name), items: items.map((n, i) => ({ id: `c${ci}_${i}`, name: t(n) })) })) });
  const guestsFor = (section) => {
    const own = section.blocks.find((x) => x.custom && x.type === 'guests');
    return (own ? get(section.id, own.k) : get('guests', 'list')) || [];
  };

  // ── actions ──
  const H = {
    open_section({ section }) {
      const sec = findSection(section);
      if (!sec) return { error: `No section called "${section}".` };
      api.goSection?.(sec.id);
      return { section: sec.id, title: sec.title, parts: partsOf(sec).map((b) => describe(sec, b)) };
    },

    save_details({ section, part, values }) {
      const r = resolve(section, part, 'fields'); if (r.error) return r;
      const [s, k] = r.store;
      const saved = {}; const skipped = [];
      for (const [key, raw] of Object.entries(fromPairs(values))) {
        const f = r.block.fields.find((x) => x.k === key) || bestMatch(key, r.block.fields, (x) => t(x.label), 0.5);
        const v = f ? valueFor(f, raw) : null;
        if (!f || v === null) { skipped.push(key); continue; }
        saved[f.k] = v;
      }
      if (Object.keys(saved).length) write(s, k, { ...(get(s, k) || {}), ...saved }, `${t(blockTitle(r.block))}`);
      return { saved, ...(skipped.length ? { notSaved: skipped, hint: 'Use field keys from open_section and the formats given.' } : {}), said: Object.keys(saved).length ? `Saved ${Object.keys(saved).map((x) => t(r.block.fields.find((f) => f.k === x).label).toLowerCase()).join(', ')}` : '' };
    },

    write_notes({ section, part, text, replace }) {
      const r = resolve(section, part, 'notes'); if (r.error) return r;
      const [s, k] = r.store;
      const now = get(s, k) || '';
      const add = sentence(text);
      write(s, k, replace || !now ? add : `${now}${/[.!?]$/.test(now) ? ' ' : '. '}${add}`, t(blockTitle(r.block)));
      return { ok: true, said: `Saved to ${t(blockTitle(r.block)).toLowerCase()}` };
    },

    update_tasks({ section, part, updates = [], add = [] }) {
      const r = resolve(section, part, 'checklist'); if (r.error) return r;
      const [s, k] = r.store;
      let items = clone(get(s, k) ?? seedChecklist(r.block, t));
      const changed = []; const missing = [];
      for (const u of updates) {
        const it = items.find((x) => x.text.toLowerCase() === String(u.task).toLowerCase()) || bestMatch(u.task, items, (x) => x.text, 0.45);
        if (!it) { missing.push(u.task); continue; }
        items = items.map((x) => (x.id === it.id ? { ...x, done: u.status === 'done', status: u.status === 'in_progress' ? 'doing' : '' } : x));
        changed.push(`${it.text}: ${u.status.replace('_', ' ')}`);
        if (u.status === 'done') api.celebrate?.();
      }
      const tl = r.block.timeline && api.timeline?.dated ? api.timeline : null;
      for (const text of add) {
        const g = (tl && tl.current) || items[items.length - 1]?.g || t(r.block.groups?.[0]?.[0] || 'Tasks');
        items.push({ id: uid(), g, text: sentence(text), done: false });
        changed.push(`added ${sentence(text)}`);
      }
      if (changed.length) write(s, k, items, t(blockTitle(r.block)));
      return { changed, ...(missing.length ? { notFound: missing } : {}), said: changed.length ? `Updated ${changed.length} task${changed.length === 1 ? '' : 's'}` : '' };
    },

    save_rows({ section, part, rows = [] }) {
      const r = resolve(section, part, 'list'); if (r.error) return r;
      const [s, k] = r.store;
      const [first] = r.block.cols;
      let list = clone(get(s, k) ?? (r.block.seed || []).map((row, i) => { const o = { id: `s${i}` }; for (const [kk, v] of Object.entries(row)) o[kk] = typeof v === 'string' ? t(v) : v; return o; }));
      let added = 0; let updated = 0;
      for (const row of rows) {
        const clean = {};
        for (const [key, raw] of Object.entries(fromPairs(row?.cells ?? row))) {
          const c = r.block.cols.find((x) => x.k === key) || bestMatch(key, r.block.cols, (x) => t(x.label), 0.5);
          const v = c ? valueFor(c, raw) : null;
          if (c && v !== null) clean[c.k] = v;
        }
        if (!Object.keys(clean).length) continue;
        const hit = clean[first.k] && (list.find((x) => String(x[first.k] || '').toLowerCase() === String(clean[first.k]).toLowerCase()) || bestMatch(clean[first.k], list.filter((x) => x[first.k]), (x) => x[first.k], 0.6));
        if (hit) { list = list.map((x) => (x.id === hit.id ? { ...x, ...clean } : x)); updated++; } else { list.push({ id: uid(), ...clean }); added++; }
      }
      if (added || updated) write(s, k, list, t(blockTitle(r.block)));
      return { added, updated, said: [added && `Added ${added}`, updated && `updated ${updated}`].filter(Boolean).join(', ') + (added || updated ? ` in ${t(blockTitle(r.block)).toLowerCase()}` : '') };
    },

    compare_options({ section, part, options = [], favorite }) {
      const r = resolve(section, part, 'compare'); if (r.error) return r;
      const [s, k] = r.store;
      const [nameF] = r.block.fields;
      const v = clone(get(s, k) || {});
      let opts = v.options || [{}, {}, {}];
      for (const o of options) {
        const clean = {};
        for (const [key, raw] of Object.entries(fromPairs(o?.cells ?? o))) {
          const f = r.block.fields.find((x) => x.k === key) || (key === 'name' ? nameF : bestMatch(key, r.block.fields, (x) => t(x.label), 0.5));
          const val = f ? valueFor(f, raw) : null;
          if (f && val !== null) clean[f.k] = val;
        }
        if (!clean[nameF.k]) continue;
        let idx = opts.findIndex((x) => (x[nameF.k] || '').toLowerCase() === clean[nameF.k].toLowerCase());
        if (idx < 0) idx = opts.findIndex((x) => !x[nameF.k]);
        if (idx < 0) { if (opts.length >= 5) break; opts = [...opts, {}]; idx = opts.length - 1; }
        opts = opts.map((x, i) => (i === idx ? { ...x, ...clean } : x));
      }
      let chosen = v.chosen;
      if (favorite) { const pick = bestMatch(favorite, opts.filter((x) => x[nameF.k]), (x) => x[nameF.k], 0.5); if (pick) chosen = opts.indexOf(pick); }
      write(s, k, { ...v, options: opts, chosen }, t(blockTitle(r.block)));
      return { options: opts.filter((x) => x[nameF.k]).map((x) => x[nameF.k]), favorite: Number.isInteger(chosen) ? opts[chosen]?.[nameF.k] : undefined, said: `Saved to ${t(blockTitle(r.block)).toLowerCase()}` };
    },

    add_colors({ section, part, colors = [] }) {
      const r = resolve(section || 'inspiration', part, 'palette', 'inspiration'); if (r.error) return r;
      const [s, k] = r.store;
      const found = parseColors(colors.join(', '));
      if (!found.length) return { error: 'Those color names were not recognized. Try common names like blush, navy, sage, gold or ivory.' };
      write(s, k, [...(get(s, k) || []), ...found.map((c) => ({ id: uid(), hex: c.hex, name: c.name }))].slice(0, 10), 'Palette');
      return { added: found.map((c) => c.name), said: `Added ${found.map((c) => c.name.toLowerCase()).join(', ')}` };
    },

    describe_look({ section, part, words }) {
      const r = resolve(section || 'inspiration', part, 'moodboard', 'inspiration'); if (r.error) return r;
      const [s, k] = r.store;
      const v = get(s, k) || {};
      write(s, k, { ...v, words: v.words ? `${v.words}, ${words}` : sentence(words) }, t(blockTitle(r.block)));
      if (r.section.id === 'inspiration') {
        const look = get('inspiration', 'look') || {};
        write('inspiration', 'look', { ...look, theme: look.theme ? `${look.theme}\n${sentence(words)}` : sentence(words) }, 'Your aesthetic');
      }
      return { ok: true, said: 'Saved to your board' };
    },

    update_budget({ section, part, total, costs = [] }) {
      const r = resolve(section || 'budget', part, 'budget', 'budget'); if (r.error) return r;
      const [s, k] = r.store;
      let p = clone(budgetOf(r.block, s, k));
      const done = [];
      if (Number(total) > 0) { p.total = String(Math.round(Number(total))); done.push(`total ${money(p.total)}`); }
      for (const c of costs) {
        const amt = Number(c.amount);
        if (!(amt >= 0)) continue;
        const all = p.cats.flatMap((cat, ci) => cat.items.map((it) => ({ it, ci })));
        const hit = bestMatch(c.item, all, (x) => x.it.name, 0.5);
        let ci; let itemId;
        if (hit) { ci = hit.ci; itemId = hit.it.id; } else {
          let cat = bestMatch(c.category || c.item, p.cats, (x) => x.name, 0.5);
          if (!cat) { cat = { id: uid(), name: sentence(c.category || 'Other'), items: [] }; p.cats.push(cat); }
          ci = p.cats.indexOf(cat);
          itemId = uid();
          p.cats[ci] = { ...cat, items: [...cat.items, { id: itemId, name: sentence(c.item) }] };
        }
        const patch = c.kind === 'paid_in_full' ? { actual: String(amt), paid: true } : { [{ estimate: 'est', actual: 'actual', deposit: 'deposit' }[c.kind] || 'est']: String(amt) };
        p = { ...p, cats: p.cats.map((cat, j) => (j === ci ? { ...cat, items: cat.items.map((x) => (x.id === itemId ? { ...x, ...patch } : x)) } : cat)) };
        const name = p.cats[ci].items.find((x) => x.id === itemId).name;
        done.push(`${name} ${({ estimate: 'estimate', actual: 'actual', deposit: 'paid so far', paid_in_full: 'paid in full' })[c.kind] || 'estimate'} ${money(amt)}`);
      }
      if (done.length) write(s, k, p, 'Budget');
      return { saved: done, said: done.length ? `Budget: ${done.join('; ')}` : '' };
    },

    update_guests({ section, part, add = [], updates = [] }) {
      const r = resolve(section || 'guests', part, 'guests', 'guests'); if (r.error) return r;
      const [s, k] = r.store;
      let list = clone(get(s, k) || []);
      const known = new Set(list.map((g) => (g.name || '').toLowerCase()));
      const names = add.flatMap((n) => splitNames(n)).filter((n) => n && !known.has(n.toLowerCase()) && known.add(n.toLowerCase()));
      list = [...list, ...names.map((name) => ({ id: uid(), name, rsvp: 'Pending' }))];
      const changed = []; const missing = [];
      for (const u of updates) {
        const g = list.find((x) => (x.name || '').toLowerCase() === String(u.name).toLowerCase()) || bestMatch(u.name, list, (x) => x.name, 0.5) || bestMatch(u.name, list, (x) => (x.name || '').split(' ')[0], 1);
        if (!g) { missing.push(u.name); continue; }
        const patch = {};
        for (const key of ['rsvp', 'meal', 'dietary', 'email', 'phone', 'address']) if (filled(u[key])) patch[key] = key === 'meal' || key === 'dietary' ? sentence(u[key]) : String(u[key]);
        for (const key of ['invited', 'gift', 'thanked']) if (typeof u[key] === 'boolean') patch[key] = u[key];
        if (u.side) { const pl = api.planner || {}; const opts = [pl.nameA, pl.nameB, 'Both'].filter(Boolean); patch.side = bestMatch(u.side, opts, (x) => x, 0.5) || sentence(u.side); }
        list = list.map((x) => (x.id === g.id ? { ...x, ...patch } : x));
        changed.push(g.name);
      }
      if (names.length || changed.length) write(s, k, list, 'Guest list');
      return { added: names, updated: changed, ...(missing.length ? { notFound: missing } : {}), total: list.length, said: [names.length && `Added ${names.length} guest${names.length === 1 ? '' : 's'}`, changed.length && `updated ${changed.join(', ')}`].filter(Boolean).join(', ') };
    },

    seat_guests({ section, part, seats = [] }) {
      const r = resolve(section || 'seating', part, 'seating', 'seating'); if (r.error) return r;
      const [s, k] = r.store;
      const guests = guestsFor(r.section);
      if (!guests.length) return { error: 'There are no guests yet. Add guests first.' };
      let ts = clone(get(s, k) || []);
      const placed = []; const missing = [];
      for (const { guest, table } of seats) {
        const g = bestMatch(guest, guests, (x) => x.name, 0.5) || bestMatch(guest, guests, (x) => (x.name || '').split(' ')[0], 1);
        const head = /head|top|sweetheart/i.test(String(table));
        const n = head ? 0 : parseNumber(String(table));
        if (!g || (!head && !n)) { missing.push(guest); continue; }
        ts = ts.map((x) => ({ ...x, seats: x.seats.map((id) => (id === g.id ? '' : id)) }));
        let ti = head ? ts.findIndex((x) => /head/i.test(x.name)) : ts.findIndex((x) => x.name === `Table ${n}`);
        if (ti < 0) {
          if (head) { ts.push({ id: uid(), name: 'Head table', shape: 'rect', seats: Array(10).fill('') }); ti = ts.length - 1; } else {
            while (ts.filter((x) => !/head/i.test(x.name)).length < n) ts.push({ id: uid(), name: `Table ${ts.filter((x) => !/head/i.test(x.name)).length + 1}`, shape: 'round', seats: Array(8).fill('') });
            ti = ts.findIndex((x) => x.name === `Table ${n}`);
          }
        }
        const seat = ts[ti].seats.indexOf('');
        ts = ts.map((x, j) => (j === ti ? { ...x, seats: seat >= 0 ? x.seats.map((id, q) => (q === seat ? g.id : id)) : [...x.seats, g.id] } : x));
        placed.push(`${g.name} at ${ts[ti].name.toLowerCase()}`);
      }
      if (placed.length) write(s, k, ts, 'Seating chart');
      return { placed, ...(missing.length ? { notFound: missing } : {}), said: placed.length ? `Seated ${placed.join(', ')}` : '' };
    },

    show_on_screen({ place, spot }) {
      let where = ''; let label = '';
      if (place) {
        const key = String(place).toLowerCase().trim();
        const all = api.allSections?.() || sections();
        const alias = { dashboard: 'home', 'planning board': 'board', reorder: 'customize', 'reorder & customize': 'customize', sharing: 'settings' }[key];
        const page = all.some((x) => x.id === key) ? null : (PLACES[key] ? key : alias);
        if (page) { api.goPlace?.(page); where = PLACES[page]; label = SHORT[page]; } else {
          const sec = all.find((x) => x.id === key) || bestMatch(String(place), all, (x) => x.title, 0.5);
          if (!sec) return { error: `No page called "${place}". Use home, board, customize, settings or a section id.` };
          api.goSection?.(sec.id);
          where = sec.title; label = sec.title;
          if (!sections().some((x) => x.id === sec.id)) where += ' (this section is hidden; the banner at the top has "Show it again")';
        }
      }
      const sp = SPOTS[spot];
      if (sp) api.spotlight?.(sp);
      const showing = [where, sp?.about].filter(Boolean).join(': ');
      return { ok: true, showing: showing || 'the current page', said: label ? `Showing ${label}` : '', note: 'It is on their screen now, gently highlighted. Explain in one or two short steps.' };
    },

    undo_last() {
      const last = undoStack.pop();
      if (!last) return { ok: false, message: 'Nothing to undo.' };
      for (const e of [...(last.group || [last])].reverse()) { overlay.set(`${e.s}.${e.k}`, e.prev); api.update(e.s, e.k, e.prev ?? null); }
      return { ok: true, undone: last.label, said: `Undid the change to ${String(last.label).toLowerCase()}` };
    },

    planner_overview() {
      return { sections: sections().map((s) => ({ section: s.id, title: s.title, percentDone: Math.round((api.progressOf(s) || 0) * 100) })) };
    },

    end_conversation() { setTimeout(() => onEnd?.(), 2500); return { ok: true }; },
  };

  async function run(call) {
    const fn = H[call.name];
    let result;
    const start = undoStack.length;
    try { result = fn ? fn(call.args || {}) : { error: `Unknown tool ${call.name}` }; } catch (e) { console.error(e); result = { error: 'That could not be saved.' }; }
    // One request is one undo, even if it touched two places.
    if (undoStack.length - start > 1) { const group = undoStack.splice(start); undoStack.push({ group, label: group[0].label }); }
    if (result?.said) onChange?.({ text: result.said, undo: call.name !== 'undo_last' && call.name !== 'show_on_screen', shown: call.name === 'show_on_screen' });
    return result;
  }
  return { run, undo: () => H.undo_last(), canUndo: () => undoStack.length > 0 };
}
