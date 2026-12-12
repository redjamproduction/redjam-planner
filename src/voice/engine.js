// Guided voice planning: scripted questions per kind of part, saved into the
// very same planner data the screens use. No AI and no network beyond the
// browser's own speech. Written so a smarter "brain" could replace ask/parse later.
import { findHelp } from './guide.js';
import { BUDGET_SEED, blockTitle, isBlockHidden, storeOf } from '../sections.js';
import { seedChecklist } from '../components/blocks.jsx';
import { money } from '../components/inputs.jsx';
import { bestMatch, command, parseAmount, parseColors, parseNumber, parseSpokenDate, parseSpokenTime, saysDone, splitNames, yesNo } from './parse.js';

export class Stop extends Error {}
export class Switch extends Error { constructor(id) { super('switch'); this.id = id; } }
class SkipPart extends Error {}
export const SKIP = Symbol('skip');
export const BACK = Symbol('back');

const uid = () => Math.random().toString(36).slice(2, 10);
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const sentence = (s) => { const x = String(s).trim().replace(/\s+/g, ' '); return x ? x[0].toUpperCase() + x.slice(1) : x; };
const listSay = (arr) => (arr.length <= 1 ? arr.join('') : `${arr.slice(0, -1).join(', ')} and ${arr[arr.length - 1]}`);
const sayDate = (iso) => new Date(`${iso}T12:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const sayTime = (hm) => { const [h, m] = hm.split(':').map(Number); return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'a.m.' : 'p.m.'}`; };
const ACKS = ['Got it.', 'Lovely.', 'Noted.', 'Perfect, I’ve saved that.', 'Great.', 'Beautiful.', 'Done.', 'Love that.'];
let ackN = 0;
const ack = () => ACKS[ackN++ % ACKS.length];

// Extra words people use for each built-in section.
const SYNONYMS = {
  about: 'about us our story story memories', inspiration: 'inspiration mood board colors colours palette aesthetic vision look feel',
  overview: 'checklist timeline to do tasks appointments key dates vows overview', research: 'research vendors compare vendor',
  budget: 'budget money costs spending', party: 'bridal party wedding party bridesmaids groomsmen', details: 'wedding details ceremony officiant',
  rehearsal: 'rehearsal rehearsal dinner', bigday: 'big day day of run of show wedding day schedule', attire: 'attire dress suit hair makeup beauty',
  photo: 'photo photographer photography film video shot list photos', venue: 'venue reception venue', food: 'food drink catering menu cake drinks bar',
  stationery: 'stationery invitations invites save the dates', guests: 'guests guest list rsvp rsvps', lodging: 'lodging hotel hotels accommodation',
  seating: 'seating seating chart tables', gifts: 'gifts registry thank you cards', shower: 'shower bridal shower',
};

