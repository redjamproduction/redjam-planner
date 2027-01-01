import { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase.js';
import { findPlannersByEmail, listPlannersPage } from '../lib/store.js';
import { Logo } from '../components/Logo.jsx';
import { CoupleTable } from '../components/CoupleTable.jsx';
import { unlockTrial } from '../lib/access.js';
import StudioAccess from './StudioAccess.jsx';

// Studio view for Rezia & Jamal: couples at a glance, a page at a time
// (about 25 reads per page), so it stays cheap with thousands of couples.
export default function Studio({ tab = '' }) {
  const [list, setList] = useState(null);
  const [next, setNext] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null);
  const [past, setPast] = useState(false);
  const fail = (e) => setErr(e.code === 'permission-denied' ? 'This account is not on the studio list.' : e.message);
  const load = (more = false) => {
    setErr(''); setBusy(true);
    if (!more) { setList(null); setNext(null); }
    listPlannersPage({ past, after: more ? next : null })
      .then(({ rows, next: n }) => { setList((l) => (more ? [...(l || []), ...rows] : rows)); setNext(n); })
      .catch(fail).finally(() => setBusy(false));
  };
  useEffect(() => { if (tab !== 'access') load(); }, [tab, past]); // eslint-disable-line react-hooks/exhaustive-deps
  const booked = async (p) => {
    setErr('');
    try {
      await unlockTrial(p.ownerUid);
      const open = (l) => l && l.map((x) => (x.ownerUid === p.ownerUid ? { ...x, trialEndsAt: null } : x));
      setList(open); setFound(open);
    } catch (e) { fail(e); }
  };
  const byEmail = (e) => {
    e.preventDefault();
    if (!q.includes('@')) return;
    setFound(null); findPlannersByEmail(q).then(setFound).catch(fail);
  };
  const rows = found || (list || [])
    .filter((p) => !q || q.includes('@') || `${p.nameA} ${p.nameB} ${p.location} ${(p.memberEmails || []).join(' ')}`.toLowerCase().includes(q.toLowerCase()));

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
          <form onSubmit={byEmail}>
            <input className="in" type="search" placeholder="Search names, or a full email + Enter" value={q} onChange={(e) => { setQ(e.target.value); setFound(null); }} />
          </form>
          <label className="tiny"><input type="checkbox" checked={past} onChange={(e) => setPast(e.target.checked)} /> past weddings</label>
          <button type="button" className="link-btn" onClick={() => { setFound(null); load(); }}>Refresh</button>
        </div>
        {err && <p className="error">{err}</p>}
        {!list && !err && <p className="muted">Loading…</p>}
        {list && <CoupleTable list={rows} showPros onBooked={booked} empty={found ? 'No couple with that email.' : 'No couples here.'} />}
        {list && !found && next && <p><button type="button" className="link-btn" disabled={busy} onClick={() => load(true)}>{busy ? 'Loading…' : 'Load more'}</button></p>}
        {list && !found && q && !q.includes('@') && next && <p className="muted small">Searching the couples loaded so far. Load more, or search by full email.</p>}
        </>)}
      </main>
    </div>
  );
}
