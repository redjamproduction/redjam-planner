import { useEffect, useRef } from 'react';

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

export function Block({ title, children, actions, hint, id }) {
  return (
    <section className="block" id={id}>
      {(title || actions) && (
        <header className="block-head">
          {title && <h3>{title}</h3>}
          {actions && <div className="block-actions">{actions}</div>}
        </header>
      )}
      {hint && <p className="hint">{hint}</p>}
      {children}
    </section>
  );
}

export function IconBtn({ label, onClick, children, className = '' }) {
  return <button type="button" className={`icon-btn ${className}`} aria-label={label} title={label} onClick={onClick}>{children}</button>;
}
