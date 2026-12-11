import { useRef, useState } from 'react';

// Import / export buttons plus a confirm panel. Everything happens in the browser:
// the file is read here and only the resulting rows are saved to the planner.
// analyse(file) → { title, lines: [..], choices: [{ label, primary?, run }] }
export function SheetTools({ what, analyse, exports = [], hint }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [msg, setMsg] = useState(null);

  const pick = async (file) => {
    if (!file) return;
    setBusy(true); setMsg(null); setPreview(null);
    try {
      if (file.size > 8 * 1024 * 1024) throw new Error('That file is over 8 MB. Remove extra sheets or images and try again.');
      setPreview(await analyse(file));
    } catch (e) {
      setMsg({ error: true, text: e.message || 'That file could not be read.' });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="sheet-tools">
      <div className="sheet-btns">
        <button type="button" className="btn ghost small" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Reading…' : `Import ${what}`}</button>
        {exports.map((x) => (
          <button type="button" key={x.label} className="btn ghost small" disabled={x.disabled} onClick={async () => { try { await x.run(); } catch (e) { setMsg({ error: true, text: e.message }); } }}>{x.label}</button>
        ))}
        <input ref={input} type="file" hidden accept=".xlsx,.xlsm,.csv,.tsv,.txt,.xls,.numbers,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={(e) => pick(e.target.files?.[0])} aria-label={`Import ${what} from Excel or CSV`} />
      </div>
      {hint && !preview && !msg && <p className="muted small sheet-hint">{hint}</p>}
      {msg && <p className={`sheet-msg ${msg.error ? 'error' : ''}`} role="status">{msg.text}</p>}
      {preview && (
        <div className="sheet-preview" role="dialog" aria-label="Import preview">
          <p className="sheet-title">{preview.title}</p>
          <ul>{preview.lines.map((l) => <li key={l}>{l}</li>)}</ul>
          <div className="sheet-btns">
            {preview.choices.map((c) => (
              <button type="button" key={c.label} className={`btn small ${c.primary ? '' : 'ghost'}`} onClick={() => { c.run(); setPreview(null); setMsg({ text: c.done || 'Imported.' }); }}>{c.label}</button>
            ))}
            <button type="button" className="link-btn" onClick={() => setPreview(null)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
