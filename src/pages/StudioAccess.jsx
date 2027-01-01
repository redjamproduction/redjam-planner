import { Fragment, useEffect, useState } from 'react';
import {
  accessLink, createAccessInvite, findAccessByEmail, grandfatherExisting, listAccess, lockSetupPlanners, listAccessInvites, listPurchases, listRedeemed,
  isTrialOver, onTrial, setAccessActive, setAccessPlan, setInviteActive, trialEnd, unlockTrial,
} from '../lib/access.js';

// Studio → Access & links: free-access links for clients, planners and
// testers; everyone who has access and why; payments; existing users.
const PLAN = { couple: 'Couple', planner: 'Wedding planner' };
const SOURCE = { purchase: 'Bought', invite: 'Free link', existing: 'Existing user', studio: 'Studio' };
const day = (t) => (t?.toDate ? t.toDate().toLocaleDateString(undefined, { dateStyle: 'medium' }) : '');
const money = (n, c) => (n == null ? '' : new Intl.NumberFormat(undefined, { style: 'currency', currency: (c || 'usd').toUpperCase() }).format(n / 100));

export default function StudioAccess() {
  const [links, setLinks] = useState(null);
  const [people, setPeople] = useState(null);
  const [buys, setBuys] = useState(null);
  const [err, setErr] = useState('');
  const load = () => {
    setErr('');
    listAccessInvites().then(setLinks).catch((e) => setErr(e.message));
    listAccess().then(setPeople).catch((e) => setErr(e.message));
    listPurchases().then(setBuys).catch(() => setBuys({ rows: [], next: null }));
  };
  // "Load more": the next page, added to the bottom.
  const more = (fn, cur, set) => fn(cur.next).then((p) => set({ rows: [...cur.rows, ...p.rows], next: p.next })).catch((e) => setErr(e.message));
  useEffect(load, []);
  return (
    <div className="studio-access">
      {err && <p className="error">{err}</p>}
      <NewLink onMade={load} />
      <Links links={links} reload={load} />
      <People people={people} reload={load} more={() => more(listAccess, people, setPeople)} />
      <Purchases buys={buys} more={() => more(listPurchases, buys, setBuys)} />
      <Existing onDone={load} />
      <LockSetup />
    </div>
  );
}

function NewLink({ onMade }) {
  const [form, setForm] = useState({ plan: 'couple', label: '', maxUses: 1, days: 30, trialDays: 3 });
  const [made, setMade] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const f = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });
  const make = async (e) => {
    e.preventDefault(); setBusy(true);
    try { const code = await createAccessInvite(form); setMade(accessLink(code)); setCopied(false); onMade(); } finally { setBusy(false); }
  };
  const copy = async () => { await navigator.clipboard?.writeText(made); setCopied(true); };
  return (
    <section className="block">
      <h2>Make a free-access link</h2>
      <p className="muted">For your clients, wedding planners you work with, and testers. Whoever opens it creates an account (or signs in) and gets access without paying.</p>
      <form onSubmit={make} className="form-grid">
        <label className="fld"><span className="lbl">Gives</span>
          <select className="in" {...f('plan')}><option value="couple">Couple access</option><option value="trial">Couple trial (for a lead)</option><option value="planner">Wedding planner account</option></select>
        </label>
        <label className="fld"><span className="lbl">Who it’s for (only you see this)</span><input className="in" placeholder="e.g. Sam & Alex, June wedding" {...f('label')} /></label>
        <label className="fld"><span className="lbl">How many people can use it</span><input className="in" type="number" min="1" max="1000" {...f('maxUses')} /></label>
        <label className="fld"><span className="lbl">Expires after (days, 0 = never)</span><input className="in" type="number" min="0" max="3650" {...f('days')} /></label>
        {form.plan === 'trial' && (
          <label className="fld"><span className="lbl">Trial length (days)</span><input className="in" type="number" min="1" max="365" {...f('trialDays')} /></label>
        )}
        {form.plan === 'trial' && <p className="muted small wide">The trial starts when they use the link. When it ends their planner locks with everything saved. Once they book, press “Booked: unlock” under People with access or on the Couples page.</p>}
        <div className="wide"><button className="btn" type="submit" disabled={busy}>Make link</button></div>
      </form>
      {made && (
        <div className="row-btns">
          <code className="pro-link">{made}</code>
          <button type="button" className="btn ghost" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
        </div>
      )}
    </section>
  );
}

