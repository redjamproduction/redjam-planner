// Spreadsheet import/export, entirely in the browser (no server, nothing uploaded).
// Reads .xlsx/.xlsm (Excel, Google Sheets, Numbers exports) and .csv/.tsv;
// writes .xlsx and .csv. Uses fflate for the zip part (~8 KB) and is lazy-loaded.
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';

// ── CSV ─────────────────────────────────────────────────────────────
export function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const delim = [',', ';', '\t'].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim()));
}

export function toCsv(rows) {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `﻿${rows.map((r) => r.map((c) => esc(c && typeof c === 'object' ? c.v : c)).join(',')).join('\r\n')}`;
}

// ── XLSX reading ────────────────────────────────────────────────────
const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
const kids = (el, name) => Array.from(el.getElementsByTagNameNS('*', name));
const colIndex = (ref) => {
  const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase();
  let n = 0; for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};
// Number formats that mean "this number is a date".
const isDateFmt = (id, code = '') => (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || (/[dmy]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]/g, '')) && !/^[#0.,%\s]+$/.test(code));
export const serialToDate = (n) => {
  const d = new Date(Math.round((n - 25569) * 86400000));
  return d.toISOString().slice(0, 10);
};

export function readXlsx(buffer) {
  let files;
  try { files = unzipSync(new Uint8Array(buffer)); } catch { throw new Error('This file could not be opened. Save it as .xlsx or .csv and try again.'); }
  const get = (p) => (files[p] ? strFromU8(files[p]) : null);
  const wb = get('xl/workbook.xml');
  if (!wb) throw new Error('This does not look like an Excel file. Save it as .xlsx or .csv and try again.');
  const shared = [];
  const ss = get('xl/sharedStrings.xml');
  if (ss) for (const si of kids(xml(ss), 'si')) shared.push(kids(si, 't').map((t) => t.textContent).join(''));
  // Which style indexes are dates.
  const dateStyles = new Set();
  const st = get('xl/styles.xml');
  if (st) {
    const doc = xml(st);
    const fmts = Object.fromEntries(kids(doc, 'numFmt').map((f) => [Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') || '']));
    const xfs = kids(doc, 'cellXfs')[0];
    if (xfs) kids(xfs, 'xf').forEach((xf, i) => { const id = Number(xf.getAttribute('numFmtId') || 0); if (isDateFmt(id, fmts[id])) dateStyles.add(i); });
  }
  const rels = xml(get('xl/_rels/workbook.xml.rels') || '<r/>');
  const target = Object.fromEntries(kids(rels, 'Relationship').map((r) => [r.getAttribute('Id'), r.getAttribute('Target')]));
  return kids(xml(wb), 'sheet').map((s) => {
    const rid = s.getAttribute('r:id') || s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    let path = target[rid] || '';
    path = path.startsWith('/') ? path.slice(1) : `xl/${path.replace(/^\.\//, '')}`;
    const sx = get(path);
    const rows = [];
    if (sx) {
      for (const r of kids(xml(sx), 'row')) {
        const ri = Number(r.getAttribute('r') || rows.length + 1) - 1;
        const out = [];
        kids(r, 'c').forEach((c, ci) => {
          const ref = c.getAttribute('r');
          const idx = ref ? colIndex(ref) : ci;
          const tp = c.getAttribute('t');
          const v = kids(c, 'v')[0]?.textContent;
          let val = '';
          if (tp === 's') val = shared[Number(v)] ?? '';
          else if (tp === 'inlineStr') val = kids(c, 't').map((t) => t.textContent).join('');
          else if (tp === 'b') val = v === '1';
          else if (tp === 'str' || tp === 'e') val = v ?? '';
          else if (v != null && v !== '') {
            const n = Number(v);
            val = dateStyles.has(Number(c.getAttribute('s') || 0)) && n > 0 ? serialToDate(n) : n;
          }
          out[idx] = val;
        });
        rows[ri] = Array.from(out, (x) => (x == null ? '' : x));
      }
    }
    return { name: s.getAttribute('name') || 'Sheet', rows: Array.from(rows, (x) => x || []) };
  });
}

export async function readTable(file) {
  const name = file.name.toLowerCase();
  if (/\.(csv|tsv|txt)$/.test(name)) return [{ name: file.name.replace(/\.[^.]+$/, ''), rows: parseCsv(await file.text()) }];
  if (/\.(xlsx|xlsm)$/.test(name)) return readXlsx(await file.arrayBuffer());
  if (/\.xls$/.test(name)) throw new Error('That is an older Excel file (.xls). In Excel, choose File > Save As > Excel Workbook (.xlsx), then import that.');
  if (/\.numbers$/.test(name)) throw new Error('In Numbers, choose File > Export To > Excel, then import that file.');
  throw new Error('Choose an Excel (.xlsx) or CSV file.');
}

// ── XLSX writing ────────────────────────────────────────────────────
// sheets: [{ name, rows: [[cell…]…], widths?: [chars…] }]
// cell: string | number | boolean | null | { v, s: 'head'|'money'|'moneyBold'|'bold'|'date' }
const STYLE = { head: 1, money: 2, moneyBold: 3, bold: 4, date: 5 };
const escX = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const colName = (i) => { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
const dateToSerial = (iso) => (Date.parse(`${iso}T00:00:00Z`) / 86400000) + 25569;

function sheetXml({ rows, widths }) {
  const cols = widths?.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
  const body = rows.map((r, ri) => `<row r="${ri + 1}">${r.map((cell, ci) => {
    if (cell == null || cell === '') return '';
    const c = typeof cell === 'object' ? cell : { v: cell };
    if (c.v == null || c.v === '' || c.v === false || (typeof c.v === 'number' && !Number.isFinite(c.v))) return '';
    const ref = `${colName(ci)}${ri + 1}`;
    const s = c.s ? ` s="${STYLE[c.s]}"` : '';
    if (c.s === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(String(c.v))) return `<c r="${ref}"${s}><v>${dateToSerial(c.v)}</v></c>`;
    if (c.v === true) return `<c r="${ref}" t="inlineStr"${s}><is><t>Yes</t></is></c>`;
    if (typeof c.v === 'number' && Number.isFinite(c.v)) return `<c r="${ref}"${s}><v>${c.v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${escX(c.v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const freeze = '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${freeze}${cols}<sheetData>${body}</sheetData></worksheet>`;
}

export function writeXlsx(sheets) {
  const safe = sheets.map((s, i) => ({ ...s, name: (s.name || `Sheet${i + 1}`).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) }));
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${safe.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${safe.map((s, i) => `<sheet name="${escX(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${safe.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${safe.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFEFE4E0"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
  };
  safe.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s); });
  const zipped = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
  return new Blob([zipped], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function download(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename.replace(/[\s/\\]+/g, '-');
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ── Helpers for making sense of other people's spreadsheets ────────
export const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function parseMoney(v) {
  if (typeof v === 'number') return v;
  const s = String(v ?? '').trim();
  if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || /^-/.test(s);
  let digits = s.replace(/[^0-9.,]/g, '');
  if (!/\d/.test(digits)) return null;
  // "1.234,56" (European) vs "1,234.56"
  if (/,\d{1,2}$/.test(digits) && digits.includes('.')) digits = digits.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(,\d{3})*(\.\d+)?$/.test(digits)) digits = digits.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(digits)) digits = digits.replace(',', '.');
  else digits = digits.replace(/,/g, '');
  const n = Number(digits);
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}
export function parseDate(v) {
  if (v == null || v === '') return '';
  if (typeof v === 'number') return v > 20000 && v < 80000 ? serialToDate(v) : '';
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    let [, a, b, y] = m; if (y.length === 2) y = `20${y}`;
    let mo = Number(a); let d = Number(b);
    if (mo > 12) [mo, d] = [d, mo];
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  const t = Date.parse(s);
  return Number.isNaN(t) ? '' : new Date(t).toISOString().slice(0, 10);
}
export const truthy = (v) => v === true || /^(y|yes|true|x|✓|✔|done|paid|sent|received|complete|completed|1)$/i.test(String(v ?? '').trim());

// Find the header row and map columns using synonym lists: { key: [phrases…] }.
export function mapColumns(rows, synonyms, { minHits = 2, scan = 15 } = {}) {
  let best = { row: -1, map: {}, hits: 0 };
  for (let r = 0; r < Math.min(scan, rows.length); r++) {
    const map = {}; let hits = 0;
    (rows[r] || []).forEach((cell, ci) => {
      const h = norm(cell); if (!h || h.length > 40) return;
      // Exact header matches win over partial ones ("Guest of" is a side, not a name).
      const free = Object.entries(synonyms).filter(([key]) => map[key] == null);
      const hit = free.find(([, words]) => words.includes(h))
        || free.find(([, words]) => words.some((w) => w.length > 3 && (h.startsWith(`${w} `) || h.endsWith(` ${w}`) || h.includes(` ${w} `))));
      if (hit) { map[hit[0]] = ci; hits++; }
    });
    if (hits > best.hits) best = { row: r, map, hits };
  }
  return best.hits >= minHits ? best : { row: -1, map: {}, hits: 0 };
}
