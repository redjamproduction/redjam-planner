// Zola guest lists, both ways, entirely in the browser.
//
// In: the normal guest upload calls looksLikeZola(); when it says yes, zolaGuests()
// reads every layout Zola produces (one row per household with partner / plus one /
// additional guest / child columns, one row per guest with a group column, or the
// RSVP export with one row per guest per event) and mergeGuests() folds the result
// into the planner's list, updating people already there instead of adding them twice.
//
// Out: zolaRows() builds Zola's own guest upload template, one row per household:
//   Name, Plus One, Email Address, Phone Number, Street Address 1, Street Address 2,
//   City, State/Region, Postal Code, Additional Guest 1, Additional Guest 2
// (from Zola's published template, zola-web-assets…/Zola-Guest-Upload-Template.csv).
// More additional-guest columns, and Country, are added only when someone needs them.
import { norm } from './sheets.js';

const uid = () => Math.random().toString(36).slice(2, 10);
const text = (v) => (v == null ? '' : String(v).trim());
const join = (...p) => p.map(text).filter(Boolean).join(' ');

export const ZOLA_HEADERS = ['Name', 'Plus One', 'Email Address', 'Phone Number', 'Street Address 1', 'Street Address 2', 'City', 'State/Region', 'Postal Code', 'Additional Guest 1', 'Additional Guest 2'];

// ── Reading answers ────────────────────────────────────────────────
export function rsvpOf(v) {
  if (v === true) return 'Attending';
  if (v === false) return 'Declined';
  const s = norm(v);
  if (!s) return 'Pending';
  if (/^(no ?t? ?(yet )?(respon|repl|answer)|awaiting|pending|invited|unknown|maybe|tbd|tentative|not sent|no rsvp|unanswered)/.test(s)) return 'Pending';
  if (/^(y|yes|attending|attend|accepted|accepts?|coming|confirmed|going|will attend|joyfully|happily|delighted|definitely)\b/.test(s)) return 'Attending';
  if (/^(n|no|not attending|declined?|declines|not coming|not going|regrets?|regretfully|can t|cannot|unable|won t|will not|sadly)\b/.test(s)) return 'Declined';
  return 'Pending';
}
const yesNo = (v) => {
  const s = norm(v);
  if (v === true || /^(y|yes|true|1|allowed|plus one)$/.test(s)) return true;
  if (v === false || !s || /^(n|no|false|0|none)$/.test(s)) return false;
  return null; // something else: a name
};

// ── Recognising a Zola file ────────────────────────────────────────
const ZOLA_SIGNS = [
  'additional guest 1', 'street address 1', 'state region', 'email address', 'phone number', 'plus one',
  'partner first name', 'partner last name', 'partner title', 'child 1 first name', 'child 1 name', 'relationship to you',
  'guest group', 'guest group id', 'guest group name', 'affiliation', 'tier', 'invited to', 'zip postal code',
];
export function looksLikeZola(sheets, fileName = '') {
  const named = /zola/i.test(fileName) || sheets.some((s) => /zola/i.test(s.name || ''));
  for (const s of sheets) {
    for (const r of (s.rows || []).slice(0, 10)) {
      const h = new Set((r || []).map(norm).filter(Boolean));
      const hits = ZOLA_SIGNS.filter((w) => h.has(w)).length;
      // The template's distinctive pair, or a few Zola-only headers together.
      if ((h.has('additional guest 1') && h.has('plus one')) || (h.has('street address 1') && h.has('state region'))) return true;
      if (hits >= 3 || (named && hits >= 1)) return true;
      if (named && [...h].some((x) => /rsvp|meal|first name|^name$/.test(x))) return true;
    }
  }
  return false;
}