export function createEngine(io, api) {
  const overlay = new Map();
  const undo = [];
  let hintedChecklist = false;

  const t = (s) => api.t(s);
  const get = (s, k) => (overlay.has(`${s}.${k}`) ? overlay.get(`${s}.${k}`) : api.getData()?.[s]?.[k]);
  const write = (s, k, v) => {
    undo.push({ s, k, prev: clone(get(s, k)) });
    overlay.set(`${s}.${k}`, v);
    api.update(s, k, v);
  };
  const sections = () => api.sections();
  const findSection = (text) => {
    const list = sections();
    return bestMatch(text, list, (s) => s.title, 0.5)
      || bestMatch(text, list, (s) => `${s.title} ${SYNONYMS[s.id] || ''}`, 0.34)
      || null;
  };
  const leftSummary = () => {
    const list = sections();
    const open = list.filter((s) => api.progressOf(s) < 0.99);
    if (!open.length) return 'Every section has something in it. You are in great shape.';
    return `${open.length} of your ${list.length} sections still have things to do. Next up: ${listSay(open.slice(0, 3).map((s) => s.title))}.`;
  };
  const HELP = 'You can answer in your own words. Say skip to move on, go back, repeat, undo that, what is left, switch to a section by name, or stop. You can also ask how to do things, like how do I hide a section.';

  /** Say a prompt, wait for an answer, handle commands. Returns text, SKIP or BACK. */
  async function ask(prompt, { chips, quiet } = {}) {
    let misses = 0;
    let first = true;
    let held = false; // after a how-to answer, wait quietly instead of repeating the question
    for (;;) {
      if (prompt && !held && (first || !quiet)) await io.say(prompt);
      first = false; held = false;
      const raw = (await io.hear({ chips })).trim();
      if (!raw) {
        misses++;
        if (misses >= 2) { await io.say('I’ll wait. Tap the microphone when you’re ready, or type your answer.'); misses = 0; }
        continue;
      }
      const c = command(raw);
      // "How do I hide a section?" Answer it, show it on screen, then carry on.
      const how = !c && findHelp(raw);
      if (how) {
        api.showHelp?.(how);
        await io.say(`${how.say} Whenever you’re ready, we can carry on.`);
        held = true;
        continue;
      }
      if (!c) return raw;
      if (c.type === 'stop') throw new Stop();
      if (c.type === 'skip') return SKIP;
      if (c.type === 'back') return BACK;
      if (c.type === 'skipPart') throw new SkipPart();
      if (c.type === 'repeat') continue;
      if (c.type === 'help') { await io.say(HELP); continue; }
      if (c.type === 'left') { await io.say(leftSummary()); continue; }
      if (c.type === 'undo') {
        const last = undo.pop();
        if (last) { overlay.set(`${last.s}.${last.k}`, last.prev); api.update(last.s, last.k, last.prev ?? null); await io.say('Okay, I undid that.'); } else await io.say('There’s nothing to undo yet.');
        continue;
      }
      if (c.type === 'switch') {
        const s = findSection(c.target);
        if (s) throw new Switch(s.id);
        await io.say(`I couldn’t find a section called ${c.target}.`);
        continue;
      }
    }
  }
  const askYesNo = async (prompt, opts) => {
    for (let tries = 0; tries < 2; tries++) {
      const a = await ask(tries ? 'Sorry, was that a yes or a no?' : prompt, opts);
      if (a === SKIP || a === BACK) return a;
      const yn = yesNo(a);
      if (yn) return yn;
      if (saysDone(a)) return 'no';
    }
    return SKIP;
  };

  // ── parse one answer for a field / column ───────────────────────────
  async function answerFor(col, prompt, opts = {}) {
    for (let tries = 0; tries < 2; tries++) {
      const a = await ask(tries ? retryText(col) : prompt, opts);
      if (a === SKIP || a === BACK) return a;
      const v = parseFor(col, a);
      if (v !== null) return v;
    }
    return SKIP;
  }
  function retryText(col) {
    return {
      date: 'Sorry, I didn’t get a date. Try something like June fifth, 2027.',
      time: 'Sorry, what time? Something like four thirty p.m.',
      money: 'Sorry, how much? You can say something like twelve hundred dollars.',
      number: 'Sorry, what number?',
      check: 'Sorry, yes or no?',
      select: `You can say ${listSay((col.options || []).map(t).filter(Boolean))}.`,
    }[col.type] || 'Sorry, could you say that again?';
  }
  function parseFor(col, a) {
    switch (col.type) {
      case 'date': return parseSpokenDate(a) || null;
      case 'time': return parseSpokenTime(a) || null;
      case 'money': { const n = parseAmount(a); return n == null ? null : String(n); }
      case 'number': { const n = parseNumber(a); return n == null ? null : String(n); }
      case 'check': { const yn = yesNo(a); return yn ? yn !== 'no' : null; }
      case 'select': { const o = bestMatch(a, (col.options || []).filter(Boolean), (x) => t(x), 0.5); return o ? t(o) : null; }
      case 'email': return a.toLowerCase().replace(/\s+at\s+/g, '@').replace(/\s+dot\s+/g, '.').replace(/\s+/g, '');
      case 'tel': return a.replace(/[^\d+]/g, '') || a;
      case 'url': return a.replace(/\s+dot\s+/gi, '.').replace(/\s+/g, '');
      default: return sentence(a);
    }
  }
  const echo = (col, v) => {
    if (col.type === 'date') return sayDate(v);
    if (col.type === 'time') return sayTime(v);
    if (col.type === 'money') return money(v);
    if (col.type === 'check') return v ? 'Yes.' : 'No.';
    return ack();
  };
  const spoken = (title) => String(title).replace(/\s*\([^)]*\)/g, '').replace(/[?.!:]+$/, '').trim();
  const question = (label) => {
    const l = t(label).trim();
    return /[?]$/.test(l) ? l : `${l}?`;
  };

  // ── part scripts ────────────────────────────────────────────────────
  async function runFields(section, block, s, k) {
    const fields = block.fields;
    let value = get(s, k) || {};
    let review = false;
    let backTo = -1;
    if (fields.every((f) => value[f.k] !== undefined && value[f.k] !== '')) {
      const yn = await askYesNo(`${t(block.title)} is already filled in. Want to go through it again?`);
      if (yn !== 'yes') return;
      review = true;
    }
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      value = get(s, k) || {};
      if (!review && i !== backTo && value[f.k] !== undefined && value[f.k] !== '') continue;
      const prompt = (review || i === backTo) && value[f.k] ? `${question(f.label)} You have ${f.type === 'date' ? sayDate(value[f.k]) : value[f.k]}. Say skip to keep it.` : question(f.label);
      const v = await answerFor(f, prompt);
      if (v === BACK) {
        // Go to the previous question the couple was actually asked (filled ones included).
        backTo = Math.max(0, i - 1); i = backTo - 1; continue;
      }
      if (v === SKIP) continue;
      write(s, k, { ...(get(s, k) || {}), [f.k]: v });
      await io.say(echo(f, v));
    }
  }

  async function runNotes(section, block, s, k) {
    let text = get(s, k) || '';
    if (text) {
      const yn = await askYesNo(`You’ve already written some ${t(block.title).toLowerCase()}. Want to add more?`);
      if (yn !== 'yes') return;
    }
    let prompt = `Go ahead and tell me. Talk as long as you like, and say “that’s it” when you’re done.`;
    for (;;) {
      const a = await ask(prompt, { quiet: true, chips: ['That’s it'] });
      prompt = null;
      if (a === SKIP || a === BACK || saysDone(a)) break;
      text = get(s, k) || '';
      write(s, k, text ? `${text}${/[.!?]$/.test(text) ? ' ' : '. '}${sentence(a)}` : sentence(a));
    }
    if ((get(s, k) || '') !== '') await io.say('Saved.');
  }

  async function runChecklist(section, block, s, k) {
    const items0 = get(s, k) ?? seedChecklist(block, t);
    const tl = block.timeline && api.timeline?.dated ? api.timeline : null;
    const groups = [...new Set([...block.groups.map(([g]) => t(g)), ...items0.map((i) => i.g)])];
    // Stages due now (or overdue) first, then the rest in order.
    const due = (g) => (tl ? (tl.stage(g)?.current || tl.stage(g)?.past ? 0 : 1) : 0);
    const ordered = [...groups].sort((a, b) => due(a) - due(b) || groups.indexOf(a) - groups.indexOf(b));
    const queue = ordered.flatMap((g) => items0.filter((i) => i.g === g && !i.done).map((i) => i.id));
    if (!queue.length) await io.say(`Everything on ${t(block.title).toLowerCase()} is ticked off.`);
    else {
      if (!hintedChecklist) { await io.say('I’ll read each task. Say yes if it’s done, working on it, or no to leave it.'); hintedChecklist = true; }
      let lastGroup = null;
      for (let i = 0; i < queue.length; i++) {
        const items = get(s, k) ?? items0;
        const it = items.find((x) => x.id === queue[i]);
        if (!it || it.done) continue;
        if (it.g !== lastGroup) {
          lastGroup = it.g;
          const left = items.filter((x) => x.g === it.g && !x.done).length;
          if (groups.length > 1) await io.say(`${tl ? tl.label(it.g) : it.g}: ${left} to go.`);
        }
        if (i > 0 && i % 8 === 0) {
          const more = await askYesNo(`Keep going with ${t(block.title).toLowerCase()}?`);
          if (more !== 'yes') break;
        }
        const yn = await askYesNo(`${it.text}?`);
        if (yn === BACK) { i = Math.max(-1, i - 2); continue; }
        if (yn === SKIP || yn === 'no') continue;
        const now = get(s, k) ?? items0;
        write(s, k, now.map((x) => (x.id === it.id ? { ...x, done: yn === 'yes', status: yn === 'doing' ? 'doing' : '' } : x)));
        if (yn === 'yes') api.celebrate?.();
        await io.say(yn === 'yes' ? ['Ticked off.', 'Done. One less thing.', 'Nice, that’s ticked.', 'Great, ticked.'][i % 4] : 'Okay, I’ve marked it as in progress.');
      }
    }
    // Add new tasks.
    let prompt = `Anything to add to ${t(block.title).toLowerCase()}? Say the task, or no.`;
    for (;;) {
      const a = await ask(prompt, { chips: ['No'] });
      if (a === SKIP || a === BACK || saysDone(a)) break;
      const items = get(s, k) ?? items0;
      const g = (tl && tl.current) || items[items.length - 1]?.g || t(block.groups[0]?.[0] || 'Tasks');
      write(s, k, [...items, { id: uid(), g, text: sentence(a.replace(/^(add|we need to|need to|i need to)\s+/i, '')), done: false }]);
      prompt = 'Added. Anything else?';
    }
  }

  async function runList(section, block, s, k) {
    const seedRows = () => (block.seed || []).map((r, i) => { const o = { id: `s${i}` }; for (const [kk, v] of Object.entries(r)) o[kk] = typeof v === 'string' ? t(v) : v; return o; });
    const rowsNow = () => get(s, k) ?? seedRows();
    const [first, ...rest] = block.cols;
    const title = t(block.title);
    if (block.seed?.length) {
      // Pre-filled rows (e.g. key dates): fill in the blanks for each one.
      const rows = rowsNow();
      for (let r = 0; r < rows.length; r++) {
        const row = rowsNow()[r];
        const empty = rest.filter((c) => row[c.k] === undefined || row[c.k] === '');
        if (!empty.length) continue;
        for (let ci = 0; ci < empty.length; ci++) {
          const c = empty[ci];
          const v = await answerFor(c, `${row[first.k] || 'This one'}: ${question(c.label)}`);
          if (v === SKIP) { if (ci === 0) break; continue; }
          if (v === BACK) { ci = Math.max(-1, ci - 2); continue; }
          write(s, k, rowsNow().map((x, j) => (j === r ? { ...x, [c.k]: v } : x)));
          await io.say(echo(c, v));
        }
      }
    }
    const count = rowsNow().filter((r) => r[first.k]).length;
    let yn = await askYesNo(count ? `You have ${count} in ${spoken(title).toLowerCase()}. Want to add one?` : `Want to add something to ${spoken(title).toLowerCase()}?`);
    while (yn === 'yes') {
      const row = { id: uid() };
      const name = await answerFor(first, question(first.label));
      if (name === SKIP || name === BACK) break;
      row[first.k] = name;
      write(s, k, [...rowsNow(), row]);
      for (let ci = 0; ci < rest.length; ci++) {
        const c = rest[ci];
        const v = await answerFor(c, question(c.label));
        if (v === SKIP) continue;
        if (v === BACK) { ci = Math.max(-1, ci - 2); continue; }
        write(s, k, rowsNow().map((x) => (x.id === row.id ? { ...x, [c.k]: v } : x)));
      }
      yn = await askYesNo(`${ack()} Add another?`);
    }
  }

  async function runCompare(section, block, s, k) {
    const cur = () => { const v = get(s, k) || {}; return { ...v, options: v.options || [{}, {}, {}] }; };
    const named = () => cur().options.filter((o) => o.name);
    const [nameF, ...fields] = block.fields;
    if (named().length) await io.say(`So far you’re comparing ${listSay(named().map((o) => o.name))}.`);
    let prompt = `What’s the name of ${named().length ? 'another' : 'an'} option to compare? Or say done.`;
    for (;;) {
      const a = await ask(prompt, { chips: ['Done'] });
      if (a === SKIP || a === BACK || saysDone(a)) break;
      let v = cur();
      let idx = v.options.findIndex((o) => !o.name);
      if (idx < 0) { if (v.options.length >= 5) { await io.say('That’s five options, the most I can line up.'); break; } idx = v.options.length; v = { ...v, options: [...v.options, {}] }; }
      write(s, k, { ...v, options: v.options.map((o, i) => (i === idx ? { ...o, [nameF.k]: sentence(a) } : o)) });
      for (let fi = 0; fi < fields.length; fi++) {
        const f = fields[fi];
        const ans = await answerFor(f, question(f.label));
        if (ans === SKIP) continue;
        if (ans === BACK) { fi = Math.max(-1, fi - 2); continue; }
        const now = cur();
        write(s, k, { ...now, options: now.options.map((o, i) => (i === idx ? { ...o, [f.k]: ans } : o)) });
      }
      prompt = `${ack()} Another option, or done?`;
    }
    if (named().length >= 2) {
      const a = await ask(`Do you have a favorite? Say its name, or skip.`, { chips: ['Skip'] });
      if (typeof a === 'string') {
        const pick = bestMatch(a, named(), (o) => o.name, 0.5);
        if (pick) { const v = cur(); write(s, k, { ...v, chosen: v.options.indexOf(v.options.find((o) => o.name === pick.name)) }); await io.say(`${pick.name} is your choice.`); }
      }
    }
    if (block.yn || block.questions) await io.say('The yes or no questions and the questions to ask are on screen whenever you want them.');
  }

  async function runPalette(section, block, s, k) {
    const cur = () => get(s, k) || [];
    if (cur().length) await io.say(`You have ${cur().length} colors so far.`);
    let prompt = 'Tell me your colors, like dusty rose, sage and ivory.';
    for (;;) {
      const a = await ask(prompt, { chips: ['That’s it'] });
      if (a === SKIP || a === BACK || saysDone(a)) break;
      const found = parseColors(a);
      if (!found.length) { prompt = 'I didn’t recognize those colors. Try names like blush, navy, sage or gold.'; continue; }
      const next = [...cur(), ...found.map((c) => ({ id: uid(), hex: c.hex, name: c.name }))].slice(0, 10);
      write(s, k, next);
      prompt = `Added ${listSay(found.map((c) => c.name.toLowerCase()))}. Any more?`;
    }
  }

  async function runMoodboard(section, block, s, k) {
    const v = get(s, k) || {};
    const a = await ask(`${v.words ? `Your words so far are: ${v.words}. ` : ''}Describe the feel you want for ${spoken(t(block.title)).toLowerCase()} in a few words. For example: romantic, candlelit, garden.`, { chips: ['Skip'] });
    if (typeof a === 'string' && !saysDone(a)) {
      const words = a.replace(/^(i want|we want|we re going for|were going for|it s|its|something)\s+/i, '');
      write(s, k, { ...(get(s, k) || {}), words: v.words ? `${v.words}, ${words}` : sentence(words) });
      if (section.id === 'inspiration') {
        const look = get('inspiration', 'look') || {};
        write('inspiration', 'look', { ...look, theme: look.theme ? `${look.theme}\n${sentence(words)}` : sentence(words) });
      }
      await io.say('Saved to your board.');
    }
    io.setAction({ kind: 'photos', board: block.board, label: 'Add photos now' });
    await ask('If you’d like to add photos, tap “Add photos now”. Otherwise say next.', { chips: ['Next'] });
    io.setAction(null);
  }

  async function runBudget(section, block, s, k) {
    const blank = { total: '', cats: [] };
    const seed = () => ({ total: '', cats: BUDGET_SEED.map(([name, items], ci) => ({ id: `c${ci}`, name: t(name), items: items.map((n, i) => ({ id: `c${ci}_${i}`, name: t(n) })) })) });
    const plan = () => get(s, k) ?? (block.custom ? blank : seed());
    if (!Number(plan().total)) {
      const a = await answerFor({ type: 'money' }, 'What’s your total budget?');
      if (typeof a === 'string') { write(s, k, { ...plan(), total: a }); await io.say(`${money(a)}. ${ack()}`); }
    } else await io.say(`Your total budget is ${money(plan().total)}.`);
    let prompt = 'Now tell me any costs you know, like “photographer, four thousand five hundred”, or “we paid a two thousand dollar deposit for the venue”. Say done when you’re finished.';
    for (;;) {
      const a = await ask(prompt, { chips: ['Done'] });
      if (a === SKIP || a === BACK || saysDone(a)) break;
      const amt = parseAmount(a);
      if (amt == null) { prompt = 'I didn’t catch an amount. Try something like “flowers, twelve hundred”.'; continue; }
      const low = a.toLowerCase();
      const field = /paid (it )?(in )?full|paid off|fully paid/.test(low) ? 'full' : /deposit|paid|put down|we ve paid|weve paid|already gave/.test(low) ? 'deposit' : /actual|final|quoted|quote|came to|cost us|it was|the bill/.test(low) ? 'actual' : 'est';
      const label = a.replace(/\$?\s?[\d,.]+\s*(k|thousand|grand|hundred|dollars|bucks)?/gi, ' ')
        .replace(/\b(we|paid|have|ve|a|an|the|of|for|on|to|deposit|estimate|estimated|about|around|roughly|is|was|it|its|budget|actual|final|quoted|quote|cost|costs|dollar|dollars|in full|full|off|put|down|already|gave|and|so|far)\b/gi, ' ')
        .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|grand)\b/gi, ' ')
        .replace(/[^\w&' -]/g, ' ').replace(/\s+/g, ' ').trim();
      const p = plan();
      const all = p.cats.flatMap((c, ci) => c.items.map((it) => ({ it, ci })));
      let hit = label ? bestMatch(label, all, (x) => x.it.name, 0.5) : null;
      let ci; let itemId;
      if (hit) { ci = hit.ci; itemId = hit.it.id; } else {
        const name = sentence(label || 'Other cost');
        let cat = bestMatch(label, p.cats, (c) => c.name, 0.5);
        if (!cat) {
          const where = await ask(`Which category should ${name.toLowerCase()} go in?${p.cats.length ? ` For example ${listSay(p.cats.slice(0, 3).map((c) => c.name))}.` : ''}`);
          cat = typeof where === 'string' ? bestMatch(where, p.cats, (c) => c.name, 0.4) : null;
          if (!cat) cat = { id: uid(), name: typeof where === 'string' && !saysDone(where) ? sentence(where) : 'Other', items: [], isNew: true };
        }
        const p2 = plan();
        const cats = cat.isNew ? [...p2.cats, { id: cat.id, name: cat.name, items: [] }] : p2.cats;
        ci = cats.findIndex((c) => c.id === cat.id);
        itemId = uid();
        write(s, k, { ...p2, cats: cats.map((c, j) => (j === ci ? { ...c, items: [...c.items, { id: itemId, name }] } : c)) });
      }
      const p3 = plan();
      const patch = field === 'full' ? { actual: String(amt), paid: true } : { [field]: String(amt) };
      write(s, k, { ...p3, cats: p3.cats.map((c, j) => (j === ci ? { ...c, items: c.items.map((x) => (x.id === itemId ? { ...x, ...patch } : x)) } : c)) });
      const itName = plan().cats[ci].items.find((x) => x.id === itemId)?.name;
      prompt = `${itName}: ${field === 'deposit' ? 'paid so far' : field === 'full' ? 'paid in full at' : field === 'actual' ? 'actual cost' : 'estimated'} ${money(amt)}. What else?`;
    }
  }

  async function runGuests(section, block, s, k) {
    const list = () => get(s, k) || [];
    if (block.view !== 'rsvp') {
      await io.say(list().length ? `You have ${list().length} guests so far.` : 'Your guest list is empty so far.');
      let prompt = 'Say the names of guests to add, a few at a time. Say done when you’re finished.';
      for (;;) {
        const a = await ask(prompt, { chips: ['Done'] });
        if (a === SKIP || a === BACK || saysDone(a)) break;
        const known = new Set(list().map((g) => (g.name || '').toLowerCase()));
        const names = splitNames(a).filter((n) => !known.has(n.toLowerCase()));
        if (!names.length) { prompt = 'They’re already on your list. Who else?'; continue; }
        write(s, k, [...list(), ...names.map((name) => ({ id: uid(), name, rsvp: 'Pending' }))]);
        prompt = `Added ${listSay(names)}. Who else?`;
      }
    }
    if (!list().length) return;
    let prompt = 'Any RSVP updates? For example, “Maya is coming”, “John can’t make it”, or “Maya wants the fish”. Or say done.';
    for (;;) {
      const a = await ask(prompt, { chips: ['Done'] });
      if (a === SKIP || a === BACK || saysDone(a)) break;
      const g = bestMatch(a, list(), (x) => x.name, 0.5) || bestMatch(a, list(), (x) => (x.name || '').split(' ')[0], 1);
      if (!g) { prompt = 'I couldn’t find that name on your list. Try their full name.'; continue; }
      const low = a.toLowerCase();
      const meal = low.match(/(?:wants|having|chose|chosen|picked|meal is|for dinner|would like)\s+(?:the\s+)?(.+)$/);
      const patch = {};
      if (/can.?t|cannot|not coming|won.?t|declined|regrets|isn.?t coming|is not coming|unable|no\b/.test(low)) patch.rsvp = 'Declined';
      else if (/coming|yes|attending|accepted|will be there|confirmed|is in\b/.test(low)) patch.rsvp = 'Attending';
      if (meal) patch.meal = sentence(meal[1]);
      if (/invit\w* (sent|went out)|sent (the|their|an)? ?invit/.test(low)) patch.invited = true;
      if (/thank you (sent|card|note)|sent (a )?thank/.test(low)) patch.thanked = true;
      if (/gift/.test(low) && /(got|received|gave|sent us)/.test(low)) patch.gift = true;
      if (!Object.keys(patch).length) { prompt = `What’s the update for ${g.name}? Coming, not coming, or their meal?`; continue; }
      write(s, k, list().map((x) => (x.id === g.id ? { ...x, ...patch } : x)));
      prompt = `${g.name}: ${[patch.rsvp && (patch.rsvp === 'Attending' ? 'coming' : 'not coming'), patch.meal && `meal ${patch.meal}`, patch.invited && 'invite sent', patch.thanked && 'thank you sent', patch.gift && 'gift received'].filter(Boolean).join(', ')}. Anyone else?`;
    }
  }

  async function runSeating(section, block, s, k) {
    const own = section.blocks.find((x) => x.custom && x.type === 'guests');
    const guests = () => (own ? get(section.id, own.k) : get('guests', 'list')) || [];
    if (!guests().length) { await io.say('Add some guests first, then we can seat them.'); return; }
    const tables = () => get(s, k) || [];
    let prompt = 'Tell me who sits where, like “put Maya at table three”. Say done when you’re finished.';
    for (;;) {
      const a = await ask(prompt, { chips: ['Done'] });
      if (a === SKIP || a === BACK || saysDone(a)) break;
      const g = bestMatch(a, guests(), (x) => x.name, 0.5) || bestMatch(a, guests(), (x) => (x.name || '').split(' ')[0], 1);
      const head = /head table|top table|sweetheart/.test(a.toLowerCase());
      const n = head ? 0 : parseNumber(a.replace(/^.*?table/i, ''));
      if (!g || (!head && !n)) { prompt = !g ? 'I couldn’t find that guest. Try their full name.' : 'Which table number?'; continue; }
      let ts = tables().map((x) => ({ ...x, seats: x.seats.map((id) => (id === g.id ? '' : id)) }));
      let ti = head ? ts.findIndex((x) => /head/i.test(x.name)) : ts.findIndex((x) => x.name === `Table ${n}`);
      if (ti < 0 && !head) ti = n - 1 < ts.length && !/head/i.test(ts[n - 1]?.name || '') ? n - 1 : -1;
      if (ti < 0) {
        if (head) { ts = [...ts, { id: uid(), name: 'Head table', shape: 'rect', seats: Array(10).fill('') }]; ti = ts.length - 1; } else {
          while (ts.filter((x) => !/head/i.test(x.name)).length < n) ts = [...ts, { id: uid(), name: `Table ${ts.filter((x) => !/head/i.test(x.name)).length + 1}`, shape: 'round', seats: Array(8).fill('') }];
          ti = ts.findIndex((x) => x.name === `Table ${n}`);
        }
      }
      const seat = ts[ti].seats.indexOf('');
      ts = ts.map((x, j) => (j === ti ? { ...x, seats: seat >= 0 ? x.seats.map((id, q) => (q === seat ? g.id : id)) : [...x.seats, g.id] } : x));
      write(s, k, ts);
      prompt = `${g.name} is at ${ts[ti].name.toLowerCase()}. Who’s next?`;
    }
  }

  const RUNNERS = { fields: runFields, notes: runNotes, checklist: runChecklist, list: runList, compare: runCompare, palette: runPalette, moodboard: runMoodboard, budget: runBudget, guests: runGuests, seating: runSeating };

  async function runSection(section) {
    api.goSection(section.id);
    const data = api.getData();
    const parts = section.blocks.filter((b) => !isBlockHidden(data, section.id, b) && RUNNERS[b.type]);
    await io.say(`Let’s work on ${section.title}.${parts.length > 1 ? ` There ${parts.length === 1 ? 'is' : 'are'} ${parts.length} parts. Say “next part” any time to move on.` : ''}`);
    if (!parts.length) { await io.say('There’s nothing here I can do by voice yet. You can add parts on screen.'); return; }
    let start = 0;
    if (parts.length > 4) {
      const names = parts.map((b) => spoken(t(blockTitle(b))));
      const a = await ask(`Want to go in order, or jump to a part? Say start, or a part like ${names[1]} or ${names[2]}.`, { chips: ['Start'] });
      if (typeof a === 'string') { const hit = bestMatch(a, names, (x) => x, 0.6); if (hit) start = names.indexOf(hit); }
    }
    for (const b of parts.slice(start)) {
      const [s, k] = storeOf(section, b);
      io.setContext({ section: section.title, part: t(blockTitle(b)) });
      api.focusBlock?.(section.id, b);
      if (parts.length > 1) await io.say(`${spoken(t(blockTitle(b)))}.`);
      try { await RUNNERS[b.type](section, b, s, k); } catch (e) { if (!(e instanceof SkipPart)) throw e; }
    }
    io.setContext({ section: section.title, part: null });
  }

  async function chooseSection(prompt) {
    for (;;) {
      const a = await ask(prompt, { chips: ['Next', 'What’s left'] });
      if (a === BACK) continue;
      const list = sections();
      if (a === SKIP || /^(next|where we left off|pick up where we left off|you choose|you pick|anything|surprise me|wherever|start|lets start|start at the beginning|from the top)$/i.test(String(a).replace(/[’'.!]/g, '').trim())) {
        return list.find((s) => api.progressOf(s) < 0.99 && !visited.has(s.id)) || list.find((s) => !visited.has(s.id)) || list[0];
      }
      const s = findSection(a);
      if (s) return s;
      prompt = `I didn’t find that one. Your sections are ${listSay(list.map((x) => x.title))}. Which would you like?`;
    }
  }

  const visited = new Set();
  async function run() {
    const list = sections();
    const names = [api.planner.nameA, api.planner.nameB].filter(Boolean);
    const open = list.filter((s) => api.progressOf(s) < 0.99).slice(0, 3);
    let section = null;
    try {
      try {
        const hr = new Date().getHours();
        const hello = hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening';
        section = await chooseSection(`${hello}, ${listSay(names)}! I’m here to help you plan. Which part would you like to work on? You could say ${listSay((open.length ? open : list.slice(0, 3)).map((s) => s.title))}, or just say “next” and I’ll pick up where you left off.`);
      } catch (e) {
        if (!(e instanceof Switch)) throw e;
        section = sections().find((s) => s.id === e.id);
      }
      for (;;) {
        try {
          visited.add(section.id);
          await runSection(section);
          const all = sections();
          const idx = all.findIndex((s) => s.id === section.id);
          const next = all.slice(idx + 1).find((s) => !visited.has(s.id)) || all.find((s) => !visited.has(s.id) && api.progressOf(s) < 0.99);
          if (!next) { await io.say(`That’s ${section.title} for now, and you’ve been through every section. Amazing work.`); throw new Stop(); }
          const yn = await askYesNo(`Nice work on ${section.title}. Next in your order is ${next.title}. Shall we keep going?`, { chips: ['Yes', 'No'] });
          section = yn === 'yes' || yn === SKIP ? next : await chooseSection('Which section would you like to do instead? Or say stop.');
        } catch (e) {
          if (e instanceof Switch) { section = sections().find((s) => s.id === e.id) || section; continue; }
          throw e;
        }
      }
    } catch (e) {
      if (!(e instanceof Stop)) throw e;
      io.setAction(null);
      await io.say('Great work. Everything is saved, and you’ll see it all in your planner.');
    }
  }
  return { run };
}