function Links({ links, reload }) {
  const [open, setOpen] = useState('');
  const [who, setWho] = useState([]);
  const show = async (code) => { if (open === code) { setOpen(''); return; } setOpen(code); setWho([]); setWho(await listRedeemed(code)); };
  const toggle = async (l) => { await setInviteActive(l.code, !l.active); reload(); };
  const status = (l) => (!l.active ? 'Off' : l.uses >= l.maxUses ? 'Used up' : l.expiresAt && l.expiresAt.toMillis() < Date.now() ? 'Expired' : 'Open');
  return (
    <section className="block">
      <h2>Your links</h2>
      {!links ? <p className="muted">Loading…</p> : (
        <div className="table-wrap">
          <table className="grid studio">
            <thead><tr><th>For</th><th>Gives</th><th>Used</th><th>Expires</th><th>Status</th><th /></tr></thead>
            <tbody>
              {links.map((l) => (
                <Fragment key={l.code}>
                  <tr>
                    <td>{l.label || <span className="muted">(no label)</span>}</td>
                    <td>{PLAN[l.plan]}{l.trialDays ? ` · ${l.trialDays}-day trial` : ''}</td>
                    <td><button type="button" className="link-btn" onClick={() => show(l.code)}>{l.uses} of {l.maxUses}</button></td>
                    <td>{l.expiresAt ? day(l.expiresAt) : 'Never'}</td>
                    <td>{status(l)}</td>
                    <td className="row-btns">
                      <button type="button" className="link-btn" onClick={() => navigator.clipboard?.writeText(accessLink(l.code))}>Copy</button>
                      <button type="button" className={`link-btn${l.active ? ' danger' : ''}`} onClick={() => toggle(l)}>{l.active ? 'Switch off' : 'Switch on'}</button>
                    </td>
                  </tr>
                  {open === l.code && (
                    <tr><td colSpan={6} className="muted small">
                      {who.length ? who.map((w) => `${w.name ? `${w.name} · ` : ''}${w.email} (${day(w.at)})`).join(', ') : 'Nobody yet.'}
                    </td></tr>
                  )}
                </Fragment>
              ))}
              {!links.length && <tr><td colSpan={6} className="empty">No links yet.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function People({ people, reload, more }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null);
  const find = (e) => { e.preventDefault(); if (q.includes('@')) findAccessByEmail(q).then(setFound); };
  const rows = found || (people?.rows || []).filter((p) => !q || q.includes('@') || `${p.email} ${p.label || ''}`.toLowerCase().includes(q.toLowerCase()));
  const [err, setErr] = useState('');
  const act = async (fn) => {
    setErr('');
    try { await fn(); if (found) setFound(await findAccessByEmail(q)); reload(); } catch (e) { setErr(`Could not do that: ${e.message}`); }
  };
  return (
    <section className="block">
      <h2>People with access</h2>
      <p className="muted">Switching someone off only stops them starting something new. Planners they already have keep working.</p>
      <form className="toolbar" onSubmit={find}><input className="in" type="search" placeholder="Search, or a full email + Enter" value={q} onChange={(e) => { setQ(e.target.value); setFound(null); }} /></form>
      {err && <p className="error">{err}</p>}
      {!people ? <p className="muted">Loading…</p> : (
        <div className="table-wrap">
          <table className="grid studio">
            <thead><tr><th>Email</th><th>Plan</th><th>How</th><th>Since</th><th>Status</th><th /></tr></thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.uid}>
                  <td>{p.email || <span className="muted">{p.uid}</span>}</td>
                  <td>{PLAN[p.plan] || p.plan}</td>
                  <td>{SOURCE[p.source] || p.source}{p.label ? ` · ${p.label}` : ''}{p.refunded ? ' · refunded' : ''}</td>
                  <td>{day(p.at)}</td>
                  <td>{!p.active ? 'Off' : isTrialOver(p) ? 'Trial ended' : onTrial(p) ? `Trial until ${day(trialEnd(p))}` : 'Active'}</td>
                  <td className="row-btns">
                    <button type="button" className={`link-btn${p.active ? ' danger' : ''}`} onClick={() => act(() => setAccessActive(p.uid, !p.active))}>{p.active ? 'Switch off' : 'Switch on'}</button>
                    {onTrial(p) ? <button type="button" className="link-btn" onClick={() => act(() => unlockTrial(p.uid))}>Booked: unlock</button> : <button type="button" className="link-btn" onClick={() => act(() => setAccessPlan(p.uid, p.plan === 'planner' ? 'couple' : 'planner'))}>Make {p.plan === 'planner' ? 'couple' : 'planner'}</button>}
                  </td>
                </tr>
              ))}
              {!rows.length && <tr><td colSpan={6} className="empty">{found ? 'Nobody with that email.' : 'Nobody yet.'}</td></tr>}
            </tbody>
          </table>
          {!found && people.next && <button type="button" className="link-btn" onClick={more}>Load more</button>}
        </div>
      )}
    </section>
  );
}

