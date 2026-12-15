import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';

export const uid = () => Math.random().toString(36).slice(2, 9);
export const money = (n) => (Number(n) || 0).toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
export const sum = (arr, k) => arr.reduce((a, r) => a + (Number(r?.[k]) || 0), 0);

export function AutoTextarea({ value, onChange, placeholder, minRows = 2, ...rest }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return <textarea ref={ref} rows={minRows} value={value || ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} {...rest} />;
}

// One input for every field type used in the planner.
export function Field({ type = 'text', value, onChange, options, label, t = (x) => x, compact }) {
  const common = { 'aria-label': label, className: compact ? 'in compact' : 'in' };
  switch (type) {
    case 'textarea':
      return <AutoTextarea {...common} value={value} onChange={onChange} minRows={compact ? 1 : 2} />;
    case 'check':
      return (
        <label className="check" aria-label={label}>
          <input type="checkbox" checked={!!value} onChange={(e) => onChange(e.target.checked)} />
          <span />
        </label>
      );
    case 'select':
      return (
        <select {...common} value={value || ''} onChange={(e) => onChange(e.target.value)}>
          {options.map((o) => <option key={o} value={t(o)}>{t(o) || '—'}</option>)}
        </select>
      );
    case 'money':
      return (
        <span className="money-in">
          <span>$</span>
          <input {...common} type="number" inputMode="decimal" min="0" step="any" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />
        </span>
      );
    case 'number':
      return <input {...common} type="number" inputMode="numeric" min="0" value={value ?? ''} onChange={(e) => onChange(e.target.value)} />;
    case 'date': case 'time': case 'email': case 'tel':
      return <input {...common} type={type} value={value || ''} onChange={(e) => onChange(e.target.value)} />;
    case 'url':
      return (
        <span className="url-in">
          <input {...common} type="url" value={value || ''} placeholder="https://" onChange={(e) => onChange(e.target.value)} />
          {value && /^https?:\/\//.test(value) && <a href={value} target="_blank" rel="noreferrer noopener" title="Open link">↗</a>}
        </span>
      );
    default:
      return <input {...common} type="text" value={value || ''} onChange={(e) => onChange(e.target.value)} />;
  }
}

// ── Responsive + collapsible blocks ──────────────────────────
const mq = typeof window !== 'undefined' ? window.matchMedia('(max-width: 640px)') : null;
export function useIsMobile() {
  return useSyncExternalStore(
    (cb) => { mq?.addEventListener('change', cb); return () => mq?.removeEventListener('change', cb); },
    () => !!mq?.matches, () => false,
  );
}

// Planner passes { sectionId, index } so each block can remember open/closed.
export const BlockCtx = createContext(null);
const OPEN_KEY = 'rj-open-blocks';
const readOpen = () => { try { return JSON.parse(localStorage.getItem(OPEN_KEY) || '{}'); } catch { return {}; } };
export const openBus = new EventTarget(); // 'set' events: { detail: { ids, open } }

export function Block({ title, children, actions, hint, id, summary, fixed, sub }) {
  const ctx = useContext(BlockCtx);
  const mobile = useIsMobile();
  const key = ctx && !fixed ? `${ctx.sectionId}:${ctx.bid ?? ctx.index}${sub ? `-${sub}` : ''}` : null;
  const [open, setOpen] = useState(() => {
    if (!key) return true;
    const saved = readOpen()[key];
    if (saved !== undefined) return saved;
    return !mobile || (ctx.index === 0 && !sub);
  });
  useEffect(() => {
    if (!key) return undefined;
    const on = (e) => {
      if (e.detail.ids !== 'all' && !e.detail.ids.includes(key)) return;
      setOpen(e.detail.open);
      const all = readOpen(); all[key] = e.detail.open; localStorage.setItem(OPEN_KEY, JSON.stringify(all));
    };
    openBus.addEventListener('set', on);
    return () => openBus.removeEventListener('set', on);
  }, [key]);
  const toggle = () => {
    const next = !open; setOpen(next);
    const all = readOpen(); all[key] = next; localStorage.setItem(OPEN_KEY, JSON.stringify(all));
  };
  const collapsible = !!key && !!title;
  return (
    <section className={`block ${collapsible && !open ? 'closed' : ''}`} id={id || (key ? `b-${key.replace(':', '-')}` : undefined)}>
      {(title || actions) && (
        <header className={`block-head ${collapsible ? 'clickable' : ''}`} onClick={collapsible ? toggle : undefined}>
          {title && <h3>{collapsible && <span className="caret" aria-hidden="true">{open ? '−' : '+'}</span>}{title}</h3>}
          <div className="block-actions" onClick={(e) => e.stopPropagation()}>
            {collapsible && !open && summary ? <span className="pill">{summary}</span> : null}
            {(!collapsible || open) && actions}
            {collapsible && open && ctx?.onMove && !sub && (
              <span className="move-btns">
                <button type="button" className="icon-btn" disabled={!ctx.canUp} onClick={() => ctx.onMove(-1)} aria-label="Move this part up" title="Move up">↑</button>
                <button type="button" className="icon-btn" disabled={!ctx.canDown} onClick={() => ctx.onMove(1)} aria-label="Move this part down" title="Move down">↓</button>
              </span>
            )}
            {collapsible && open && ctx?.onDelete && !sub && <ConfirmBtn label="Delete" confirm="Delete this part?" onConfirm={ctx.onDelete} />}
            {collapsible && open && ctx?.onHide && !sub && !ctx.onDelete && (
              <button type="button" className="link-btn hide-btn" onClick={() => ctx.onHide()} title="Hide this part. Nothing is deleted; bring it back at the bottom of the section or in Customize.">Hide</button>
            )}
          </div>
        </header>
      )}
      {(!collapsible || open) && (
        <>
          {hint && <p className="hint">{hint}</p>}
          {children}
        </>
      )}
    </section>
  );
}

// Two-step delete without a browser dialog: first tap asks, second confirms.
export function ConfirmBtn({ label = 'Delete', confirm = 'Sure?', yes = 'Yes, delete', onConfirm, className = 'link-btn' }) {
  const [ask, setAsk] = useState(false);
  useEffect(() => { if (!ask) return undefined; const id = setTimeout(() => setAsk(false), 4000); return () => clearTimeout(id); }, [ask]);
  return ask
    ? <span className="confirm"><span className="muted small">{confirm}</span> <button type="button" className={`${className} danger`} onClick={() => { setAsk(false); onConfirm(); }}>{yes}</button> <button type="button" className={className} onClick={() => setAsk(false)}>Keep</button></span>
    : <button type="button" className={className} onClick={() => setAsk(true)}>{label}</button>;
}

export function IconBtn({ label, onClick, children, className = '' }) {
  return <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} onClick={onClick}>{children}</button>;
}