// ── Columns ────────────────────────────────────────────────────────
const FIXED = {
  title: ['title', 'prefix', 'salutation'], first: ['first name', 'first', 'given name', 'guest first name'], last: ['last name', 'last', 'surname', 'guest last name'], suffix: ['suffix'],
  name: ['name', 'full name', 'guest name', 'guest', 'primary guest', 'primary guest name'],
  pTitle: ['partner title'], pFirst: ['partner first name', 'plus one first name', 'guest 2 first name'], pLast: ['partner last name', 'plus one last name', 'guest 2 last name'], pSuffix: ['partner suffix'],
  plus: ['plus one', 'plus one name', 'partner name', 'partner', 'plus 1', 'plus one guest', 'guest 2', 'guest 2 name'],
  household: ['household', 'household name', 'party', 'party name', 'guest group', 'guest group name', 'group', 'group name', 'family', 'family name'],
  groupId: ['guest group id', 'group id', 'household id', 'party id'],
  envelope: ['name on envelope', 'envelope name', 'addressee', 'addressed to', 'mailing name'],
  email: ['email address', 'email', 'e mail'], phone: ['phone number', 'phone', 'mobile', 'cell', 'telephone'],
  street: ['street address 1', 'address line 1', 'address 1', 'street address', 'address', 'street', 'mailing address'],
  street2: ['street address 2', 'address line 2', 'address 2', 'apt', 'suite', 'unit'],
  city: ['city', 'town'], state: ['state region', 'state', 'state province', 'province', 'region'],
  zip: ['postal code', 'zip postal code', 'zip', 'zip code', 'postcode'], country: ['country'],
  relationship: ['relationship to you', 'relationship', 'affiliation', 'side', 'relationship to couple', 'guest of'],
  tier: ['tier', 'list', 'a b list', 'priority'],
  tags: ['tags', 'tag', 'labels', 'categories'],
  event: ['event', 'event name', 'events'],
  rsvp: ['rsvp', 'rsvp status', 'response', 'attending', 'attendance', 'status', 'rsvp response'],
  meal: ['meal', 'meal choice', 'meal selection', 'entree', 'entree choice', 'menu choice', 'menu selection', 'dinner choice'],
  dietary: ['dietary restrictions', 'dietary', 'dietary needs', 'dietary requirements', 'allergies', 'food allergies'],
  invited: ['invited'],
  table: ['table', 'table number', 'table name'],
  child: ['child', 'is child', 'child guest', 'age group'],
};
const MEMBER = /^(?:additional guest|child|kid|guest|household member|member) (\d+)(?: (first name|last name|name|title|suffix))?$/;
const RSVP_WORD = /\b(rsvp|response|attending|attendance|will attend|accept)\b/;
const MEAL_WORD = /\b(meal|entree|menu|dinner choice|main course|food choice)\b/;
const INVITED_WORD = /\binvited\b/;
const strip = (h, re) => h.replace(re, ' ').replace(/\b(to|for|status|choice|selection|the)\b/g, ' ').replace(/\s+/g, ' ').trim();

function headerRow(rows) {
  let best = -1; let bestN = 0;
  for (let r = 0; r < Math.min(12, rows.length); r++) {
    const n = (rows[r] || []).map(norm).filter((h) => Object.values(FIXED).some((w) => w.includes(h)) || MEMBER.test(h)).length;
    if (n > bestN) { best = r; bestN = n; }
  }
  return bestN >= 1 ? best : -1;
}

function mapHeaders(head) {
  const m = {}; const members = {}; const events = {}; const extras = [];
  head.forEach((raw, ci) => {
    const h = norm(raw); if (!h) return;
    const fixed = Object.entries(FIXED).find(([k, w]) => m[k] == null && w.includes(h));
    if (fixed) { m[fixed[0]] = ci; return; }
    const mm = h.match(MEMBER);
    if (mm) { const n = Number(mm[1]); const part = mm[2] || 'name'; (members[n] ||= {})[part.split(' ')[0]] = ci; return; }
    // Per-event columns: "Wedding RSVP", "Rehearsal Dinner - Meal", "Invited to Welcome Party".
    for (const [kind, re] of [['meal', MEAL_WORD], ['rsvp', RSVP_WORD], ['invited', INVITED_WORD]]) {
      if (re.test(h)) {
        const ev = strip(h, re);
        if (ev) { const key = ev; (events[key] ||= { label: text(raw).replace(new RegExp(re.source, 'i'), '').replace(/^[\s:–—\-|/()]+|[\s:–—\-|/()]+$/g, '').replace(/\s+(to|for)$/i, '').replace(/^(to|for)\s+/i, '').trim() || ev })[kind] = ci; return; }
      }
    }
    extras.push({ ci, q: text(raw) });
  });
  return { m, members, events, extras };
}

