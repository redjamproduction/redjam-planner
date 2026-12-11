// Making sense of spoken answers with plain rules (no AI, no network).
import { NAMES } from '../lib/colors.js';

export const norm = (s) => String(s ?? '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9$.,:/ -]+/g, ' ').replace(/\s+/g, ' ').trim();
const plain = (s) => norm(s).replace(/[$.,:/-]/g, ' ').replace(/\s+/g, ' ').trim();

// ── numbers spoken as words ───────────────────────────────────────────
const SMALL = { zero: 0, oh: 0, a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SCALE = { hundred: 100, thousand: 1000, grand: 1000, k: 1000, million: 1e6 };
const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30 };

/** Replace runs of number words with digits: "two thousand five hundred" → "2500". */
export function wordsToDigits(text) {
  const toks = String(text).toLowerCase().replace(/-/g, ' ').split(/\s+/);
  const out = []; let i = 0;
  while (i < toks.length) {
    const w = toks[i];
    const isNumWord = (x, first) => x in SMALL && !(first && (x === 'a' || x === 'oh') && !(toks[i + 1] in SCALE)) || x in SCALE || /^\d+(\.\d+)?$/.test(x);
    if (!isNumWord(w, true) || (w in SCALE && w !== 'k')) { out.push(w); i++; continue; }
    let total = 0; let cur = 0; let any = false; let j = i;
    while (j < toks.length) {
      const x = toks[j];
      if (/^\d+(\.\d+)?$/.test(x)) { if (any && /^\d/.test(toks[j - 1])) break; cur += Number(x); any = true; } else if (x in SMALL && !(x === 'a' && any)) { cur += SMALL[x]; any = true; } else if (x in SCALE && any) {
        if (SCALE[x] === 100) cur *= 100; else { total += cur * SCALE[x]; cur = 0; }
      } else if (x === 'and' && any && (toks[j + 1] in SMALL)) { /* "two hundred and fifty" */ } else break;
      j++;
    }
    if (!any) { out.push(w); i++; continue; }
    out.push(String(total + cur)); i = j;
  }
  return out.join(' ');
}

/** "$2,500", "2.5k", "two thousand", "twenty five hundred", "4,500 dollars" → number */
export function parseAmount(text) {
  if (text == null) return null;
  let s = String(text).toLowerCase().replace(/,(\d{3})/g, '$1');
  s = s.replace(/(\d+(?:\.\d+)?)\s*k\b/g, (_, n) => String(Number(n) * 1000));
  s = s.replace(/(\d+(?:\.\d+)?)\s*(thousand|grand)/g, (_, n) => String(Number(n) * 1000));
  s = s.replace(/(\d+(?:\.\d+)?)\s*million/g, (_, n) => String(Number(n) * 1e6));
  s = wordsToDigits(s);
  s = s.replace(/(\d+) hundred/g, (_, n) => String(Number(n) * 100));
  const m = s.match(/\d+(?:\.\d+)?/g);
  if (!m) return null;
  // Prefer a number next to money words, else the largest.
  const money = s.match(/\$\s?(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(dollars|bucks|usd|pounds|euros)/);
  if (money) return Number(money[1] || money[2]);
  return Math.max(...m.map(Number));
}
export const parseNumber = (text) => {
  const m = wordsToDigits(String(text).toLowerCase().replace(/,(\d{3})/g, '$1')).match(/\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
};

// ── yes / no / in progress ────────────────────────────────────────────
export function yesNo(text) {
  const s = ` ${plain(text)} `;
  if (/ (working on it|in progress|started|starting|halfway|half way|partly|kind of|sort of|almost|getting there|on it) /.test(s)) return 'doing';
  if (/ (not yet|no|nope|nah|not really|havent|have not|didnt|did not|dont|do not|not done|negative|never) /.test(s)) return 'no';
  if (/ (yes|yeah|yep|yup|sure|done|did|have|booked|got it|completed|complete|finished|of course|absolutely|definitely|correct|right|ok|okay|we did|already|paid|sent|ordered|bought|confirmed) /.test(s)) return 'yes';
  return null;
}
export const saysDone = (text) => /^(done|im done|were done|we re done|that s it|thats it|thats all|that is all|that s all|finished|no more|nothing else|nothing more|thats everything|that is everything|all done|nope|no|no thanks|no thank you|nothing|none|end|stop adding)$/.test(plain(text).replace(/\bthat s\b/g, 'thats'));

// ── dates & times ─────────────────────────────────────────────────────
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MON = Object.fromEntries(MONTHS.flatMap((m, i) => [[m, i], [m.slice(0, 3), i], ...(m === 'september' ? [['sept', i]] : [])]));
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function parseSpokenDate(text, today = new Date()) {
  let s = plain(text);
  for (const [w, n] of Object.entries(ORD)) s = s.replace(new RegExp(`\\b${w}\\b`, 'g'), String(n));
  s = wordsToDigits(s).replace(/(\d+)(st|nd|rd|th)\b/g, '$1');
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  if (/\btoday\b/.test(s)) return iso(base);
  if (/\btomorrow\b/.test(s)) return iso(new Date(+base + 86400000));
  const wd = DAYS.findIndex((d) => new RegExp(`\\b${d}\\b`).test(s));
  if (wd >= 0 && !Object.keys(MON).some((m) => new RegExp(`\\b${m}\\b`).test(s))) {
    let add = (wd - base.getDay() + 7) % 7 || 7;
    if (/\bnext\b/.test(s) && add < 7) add += 0;
    return iso(new Date(+base + add * 86400000));
  }
  // numeric 6 5 2027 / 6/5/2027 (spoken as "6 5 2027" after cleanup)
  const numeric = String(text).match(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?\b/);
  let day = null; let mon = null; let year = null;
  if (numeric) { mon = Number(numeric[1]) - 1; day = Number(numeric[2]); year = numeric[3] ? Number(numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3]) : null; }
  if (mon == null) {
    const mk = Object.keys(MON).sort((a, b) => b.length - a.length).find((m) => new RegExp(`\\b${m}\\b`).test(s));
    if (mk == null) return '';
    mon = MON[mk];
    const after = s.split(new RegExp(`\\b${mk}\\b`))[1] || '';
    const before = s.split(new RegExp(`\\b${mk}\\b`))[0] || '';
    const yr = s.match(/\b(20\d\d)\b/) || s.match(/\b20 (\d\d)\b/);
    if (yr) year = Number(yr[1].length === 2 ? `20${yr[1]}` : yr[1]);
    const dA = after.replace(/\b20\d\d\b/, '').match(/\b(\d{1,2})\b/);
    const dB = before.match(/\b(\d{1,2})\b(?!.*\d)/);
    day = dA ? Number(dA[1]) : dB ? Number(dB[1]) : 1;
  }
  if (mon < 0 || mon > 11 || !day || day > 31) return '';
  if (!year) {
    year = base.getFullYear();
    if (new Date(year, mon, day) < base) year += 1;
  }
  return iso(new Date(year, mon, day));
}

export function parseSpokenTime(text) {
  // Times are said digit-group by digit-group ("four thirty five"), so map words one at a time.
  let s = plain(text).replace(/\bo clock\b|\boclock\b/g, '').split(' ').map((w) => (w in SMALL && w !== 'a' ? String(SMALL[w]) : w)).join(' ')
    .replace(/\b(\d{1,2}) (20|30|40|50) ([1-9])\b/, (_, h, t, u) => `${h} ${Number(t) + Number(u)}`)
    .replace(/\b(\d{1,2}) 0 ([1-9])\b/, '$1 0$2');
  if (/\bnoon\b|\bmidday\b/.test(s)) return '12:00';
  if (/\bmidnight\b/.test(s)) return '00:00';
  s = s.replace(/\bhalf past (\d{1,2})/, '$1 30').replace(/\bquarter past (\d{1,2})/, '$1 15').replace(/\bquarter to (\d{1,2})/, (_, h) => `${Number(h) - 1} 45`);
  const raw = String(text).match(/(\d{1,2}):(\d{2})/);
  const m = raw ? [null, raw[1], raw[2]] : s.match(/\b(\d{1,2})(?:\s+(\d{2}))?\b/);
  if (!m) return '';
  let h = Number(m[1]); const min = Number(m[2] || 0);
  const pm = /\b(p ?m|pm|evening|afternoon|tonight|night)\b/.test(s) || /p\.?m\.?/i.test(text);
  const am = /\b(a ?m|am|morning)\b/.test(s) || /a\.?m\.?/i.test(text);
  if (pm && h < 12) h += 12;
  if (am && h === 12) h = 0;
  if (!pm && !am && h >= 1 && h <= 7) h += 12; // weddings rarely start at 3am
  if (h > 23 || min > 59) return '';
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

// ── names, colors, choices ────────────────────────────────────────────
const cap = (w) => w.replace(/\b([a-z])/g, (c) => c.toUpperCase());
export function splitNames(text) {
  const parts = String(text).replace(/\.$/, '').split(/\s*,\s*|\s+and\s+|\s*&\s*|\s+plus\s+/i).map((p) => p.trim()).filter(Boolean);
  // "John and Jane Smith" → John Smith, Jane Smith
  const out = parts.map((p, i) => {
    const words = p.split(/\s+/);
    const next = parts[i + 1]?.split(/\s+/);
    if (words.length === 1 && next && next.length >= 2 && i === parts.length - 2) return `${p} ${next.slice(1).join(' ')}`;
    return p;
  });
  return out.map((n) => cap(n.replace(/^(add|and|also|invite)\s+/i, ''))).filter((n) => n.length > 1);
}

const EXTRA_COLORS = { red: '#b03a2e', burgundy: '#6d1f2a', wine: '#5e1d2b', maroon: '#6a1b1b', pink: '#f0a8b8', 'hot pink': '#e0457b', 'light pink': '#f6cdd6', orange: '#e2803a', terracotta: '#c0633f', rust: '#a4502c', yellow: '#f2d16b', mustard: '#c9a227', gold: '#c9a646', green: '#4e7a4a', sage: '#9caf88', olive: '#6b7344', emerald: '#1f6b4f', 'forest green': '#2f4a32', eucalyptus: '#8fa89b', mint: '#bfe3cf', teal: '#2f7f7a', blue: '#3c6aa6', 'dusty blue': '#8aa1b4', 'baby blue': '#bcd6ec', navy: '#1f2a44', 'royal blue': '#2a4da0', purple: '#6c4a8a', lavender: '#c7b8dc', lilac: '#c8a8d4', plum: '#5c2f4f', silver: '#c0c0c8', grey: '#9a9a9a', gray: '#9a9a9a', brown: '#6b4a32', beige: '#e4d5bd', nude: '#dcbfa6', tan: '#c9a47e', copper: '#b8734c', bronze: '#8c6a3c', 'rose gold': '#c99a86', oxblood: '#72403e' };
export function parseColors(text) {
  const s = plain(text);
  const table = [...NAMES.map(([n, h]) => [n.toLowerCase(), h, n]), ...Object.entries(EXTRA_COLORS).map(([n, h]) => [n, h, cap(n)])]
    .sort((a, b) => b[0].length - a[0].length);
  const found = []; let rest = ` ${s} `;
  for (const [key, hex, label] of table) {
    const re = new RegExp(` ${key.replace(/ /g, '\\s')} `);
    if (re.test(rest)) { found.push({ name: label, hex, at: rest.search(re) }); rest = rest.replace(re, ' | '); }
  }
  return found.sort((a, b) => a.at - b.at).map(({ name, hex }) => ({ name, hex }));
}

/** Best fuzzy match among options by shared words. Returns the option or null. */
const STOP = new Set(['the', 'a', 'an', 'and', 'our', 'my', 'for', 'to', 'of', 'on', 'with', 'lets', 'let', 'go', 'do', 'work', 'section', 'part', 'please', 'is', 'are', 'was', 'we', 'i', 'it', 'at', 'in']);
const wordSim = (a, b) => {
  if (a === b || a.replace(/s$/, '') === b.replace(/s$/, '')) return 1;
  let p = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++;
  return p >= 4 ? p / Math.max(a.length, b.length) : 0;
};
export function bestMatch(text, options, label = (o) => o, min = 0.5) {
  const said = plain(text);
  const q = said.split(' ').filter((w) => w.length > 1 && !STOP.has(w));
  if (!q.length) return null;
  let best = null; let score = 0;
  for (const o of options) {
    const l = plain(String(label(o) ?? '').replace(/\([^)]*\)/g, ' '));
    if (!l) continue;
    let sc;
    if (` ${said} `.includes(` ${l} `)) sc = 2 + l.length / 100;
    else {
      const words = l.split(' ').filter((w) => w.length > 1 && !STOP.has(w));
      if (!words.length) continue;
      const optCov = words.reduce((n, w) => n + Math.max(...q.map((x) => wordSim(x, w))), 0) / words.length;
      const qCov = q.reduce((n, x) => n + Math.max(...words.map((w) => wordSim(x, w))), 0) / q.length;
      sc = Math.max(optCov, qCov) + Math.min(optCov, qCov) * 0.01;
    }
    if (sc > score) { best = o; score = sc; }
  }
  return score >= min ? best : null;
}

// ── global commands ───────────────────────────────────────────────────
export function command(text) {
  const s = plain(text);
  if (/^(stop|exit|quit|close|cancel|goodbye|bye|end|pause|thats all for (now|today)|lets stop|stop voice( mode)?|close voice( mode)?)$/.test(s)) return { type: 'stop' };
  if (/^(skip|skip it|skip this|skip that|next|pass|next one|move on|skip this one|not now|later|ask me later)$/.test(s)) return { type: 'skip' };
  if (/^(back|go back|previous|last one|go to the last one)$/.test(s)) return { type: 'back' };
  if (/^(repeat|say that again|what|pardon|sorry|come again|repeat that|what was the question)$/.test(s)) return { type: 'repeat' };
  if (/^(undo|undo that|take that back|scratch that|delete that|remove that|oops)$/.test(s)) return { type: 'undo' };
  if (/^(help|what can i say|commands|options)$/.test(s)) return { type: 'help' };
  if (/^(whats left|what is left|what do we have left|what else|whats next|what s left|how are we doing|progress)$/.test(s)) return { type: 'left' };
  if (/^(skip (this )?(part|section|whole thing)|next (part|section)|skip all( of this)?|done with this( part| section)?)$/.test(s)) return { type: 'skipPart' };
  const sw = s.match(/^(?:switch to|go to|lets (?:do|work on|go to)|work on|open|take me to|jump to|i want to (?:do|work on))\s+(.+)$/);
  if (sw) return { type: 'switch', target: sw[1] };
  return null;
}
