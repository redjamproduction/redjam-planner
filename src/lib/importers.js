// Turn someone else's spreadsheet into a budget or a guest list, as best we can.
import { mapColumns, norm, parseDate, parseMoney, truthy } from './sheets.js';

const uid = () => Math.random().toString(36).slice(2, 10);
const text = (v) => (v == null ? '' : String(v).trim());

// ── Budget ──────────────────────────────────────────────────────────
// Most specific first: a column goes to the first key that claims it.
const BUDGET_COLS = {
  paid: ['paid in full', 'fully paid', 'paid off', 'paid y n', 'settled', 'paid'],
  due: ['balance due', 'due date', 'due', 'payment due', 'date due', 'payment date', 'deadline', 'date'],
  deposit: ['paid so far', 'amount paid', 'deposit', 'deposits', 'deposit paid', 'paid to date', 'payments made', 'payment made'],
  actual: ['actual', 'actual cost', 'actual amount', 'actual spend', 'final', 'final cost', 'spent', 'real cost', 'total cost', 'quote', 'quoted'],
  est: ['estimated', 'estimate', 'est', 'est cost', 'estimated cost', 'budget', 'budgeted', 'planned', 'projected', 'allocated', 'expected', 'target', 'cost', 'amount', 'price'],
  cat: ['category', 'categories', 'group', 'section', 'area', 'type'],
  name: ['item', 'items', 'description', 'expense', 'expenses', 'name', 'service', 'line item', 'details', 'what', 'detail'],
  vendor: ['vendor', 'vendors', 'supplier', 'company', 'provider', 'business', 'who'],
  skip: ['still to pay', 'left to pay', 'balance', 'remaining', 'difference', 'variance', 'left', 'owed', 'notes', 'note', 'comments', 'percent', '%'],
};
const isTotalRow = (s) => /^(sub ?)?totals?\b|\btotals?$|^grand total|^overall/.test(norm(s));
const TOTAL_BUDGET = /^(total|overall|wedding)? ?budget( total| amount)?$|^total budget|^budget total|^our budget|^max(imum)? budget/;

function budgetFromSheet({ name: sheetName, rows }) {
  const found = mapColumns(rows, BUDGET_COLS);
  const m = found.map;
  let total = null;
  // A "Total budget: 30,000" line anywhere near the top.
  for (const r of rows) {
    for (let i = 0; i < (r?.length || 0) - 1; i++) {
      if (TOTAL_BUDGET.test(norm(r[i]))) {
        const n = (r.slice(i + 1).map(parseMoney).find((x) => x != null && x > 0));
        if (n) { total = n; break; }
      }
    }
    if (total) break;
  }
  if (found.row < 0) {
    // No headers: first text column is the item, first numeric column the estimate.
    const body = rows.filter((r) => r?.some((c) => text(c)));
    const textCol = [0, 1, 2].find((c) => body.filter((r) => text(r[c]) && parseMoney(r[c]) == null).length > body.length / 2) ?? 0;
    const numCol = [1, 2, 3, 4, 5].find((c) => c !== textCol && body.filter((r) => parseMoney(r[c]) != null).length > body.length / 3);
    if (numCol == null) return { cats: [], total, matched: [] };
    m.name = textCol; m.est = numCol;
  }
  if (m.name == null && m.cat != null) { m.name = m.cat; delete m.cat; }
  if (m.name == null) m.name = [0, 1, 2].find((c) => !Object.values(m).includes(c)) ?? 0;
  // "Paid" holding amounts is really "paid so far".
  const body = rows.slice(found.row + 1);
  if (m.paid != null && m.deposit == null && body.filter((r) => parseMoney(r?.[m.paid]) > 1).length > 1) { m.deposit = m.paid; delete m.paid; }
  if (m.deposit != null && m.paid == null && body.filter((r) => text(r?.[m.deposit])).length > 1
    && body.filter((r) => text(r?.[m.deposit])).every((r) => parseMoney(r[m.deposit]) == null || r[m.deposit] === true)) { m.paid = m.deposit; delete m.deposit; }
  if (m.est == null && m.actual != null) { m.est = m.actual; delete m.actual; }

  const cats = []; const byName = new Map();
  const catFor = (nm) => {
    const key = norm(nm) || 'other';
    if (!byName.has(key)) { const c = { id: uid(), name: text(nm) || 'Other', items: [] }; byName.set(key, c); cats.push(c); }
    return byName.get(key);
  };
  let current = null;
  for (const r of body) {
    if (!r || !r.some((c) => text(c) !== '' && c !== false)) continue;
    const label = text(r[m.name]);
    const nums = ['est', 'actual', 'deposit'].map((k) => (m[k] != null ? parseMoney(r[m[k]]) : null));
    const hasNum = nums.some((n) => n != null && n !== 0);
    if (isTotalRow(label) || r.some((c, i) => i !== m.name && typeof c === 'string' && isTotalRow(c) && i < 2)) continue;
    if (TOTAL_BUDGET.test(norm(label))) continue;
    // A heading row (text only, no amounts) starts a category when there's no category column.
    if (m.cat == null && label && !hasNum && !text(r[m.vendor]) && r.filter((c) => text(c)).length === 1) { current = label; continue; }
    if (!label && !hasNum) continue;
    const catName = m.cat != null ? (text(r[m.cat]) || current || sheetName) : (current || sheetName);
    if (m.cat != null && text(r[m.cat])) current = text(r[m.cat]);
    const [est, actual, deposit] = nums;
    catFor(catName).items.push({
      id: uid(),
      name: label || 'Item',
      vendor: m.vendor != null ? text(r[m.vendor]) : '',
      est: est != null ? String(est) : '',
      actual: actual != null ? String(actual) : '',
      deposit: deposit != null ? String(deposit) : '',
      due: m.due != null ? parseDate(r[m.due]) : '',
      paid: m.paid != null ? truthy(r[m.paid]) : false,
    });
  }
  const labels = { name: 'Item', cat: 'Category', vendor: 'Vendor', est: 'Estimated', actual: 'Actual', deposit: 'Paid so far', due: 'Due date', paid: 'Paid in full' };
  return { cats: cats.filter((c) => c.items.length), total, matched: Object.keys(labels).filter((k) => m[k] != null).map((k) => labels[k]) };
}