// "Your Family" → first partner, "Your Partner's Friend" → second partner; names work too.
function sideAndType(v, nameA, nameB) {
  const s = norm(v); if (!s) return {};
  const out = {};
  if (/\bboth\b|mutual|shared|\bour\b/.test(s)) out.side = 'Both';
  else if (nameA && s.includes(norm(nameA))) out.side = nameA;
  else if (nameB && s.includes(norm(nameB))) out.side = nameB;
  else if (/partner s|partners|fianc/.test(s)) out.side = nameB || '';
  else if (/^your\b/.test(s)) out.side = nameA || '';
  if (/family friend/.test(s)) out.type = 'Friend';
  else if (/family|parent|sibling|cousin|aunt|uncle|grand/.test(s)) out.type = 'Family';
  else if (/friend/.test(s)) out.type = 'Friend';
  else if (/work|colleague|coworker|co worker/.test(s)) out.type = 'Work';
  if (!out.side) delete out.side;
  return out;
}

const pad = (z, country) => (/^\d{3,4}$/.test(z) && (!country || /^(us|usa|united states)/i.test(country)) ? z.padStart(5, '0') : z);
export function addressText(a) {
  return [a.street, a.street2, [a.city, [a.state, a.zip].filter(Boolean).join(' ')].filter(Boolean).join(', '), a.country].map(text).filter(Boolean).join(', ');
}

