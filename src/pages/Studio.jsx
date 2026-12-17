import { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase.js';
import { listAllPlanners } from '../lib/store.js';
import { Logo } from '../components/Logo.jsx';
import { CoupleTable } from '../components/CoupleTable.jsx';
import StudioAccess from './StudioAccess.jsx';

// Studio view for Rezia & Jamal: every couple at a glance.
// Loads once when opened (1 read per couple), with a manual refresh.
export default function Studio({ tab = '' }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [past, setPast] = useState(false);
  const load = () => { setList(null); listAllPlanners().then(setList).catch((e) => setErr(e.code === 'permission-denied' ? 'This account is not on the studio list.' : e.message)); };
  useEffect(() => { if (tab !== 'access') load(); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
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
        <div className="section-head"><p className="eyebrow">Studio</p><h1>{tab === 'access' ? 'Access' : 'Our couples'}</h1></div>
        <nav className="seg studio-tabs">
          <a className={tab !== 'access' ? 'on' : ''} href="#/studio">Couples</a>
          <a className={tab === 'access' ? 'on' : ''} href="#/studio/access">Access &amp; links</a>
        </nav>
        {tab === 'access' ? <StudioAccess /> : (<>
        <div className="toolbar">
          <input className="in" type="search" placeholder="Search couples" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="tiny"><input type="checkbox" checked={past} onChange={(e) => setPast(e.target.checked)} /> include past weddings</label>
          <button type="button" className="link-btn" onClick={load}>Refresh</button>
        </div>
        {err && <p className="error">{err}</p>}
        {!list && !err && <p className="muted">Loading…</p>}
        {list && <CoupleTable list={rows} showPros />}
        </>)}
      </main>
    </div>
  );
}