// Mobile: rows collapse to one tappable line; tap to edit every field.
const display = (c, v, t) => {
  if (v == null || v === '' || v === false) return '';
  if (c.type === 'money') return money(v);
  if (c.type === 'check') return `✓ ${t(c.label)}`;
  if (c.type === 'date') return new Date(`${v}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return String(v);
};

export function MobileRows({ rows, cols, t = (x) => x, onEdit, onDelete, onMove, onAdd, addLabel = 'Add', inline = [], placeholder = 'New item', rowClass }) {
  const [openId, setOpenId] = useState(null);
  const [first, ...rest] = cols;
  const inlineCols = cols.filter((c) => inline.includes(c.k));
  return (
    <ul className="mrows">
      {rows.map((r, i) => {
        const isOpen = openId === r.id;
        const sub = rest.filter((c) => !inline.includes(c.k)).map((c) => display(c, r[c.k], t)).filter(Boolean).slice(0, 2).join(' · ');
        return (
          <li key={r.id} className={`${isOpen ? 'open' : ''} ${rowClass ? rowClass(r) : ''}`}>
            <div className="mrow-head">
              <button type="button" className="mrow-main" onClick={() => setOpenId(isOpen ? null : r.id)} aria-expanded={isOpen}>
                <span className="mrow-title">{r[first.k] ? display(first, r[first.k], t) : <em className="muted">{placeholder}</em>}</span>
                {sub && <span className="mrow-sub">{sub}</span>}
              </button>
              {inlineCols.map((c) => (
                <span key={c.k} className={`mrow-inline col-${c.type || 'text'}`}>
                  <Field {...c} compact t={t} label={t(c.label)} value={r[c.k]} onChange={(v) => onEdit(i, c.k, v)} />
                </span>
              ))}
              <span className="mrow-chev" aria-hidden="true" onClick={() => setOpenId(isOpen ? null : r.id)}>{isOpen ? '⌃' : '⌄'}</span>
            </div>
            {isOpen && (
              <div className="mrow-body">
                {cols.filter((c) => !inline.includes(c.k)).map((c) => (
                  <label key={c.k} className="fld">
                    <span className="lbl">{t(c.label)}</span>
                    <Field {...c} t={t} label={t(c.label)} value={r[c.k]} onChange={(v) => onEdit(i, c.k, v)} />
                  </label>
                ))}
                <div className="row-btns">
                  {onMove && <button type="button" className="link-btn" onClick={() => onMove(i, -1)}>Move up</button>}
                  {onMove && <button type="button" className="link-btn" onClick={() => onMove(i, 1)}>Move down</button>}
                  <button type="button" className="link-btn danger" onClick={() => { onDelete(i); setOpenId(null); }}>Remove</button>
                  <button type="button" className="link-btn" onClick={() => setOpenId(null)}>Done</button>
                </div>
              </div>
            )}
          </li>
        );
      })}
      {onAdd && <li className="mrow-add"><button type="button" className="add-btn" onClick={() => setOpenId(onAdd())}>+ {addLabel}</button></li>}
    </ul>
  );
}