// ── Reading a Zola file ────────────────────────────────────────────
export function zolaGuests(sheets, { nameA = '', nameB = '' } = {}) {
  const people = new Map(); // norm(name) → guest
  const order = [];
  let rowsRead = 0; let lastPrimary = null; const used = new Set(); const eventNames = new Set();
  const MAIN = /wedding|reception|ceremony|main|big day/i;

  const upsert = (name, fields) => {
    const key = norm(name); if (!key) return null;
    let g = people.get(key);
    if (!g) { g = { id: uid(), name: text(name), rsvp: 'Pending' }; people.set(key, g); order.push(g); }
    for (const [k, v] of Object.entries(fields)) {
      if (v == null || v === '' || (Array.isArray(v) && !v.length)) continue;
      if (k === 'events') {
        g.events ||= [];
        for (const e of v) {
          const hit = g.events.find((x) => norm(x.name) === norm(e.name));
          if (hit) Object.assign(hit, Object.fromEntries(Object.entries(e).filter(([, x]) => x !== '' && x != null)));
          else g.events.push({ ...e });
        }
      } else if (k === 'answers') {
        g.answers ||= [];
        for (const a of v) { if (!g.answers.some((x) => x.q === a.q && x.a === a.a)) g.answers.push(a); }
      } else if (k === 'rsvp') {
        if (v !== 'Pending' || !g.rsvp) g.rsvp = v;
      } else g[k] = v;
    }
    return g;
  };

  for (const sheet of sheets) {
    const rows = sheet.rows || [];
    const hr = headerRow(rows); if (hr < 0) continue;
    const { m, members, events, extras } = mapHeaders(rows[hr]);
    if (m.name == null && m.first == null) continue;
    Object.keys(m).forEach((k) => used.add(k));
    if (Object.keys(members).length) used.add('members');
    Object.values(events).forEach((e) => eventNames.add(e.label));
    const cell = (r, k) => (m[k] != null ? r[m[k]] : undefined);
    const tx = (r, k) => text(cell(r, k));

    for (const r of rows.slice(hr + 1)) {
      if (!r || !r.some((c) => text(c))) continue;
      const fullName = (tx(r, 'first') || tx(r, 'last')) ? join(tx(r, 'first'), tx(r, 'last'), tx(r, 'suffix')) : tx(r, 'name');
      if (!fullName || /^(name|total|totals)$/i.test(fullName)) continue;
      rowsRead++;
      // An unnamed plus one ("Guest", "Plus One", "Guest of Emily") is a yes on the guest before.
      if (/^(guest|plus one|plus 1|\+ ?1|tbd|unknown|unnamed guest)( of .*)?$|^.+'s guest$/i.test(fullName)) { if (lastPrimary) lastPrimary.plusOne = true; continue; }
      const country = tx(r, 'country');
      const addr = { street: tx(r, 'street'), street2: tx(r, 'street2'), city: tx(r, 'city'), state: tx(r, 'state'), zip: pad(tx(r, 'zip'), country), country };
      const hasAddr = Object.values(addr).some(Boolean);
      const lastName = tx(r, 'last') || fullName.split(' ').slice(-1)[0];
      const household = tx(r, 'household') || tx(r, 'groupId') || '';
      const st = sideAndType(cell(r, 'relationship'), nameA, nameB);
      const tags = tx(r, 'tags');
      const tier = tx(r, 'tier');

      // This row's own answers: one event (RSVP export) or columns per event.
      const evs = [];
      const evName = tx(r, 'event');
      if (evName) { eventNames.add(evName); evs.push({ name: evName, rsvp: m.rsvp != null ? rsvpOf(cell(r, 'rsvp')) : 'Pending', ...(tx(r, 'meal') ? { meal: tx(r, 'meal') } : {}) }); }
      for (const e of Object.values(events)) {
        const ev = { name: e.label };
        if (e.rsvp != null && text(r[e.rsvp])) ev.rsvp = rsvpOf(r[e.rsvp]);
        if (e.meal != null && text(r[e.meal])) ev.meal = text(r[e.meal]);
        if (e.invited != null) { const inv = yesNo(r[e.invited]); if (inv === false && !ev.rsvp) continue; ev.invited = inv !== false; }
        if (ev.rsvp || ev.meal || ev.invited) { ev.rsvp ||= 'Pending'; evs.push(ev); }
      }
      // The wedding itself sets the main RSVP and meal; otherwise the first event does.
      const main = evs.find((e) => MAIN.test(e.name)) || (evs.length === 1 ? evs[0] : null) || evs.find((e) => e.rsvp && e.rsvp !== 'Pending');
      const rsvp = evName ? (main && main === evs[0] && MAIN.test(evName) ? evs[0].rsvp : null)
        : (m.rsvp != null ? rsvpOf(cell(r, 'rsvp')) : main?.rsvp);
      const meal = evName ? (MAIN.test(evName) ? tx(r, 'meal') : '') : (tx(r, 'meal') || main?.meal || '');
      const answers = extras.filter((x) => text(r[x.ci])).map((x) => ({ q: x.q, a: text(r[x.ci]) }));
      if (tx(r, 'table')) answers.push({ q: 'Zola table', a: tx(r, 'table') });
      if (tier) answers.push({ q: 'Tier', a: tier });
      if (tx(r, 'envelope')) answers.push({ q: 'Name on envelope', a: tx(r, 'envelope') });

      const primary = upsert(fullName, {
        household, ...st, email: tx(r, 'email'), phone: tx(r, 'phone'),
        ...(hasAddr ? { address: addressText(addr), addr } : {}),
        rsvp: rsvp || (evName ? null : undefined), meal, dietary: tx(r, 'dietary'), tags,
        events: evs, answers,
        ...(yesNo(cell(r, 'child')) || /child|kid|minor/i.test(tx(r, 'child')) ? { child: true } : {}),
      });
      if (!primary) continue;
      if (!primary.rsvp) primary.rsvp = 'Pending';
      lastPrimary = primary;

      // Others on the same row: partner, plus one, additional guests / children.
      const hh = household || primary.household || `${lastName} household`;
      const companions = [];
      const partner = join(tx(r, 'pFirst'), tx(r, 'pLast'), tx(r, 'pSuffix'));
      if (partner) companions.push({ name: partner.includes(' ') ? partner : join(partner, lastName), kind: 'partner' });
      const plusRaw = cell(r, 'plus');
      const plusYes = yesNo(plusRaw);
      if (plusYes === null) companions.push({ name: text(plusRaw), kind: 'plus' });
      else if (plusYes === true && !partner) primary.plusOne = true;
      for (const n of Object.keys(members).map(Number).sort((a, b) => a - b)) {
        const c = members[n];
        const nm = c.name != null ? text(r[c.name]) : join(r[c.first], r[c.last] ?? '');
        if (nm) companions.push({ name: c.first != null && c.last == null && !nm.includes(' ') ? join(nm, lastName) : nm, kind: 'member' });
      }
      if (companions.length && !primary.household) { primary.household = hh; primary.hhGuess = true; }
      for (const c of companions) {
        if (!c.name || norm(c.name) === norm(primary.name)) continue;
        const g = upsert(c.name, {
          household: primary.household,
          ...(primary.side ? { side: primary.side } : {}),
          // Zola's Plus One column holds partners as well as plus ones, so only the link is kept.
          ...(c.kind === 'plus' ? { plusOf: primary.id } : {}),
          ...(primary.type ? { type: primary.type } : {}),
          ...(c.kind === 'member' ? { child: true } : {}),
        });
        if (!g) continue;
        if (primary.hhGuess) g.hhGuess = true;
        // Household rows carry one answer for everyone on them.
        if (!evName && g.rsvp === 'Pending' && primary.rsvp !== 'Pending') g.rsvp = primary.rsvp;
        if (!evName && evs.length && !g.events) g.events = evs.map((e) => { const { meal: _m, ...rest } = e; return rest; });
      }
    }
  }
  // Long RSVP exports: a guest with only non-wedding events and no main answer takes the first answered one.
  for (const g of order) {
    if (g.rsvp === 'Pending' && g.events?.length) {
      const main = g.events.find((e) => MAIN.test(e.name)) || g.events.find((e) => e.rsvp !== 'Pending');
      if (main) { g.rsvp = main.rsvp || 'Pending'; if (!g.meal && main.meal) g.meal = main.meal; }
    }
  }
  return { guests: order.slice(0, 2000), rows: rowsRead, events: [...eventNames], used: [...used] };
}

// ── Merging into the planner ───────────────────────────────────────
// Zola wins for contact details, RSVPs and meals (it's where guests answer);
// the couple's own side / friend-family labels are kept when already set.
// Guest ids never change, so seats at tables stay put.
const ALWAYS = ['email', 'phone', 'address', 'meal', 'dietary', 'household', 'tags', 'plusOne', 'child'];
const SUFFIX = / (jr|sr|ii|iii|iv|phd|md|esq)$/;
const bare = (n) => norm(n).replace(SUFFIX, '');
export function mergeGuests(existing = [], incoming = []) {
  const list = existing.map((g) => ({ ...g }));
  const byName = new Map(list.map((g) => [norm(g.name), g]));
  list.forEach((g) => { if (!byName.has(bare(g.name))) byName.set(bare(g.name), g); });
  const byEmail = new Map();
  list.forEach((g) => { const e = norm(g.email); if (e) byEmail.set(e, byEmail.has(e) ? null : g); });
  const idMap = {}; // incoming id → planner id (for plus-one links)
  const added = []; const updated = []; const rsvpChanged = []; const mealChanged = [];
  for (const inc of incoming) {
    const hit = byName.get(norm(inc.name)) || byName.get(bare(inc.name)) || (inc.email && byEmail.get(norm(inc.email))) || null;
    if (!hit) {
      const { hhGuess: _h, ...g } = inc;
      list.push(g); byName.set(norm(g.name), g); added.push(g); idMap[inc.id] = g.id;
      continue;
    }
    idMap[inc.id] = hit.id;
    let changed = false;
    const set = (k, v) => { if (JSON.stringify(hit[k]) !== JSON.stringify(v)) { hit[k] = v; changed = true; } };
    for (const k of ALWAYS) {
      if (inc[k] == null || inc[k] === '') continue;
      // A household name we made up ("Baker household") never replaces one the couple chose.
      if (k === 'household' && inc.hhGuess && hit.household) continue;
      set(k, inc[k]);
    }
    if (inc.addr && hit.address === inc.address) hit.addr = inc.addr; // kept quietly, for exporting back
    for (const k of ['side', 'type']) if (inc[k] && !hit[k]) set(k, inc[k]);
    if (inc.rsvp && inc.rsvp !== 'Pending' && inc.rsvp !== (hit.rsvp || 'Pending')) { rsvpChanged.push(hit); set('rsvp', inc.rsvp); }
    if (inc.meal && inc.meal !== hit.meal) mealChanged.push(hit);
    if (inc.events?.length) {
      const evs = (hit.events || []).map((e) => ({ ...e }));
      for (const e of inc.events) {
        const x = evs.find((y) => norm(y.name) === norm(e.name));
        if (x) Object.assign(x, e); else evs.push({ ...e });
      }
      set('events', evs);
    }
    if (inc.answers?.length) {
      const ans = [...(hit.answers || [])];
      for (const a of inc.answers) { const i = ans.findIndex((y) => y.q === a.q); if (i >= 0) ans[i] = a; else ans.push(a); }
      set('answers', ans);
    }
    if (changed) updated.push(hit);
  }
  for (const g of list) if (g.plusOf && idMap[g.plusOf]) g.plusOf = idMap[g.plusOf];
  return { list, added, updated, rsvpChanged, mealChanged: mealChanged.filter((g, i, a) => a.indexOf(g) === i) };
}

// ── Writing Zola's upload template ─────────────────────────────────
// Split a typed address back into Zola's columns. Imported guests keep the original parts.
export function splitAddress(g) {
  if (g.addr && addressText(g.addr) === text(g.address)) return g.addr;
  const parts = text(g.address).split(/\s*[,\n]\s*/).filter(Boolean);
  const a = { street: '', street2: '', city: '', state: '', zip: '', country: '' };
  if (!parts.length) return a;
  // "…, NY 10016, USA": a word-only last piece after the zip is the country.
  if (parts.length > 2 && /^[A-Za-z .]{3,}$/.test(parts[parts.length - 1]) && /\d/.test(parts[parts.length - 2])) a.country = parts.pop();
  let i = parts.length - 1;
  const sz = parts[i].match(/^([A-Za-z][A-Za-z .]*?)\s+(\d{5}(?:-\d{4})?|[A-Z]\d[A-Z] ?\d[A-Z]\d|\d{4,6})$/i);
  if (sz && parts.length > 1) { a.state = sz[1]; a.zip = sz[2]; i--; } else if (/^\d{4,6}$/.test(parts[i]) && parts.length > 1) { a.zip = parts[i]; i--; }
  if (i >= 1) {
    // "City ST" in one piece, or a lone state before the zip.
    if (!a.state && /^[A-Z]{2}$/.test(parts[i]) && i >= 2) { a.state = parts[i]; i--; }
    a.city = parts[i]; i--;
    if (!a.state) { const cs = a.city.match(/^(.+?)\s+([A-Z]{2})$/); if (cs) { a.city = cs[1]; a.state = cs[2]; } }
  }
  a.street = parts[0] || '';
  if (i >= 1) a.street2 = parts.slice(1, i + 1).join(', ');
  return a;
}

// Households: same Household value, or a plus one right after (or linked to) their guest.
export function zolaHouseholds(list = []) {
  const groups = []; const byHh = new Map(); const byId = new Map();
  let last = null;
  for (const g of list) {
    if (!text(g.name)) continue;
    const hh = norm(g.household);
    const isPlus = g.type === 'Plus one' || g.plusOf;
    let grp = (g.plusOf && byId.get(g.plusOf)) || (hh && byHh.get(hh)) || (isPlus && !hh && last) || null;
    if (!grp) { grp = { primary: null, plus: null, others: [] }; groups.push(grp); if (hh) byHh.set(hh, grp); }
    if (isPlus && grp.primary && !grp.plus) grp.plus = g;
    else if (!grp.primary) grp.primary = g;
    else grp.others.push(g);
    byId.set(g.id, grp);
    if (!isPlus) last = grp;
  }
  // A group that only got a plus one / children still needs someone in the Name column.
  for (const grp of groups) {
    if (!grp.primary) grp.primary = grp.plus || grp.others.shift();
    if (grp.primary === grp.plus) grp.plus = null;
    // The partner of a couple sits in Plus One when the household has no separate plus one.
    if (!grp.plus && !grp.primary.plusOne) {
      const i = grp.others.findIndex((o) => !o.child);
      if (i >= 0) grp.plus = grp.others.splice(i, 1)[0];
    }
  }
  return groups;
}

export function zolaRows(list = []) {
  const groups = zolaHouseholds(list);
  const extra = Math.max(2, ...groups.map((g) => g.others.length));
  const addrs = groups.map((g) => {
    const own = splitAddress(g.primary);
    if (Object.values(own).some(Boolean)) return own;
    const other = [g.plus, ...g.others].filter(Boolean).find((o) => text(o.address));
    return other ? splitAddress(other) : own;
  });
  const needCountry = addrs.some((a) => a.country && !/^(us|u s|usa|u s a|united states|united states of america)$/i.test(norm(a.country)));
  const head = [...ZOLA_HEADERS.slice(0, 9), ...Array.from({ length: extra }, (_, i) => `Additional Guest ${i + 1}`), ...(needCountry ? ['Country'] : [])];
  const body = groups.map((g, i) => {
    const p = g.primary; const a = addrs[i];
    const contact = (k) => text(p[k]) || text([g.plus, ...g.others].find((o) => o && text(o[k]))?.[k]);
    return [
      text(p.name),
      g.plus ? text(g.plus.name) : (p.plusOne ? 'Yes' : ''),
      contact('email'), contact('phone'),
      a.street, a.street2, a.city, a.state, a.zip,
      ...Array.from({ length: extra }, (_, j) => text(g.others[j]?.name)),
      ...(needCountry ? [a.country] : []),
    ];
  });
  return [head, ...body];
}