function Purchases({ buys, more }) {
  return (
    <section className="block">
      <h2>Payments</h2>
      {!buys ? <p className="muted">Loading…</p> : (
        <div className="table-wrap">
          <table className="grid studio">
            <thead><tr><th>Date</th><th>Email</th><th>Plan</th><th>Amount</th><th>Account</th><th /></tr></thead>
            <tbody>
              {buys.rows.map((b) => (
                <tr key={b.id}>
                  <td>{day(b.at)}</td><td>{b.email}</td><td>{PLAN[b.plan]}</td><td>{money(b.amount, b.currency)}</td>
                  <td>{b.uid ? 'Access given' : <span className="error">No account attached: make them a 1-use link</span>}</td>
                  <td className="muted small">{b.livemode ? '' : 'test'}</td>
                </tr>
              ))}
              {!buys.rows.length && <tr><td colSpan={6} className="empty">No payments yet.</td></tr>}
            </tbody>
          </table>
          {buys.next && <button type="button" className="link-btn" onClick={more}>Load more</button>}
        </div>
      )}
    </section>
  );
}

function Existing({ onDone }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const run = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await grandfatherExisting();
      setMsg(`Checked ${r.checked} people: gave access to ${r.given}, ${r.skipped} already had it.`);
      onDone();
    } catch (e) { setMsg(`Could not run: ${e.message}`); }
    setBusy(false);
  };
  return (
    <section className="block">
      <h2>Existing users keep access</h2>
      <p className="muted">Gives access to everyone who is already in a couple’s planner, and the wedding-planner plan to every wedding-planner account, unless they already have it. Safe to run more than once. Run it before switching on paid access, and once more straight after.</p>
      <div className="row-btns">
        <button type="button" className="btn ghost" disabled={busy} onClick={run}>{busy ? 'Working…' : 'Give them access'}</button>
      </div>
      {msg && <p className="note">{msg}</p>}
    </section>
  );
}

function LockSetup() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const run = async () => {
    setBusy(true); setMsg('');
    try {
      const r = await lockSetupPlanners();
      setMsg(`Checked ${r.checked} planners: locked in the wedding planner on ${r.locked}.`);
    } catch (e) { setMsg(`Could not run: ${e.message}`); }
    setBusy(false);
  };
  return (
    <section className="block">
      <h2>Lock in planners for couples they set up</h2>
      <p className="muted">Couples can’t remove a wedding planner who set their planner up for them. New ones are locked in automatically; this marks the ones set up before that. Safe to run more than once.</p>
      <div className="row-btns">
        <button type="button" className="btn ghost" disabled={busy} onClick={run}>{busy ? 'Working…' : 'Lock them in'}</button>
      </div>
      {msg && <p className="note">{msg}</p>}
    </section>
  );
}