export function budgetFromSheets(sheets) {
  const results = sheets.map((s) => ({ s, r: budgetFromSheet(s) })).filter((x) => x.r.cats.length);
  if (!results.length) return null;
  // One sheet with clear structure wins; otherwise combine sheets (each sheet a category).
  results.sort((a, b) => b.r.cats.reduce((n, c) => n + c.items.length, 0) - a.r.cats.reduce((n, c) => n + c.items.length, 0));
  const useAll = results.length > 1 && results.every((x) => x.r.cats.length === 1 && x.r.cats[0].name === x.s.name);
  const picked = useAll ? results : [results[0]];
  const cats = picked.flatMap((x) => x.r.cats).slice(0, 60).map((c) => ({ ...c, items: c.items.slice(0, 200) }));
  const total = picked.map((x) => x.r.total).find(Boolean) || null;
  const items = cats.flatMap((c) => c.items);
  return {
    cats, total, matched: [...new Set(picked.flatMap((x) => x.r.matched))],
    count: items.length,
    est: items.reduce((a, i) => a + (Number(i.est) || 0), 0),
  };
}

// Merge imported categories into an existing plan (same-named categories combine).
export function mergeBudget(plan, imp, mode) {
  if (mode === 'replace') return { ...plan, total: imp.total ? String(imp.total) : plan.total, cats: imp.cats };
  const cats = plan.cats.map((c) => ({ ...c, items: [...c.items] }));
  for (const c of imp.cats) {
    const hit = cats.find((x) => norm(x.name) === norm(c.name));
    if (hit) {
      for (const it of c.items) {
        const same = hit.items.find((x) => norm(x.name) === norm(it.name));
        if (same) Object.assign(same, Object.fromEntries(Object.entries(it).filter(([k, v]) => k !== 'id' && v !== '' && v !== false)));
        else hit.items.push(it);
      }
    } else cats.push(c);
  }
  return { ...plan, total: plan.total || (imp.total ? String(imp.total) : ''), cats };
}

// ── Guests ──────────────────────────────────────────────────────────
const GUEST_COLS = {
  first: ['first name', 'first', 'given name', 'firstname', 'forename'],
  last: ['last name', 'last', 'surname', 'family name', 'lastname'],
  plus: ['plus one', 'plus one name', 'partner name', 'plus 1', 'companion', 'plus one guest'],
  name: ['name', 'full name', 'guest', 'guest name', 'guests', 'names', 'invitee', 'who'],
  household: ['household', 'household name', 'party', 'party name', 'family', 'group name'],
  email: ['email', 'e mail', 'email address'],
  phone: ['phone', 'mobile', 'cell', 'telephone', 'phone number'],
  street: ['address', 'street', 'street address', 'mailing address', 'address 1', 'address line 1', 'home address'],
  street2: ['address 2', 'address line 2', 'apt', 'suite', 'unit'],
  city: ['city', 'town'],
  state: ['state', 'province', 'region', 'county'],
  zip: ['zip', 'zip code', 'postcode', 'postal code', 'post code'],
  country: ['country'],
  side: ['side', 'bride or groom', 'whose guest', 'guest of', 'guest of whom', 'invited by', 'host'],
  type: ['relationship', 'relation', 'friend family', 'friend or family', 'category', 'group', 'type', 'circle', 'tag'],
  invited: ['invite sent', 'invited', 'invitation sent', 'invitation', 'invite', 'save the date', 'sent'],
  rsvp: ['rsvp', 'rsvp status', 'response', 'status', 'attending', 'coming', 'attendance', 'reply'],
  meal: ['meal', 'meal choice', 'entree', 'menu', 'menu choice', 'dinner', 'food', 'main course'],
  dietary: ['dietary', 'dietary needs', 'dietary requirements', 'dietary restrictions', 'allergies', 'allergy', 'restrictions'],
  gift: ['gift received', 'gift', 'gifts', 'present'],
  thanked: ['thank you sent', 'thank you', 'thanked', 'thank you card', 'thank you note'],
};
// Shared with the Zola reader ("Not responded" is still waiting, not a no).
import { rsvpOf } from './zola.js';
const TYPES = { family: 'Family', friend: 'Friend', friends: 'Friend', work: 'Work', colleague: 'Work', coworker: 'Work', colleagues: 'Work', 'plus one': 'Plus one' };

