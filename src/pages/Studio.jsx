import { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase.js';
import { listAllPlanners } from '../lib/store.js';
import { Logo } from '../components/Logo.jsx';
import { guestStats } from '../components/Guests.jsx';
import { sectionProgress } from './Planner.jsx';
import { SECTIONS, visibleSections } from '../sections.js';

// Studio view for Rezia & Jamal: every couple at a glance.
// Loads once when opened (1 read per couple), with a manual refresh.
export default function Studio() {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [past, setPast] = useState(false);
  const load = () => { setList(null); listAllPlanners().then(setList).catch((e) => setErr(e.code === 'permission-denied' ? 'This account is not on the studio list.' : e.message)); };
  useEffect(load, []);
  const today = new Date().toISOString().slice(0, 10);
  const rows = (list || [])
    .filter((p) => past || !p.weddingDate || p.weddingDate >= today)
    .filter((p) => !q || `${p.nameA} ${p.nameB} ${p.location} ${(p.memberEmails || []).join(' ')}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="home">
      <header className="topbar">
        <Logo small />
        <div className="topbar-right">
          <a className="link-btn" href="#/">My planners</a>
          <button type="button" className="link-btn" onClick={() => signOut(auth)}>Sign out</button>
        </div>
      </header>
      <main className="home-main wide">
        <div className="section-head"><p className="eyebrow">Studio</p><h1>Our couples</h1></div>
        <div className="toolbar">
          <input className="in" type="search" placeholder="Search couples" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="tiny"><input type="checkbox" checked={past} onChange={(e) => setPast(e.target.checked)} /> include past weddings</label>
          <button type="button" className="link-btn" onClick={load}>Refresh</button>
        </div>
        {err && <p className="error">{err}</p>}
        {!list && !err && <p className="muted">Loading…</p>}
        {list && (
          <div className="table-wrap">
            <table className="grid studio">
              <thead><tr><th>Couple</th><th>Wedding</th><th>Where</th><th>Progress</th><th>Guests</th><th>Shot list &amp; notes</th><th>Last edit</th></tr></thead>
              <tbody>
                {rows.map((p) => {
                  const data = p.data || {};
                  const vis = visibleSections(data);
                  const prog = vis.reduce((a, s) => a + sectionProgress(s, data), 0) / (vis.length || 1);
                  const g = guestStats(data.guests?.list);
                  const photo = sectionProgress(SECTIONS.find((s) => s.id === 'photo'), data);
                  return (
                    <tr key={p.id}>
                      <td><a href={`#/p/${p.id}`}><strong>{p.nameA} &amp; {p.nameB}</strong></a><br /><span className="muted small">{(p.memberEmails || []).filter(Boolean).join(', ')}</span></td>
                      <td>{p.weddingDate ? new Date(`${p.weddingDate}T12:00`).toLocaleDateString(undefined, { dateStyle: 'medium' }) : '—'}</td>
                      <td>{p.location || '—'}</td>
                      <td><span className="progress inline"><span style={{ width: `${Math.round(prog * 100)}%` }} /></span> {Math.round(prog * 100)}%</td>
                      <td>{g.total ? `${g.attending} / ${g.total}` : '—'}</td>
                      <td><a href={`#/p/${p.id}/photo`}>{photo > 0 ? `${Math.round(photo * 100)}% filled` : 'Not started'}</a></td>
                      <td className="muted small">{p.updatedAt?.toDate ? p.updatedAt.toDate().toLocaleDateString() : ''}</td>
                    </tr>
                  );
                })}
                {!rows.length && <tr><td colSpan={7} className="empty">No couples yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
