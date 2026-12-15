import { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase.js';
import { listAllPlanners } from '../lib/store.js';
import { Logo } from '../components/Logo.jsx';
import { CoupleTable } from '../components/CoupleTable.jsx';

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
        {list && <CoupleTable list={rows} showPros />}
      </main>
    </div>
  );
}