export function guestsFromSheets(sheets, { nameA = '', nameB = '', existing = [] } = {}) {
  let best = null;
  for (const s of sheets) {
    const found = mapColumns(s.rows, GUEST_COLS, { minHits: 1 });
    const score = found.hits + (found.map.name != null || found.map.first != null ? 5 : 0);
    if (!best || score > best.score) best = { s, found, score };
  }
  if (!best) return null;
  let { found: { row, map: m } } = best;
  const rows = best.s.rows;
  if (m.name == null && m.first == null && m.household != null) { m.name = m.household; delete m.household; }
  if (m.name == null && m.first == null) {
    // No recognisable header: assume a plain list of names in the first column.
    row = -1; m = { name: 0 };
  }
  const known = new Set(existing.map((g) => norm(g.name)));
  const sideOf = (v) => {
    const s = norm(v); if (!s) return '';
    if (nameA && s.includes(norm(nameA))) return nameA;
    if (nameB && s.includes(norm(nameB))) return nameB;
    if (/both|mutual|shared/.test(s)) return 'Both';
    return '';
  };
  const typeOf = (v) => {
    const s = norm(v); if (!s) return '';
    const hit = Object.entries(TYPES).find(([k]) => s.includes(k));
    return hit ? hit[1] : '';
  };
  const guests = []; let skipped = 0;
  for (const r of rows.slice(row + 1)) {
    if (!r) continue;
    const name = m.first != null || m.last != null
      ? [text(r[m.first]), text(r[m.last])].filter(Boolean).join(' ') || text(r[m.name])
      : text(r[m.name]);
    if (!name || isTotalRow(name) || /^(name|guest|guests)$/i.test(name)) continue;
    const addr = [text(r[m.street]), text(r[m.street2]), [text(r[m.city]), [text(r[m.state]), text(r[m.zip])].filter(Boolean).join(' ')].filter(Boolean).join(', '), text(r[m.country])].filter(Boolean).join(', ');
    const g = {
      id: uid(), name,
      household: m.household != null ? text(r[m.household]) : '',
      side: m.side != null ? sideOf(r[m.side]) : '',
      type: m.type != null ? typeOf(r[m.type]) : '',
      email: text(r[m.email]),
      phone: text(r[m.phone]),
      address: addr || '',
      invited: m.invited != null ? truthy(r[m.invited]) || !!parseDate(r[m.invited]) : false,
      rsvp: m.rsvp != null ? rsvpOf(r[m.rsvp]) : 'Pending',
      meal: text(r[m.meal]), dietary: text(r[m.dietary]),
      gift: m.gift != null ? truthy(r[m.gift]) || (text(r[m.gift]) && !/^(n|no|none|-)$/i.test(text(r[m.gift]))) || false : false,
      thanked: m.thanked != null ? truthy(r[m.thanked]) || !!parseDate(r[m.thanked]) : false,
    };
    Object.keys(g).forEach((k) => { if (g[k] === '' ) delete g[k]; });
    g.rsvp = g.rsvp || 'Pending';
    if (known.has(norm(name))) { skipped++; continue; }
    known.add(norm(name));
    guests.push(g);
    const plus = text(r[m.plus]);
    if (plus && !truthy(plus) && !/^(n|no|none|-|0|1|2)$/i.test(plus) && !known.has(norm(plus))) {
      known.add(norm(plus));
      guests.push({ id: uid(), name: plus, type: 'Plus one', plusOf: g.id, rsvp: g.rsvp, ...(g.side ? { side: g.side } : {}), ...(g.household ? { household: g.household } : {}) });
    }
  }
  const labels = { name: 'Name', household: 'Household', first: 'First name', last: 'Last name', email: 'Email', phone: 'Phone', street: 'Address', city: 'City', side: 'Side', type: 'Friend / family', invited: 'Invite sent', rsvp: 'RSVP', meal: 'Meal', dietary: 'Dietary needs', gift: 'Gift', thanked: 'Thank you', plus: 'Plus one' };
  return { guests: guests.slice(0, 2000), skipped, matched: Object.keys(labels).filter((k) => m[k] != null).map((k) => labels[k]) };
}
