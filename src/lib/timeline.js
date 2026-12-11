// Fits the planning checklist stages (12–18 months out, 6–9 months out…) to the
// time a couple actually has. Stored tasks keep their original stage name as a
// key; only the label shown changes, so nothing in saved data has to move.
import { SECTIONS } from '../sections.js';

const DAY = 86400000;
const MONTH = 30.44 * DAY;
const DEFAULT_SPAN = 18; // months the standard checklist assumes

// The standard stages, as [start, end] in months before the wedding.
const STANDARD = [[18, 12], [9, 6], [6, 3], [3, 1], [0.5, 0.25]];
// Contiguous boundaries used when the timeline is compressed (no gaps, ends at the day).
const BOUNDS = [18, 9, 6, 3, 0.5, 0];

export const STAGE_NAMES = SECTIONS.find((s) => s.id === 'overview').blocks.find((b) => b.timeline).groups.map(([g]) => g);

const toDate = (v) => {
  if (!v) return null;
  if (typeof v === 'string') return new Date(v.length <= 10 ? `${v}T12:00` : v);
  if (typeof v.toDate === 'function') return v.toDate();
  if (typeof v.seconds === 'number') return new Date(v.seconds * 1000);
  return v instanceof Date ? v : null;
};

function rangeLabel(a, b) {
  // a > b, both in months before the wedding.
  if (b <= 0) {
    if (a >= 2) return `Final ${Math.round(a)} months`;
    const w = Math.round((a * MONTH) / (7 * DAY));
    if (w >= 2) return `Final ${w} weeks`;
    const d = Math.max(1, Math.round((a * MONTH) / DAY));
    return d === 1 ? 'The day before' : `Final ${d} days`;
  }
  if (b >= 1.5) {
    const lo = Math.round(b); const hi = Math.max(lo + 1, Math.round(a));
    return `${lo}–${hi} months out`;
  }
  const wa = (a * MONTH) / (7 * DAY); const wb = (b * MONTH) / (7 * DAY);
  if (wb >= 1.5) { const lo = Math.round(wb); return `${lo}–${Math.max(lo + 1, Math.round(wa))} weeks out`; }
  const da = (a * MONTH) / DAY; const db = (b * MONTH) / DAY;
  const lo = Math.max(1, Math.round(db));
  return `${lo}–${Math.max(lo + 1, Math.round(da))} days out`;
}

const fmt = (d, withYear) => d.toLocaleDateString(undefined, withYear ? { month: 'short', day: 'numeric', year: 'numeric' } : { month: 'short', day: 'numeric' });

/**
 * planTimeline(planner, now) → {
 *   dated, compressed, monthsAvailable, current (stage name or null),
 *   stage(name) → { label, dates, current, past } | null
 *   label(name) → display label (falls back to the name itself)
 * }
 * The start is the day the wedding date was set (or the planner was created), so
 * stage labels stay put day to day instead of shrinking as the date approaches.
 */
export function planTimeline(planner, now = new Date()) {
  const wedding = toDate(planner?.weddingDate);
  const info = new Map();
  const base = { dated: false, compressed: false, monthsAvailable: null, current: null };
  if (!wedding || Number.isNaN(+wedding)) {
    return { ...base, stage: () => null, label: (g) => g };
  }
  const start = toDate(planner.dateSetAt) || toDate(planner.createdAt) || now;
  const span = Math.max(0, (wedding - Math.min(+start, +now)) / MONTH);
  const compressed = span > 0 && span < DEFAULT_SPAN - 0.25;

  let ranges;
  if (!compressed) {
    ranges = STANDARD.map(([a, b]) => ({ a, b, label: null }));
  } else {
    // Keep the final stage as close to "the last 2 weeks" as the time allows, and
    // share the rest out in the same proportions as the standard checklist.
    const last = Math.min(0.5, span / 4);
    const scale = (m) => last + ((m - 0.5) * (span - last)) / (DEFAULT_SPAN - 0.5);
    const pts = BOUNDS.map((m, i) => (i === BOUNDS.length - 1 ? 0 : i === BOUNDS.length - 2 ? last : scale(m)));
    ranges = STAGE_NAMES.map((_, i) => ({ a: pts[i], b: pts[i + 1] }));
    ranges.forEach((r) => { r.label = rangeLabel(r.a, r.b); });
  }

  const sameYear = new Date(+wedding - ranges[0].a * MONTH).getFullYear() === wedding.getFullYear();
  let current = null;
  STAGE_NAMES.forEach((name, i) => {
    const { a, b, label } = ranges[i];
    const from = new Date(+wedding - a * MONTH);
    const to = new Date(+wedding - b * MONTH);
    // "Now" = the first stage whose window (up to the next stage) hasn't passed yet.
    const nextFrom = i < STAGE_NAMES.length - 1 ? new Date(+wedding - ranges[i + 1].a * MONTH) : wedding;
    const isCurrent = !current && now < nextFrom;
    if (isCurrent && now <= wedding) current = name;
    info.set(name, {
      label: label || name,
      dates: b <= 0 ? `${fmt(from, !sameYear)} – the big day` : `${fmt(from, !sameYear)} – ${fmt(to, !sameYear)}`,
      current: isCurrent && now <= wedding,
      past: now >= (i < STAGE_NAMES.length - 1 ? nextFrom : wedding),
    });
  });
  return {
    dated: true, compressed, monthsAvailable: span, current,
    stage: (g) => info.get(g) || null,
    label: (g) => info.get(g)?.label || g,
  };
}

export function spanText(months) {
  if (months >= 2) return `${Math.round(months)} months`;
  const w = Math.round((months * MONTH) / (7 * DAY));
  return w >= 2 ? `${w} weeks` : `${Math.max(1, Math.round((months * MONTH) / DAY))} days`;
}
