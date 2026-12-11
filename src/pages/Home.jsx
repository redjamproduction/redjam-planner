import { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase.js';
import { createPlanner, joinPlanner, listMyPlanners } from '../lib/store.js';
import { Logo } from '../components/Logo.jsx';
import { go } from '../lib/route.js';

export default function Home({ user, joinCode, isStudio }) {
  const [planners, setPlanners] = useState(null);
  const [mode, setMode] = useState(joinCode ? 'join' : 'create');
  const [form, setForm] = useState({ nameA: user.displayName?.split(' ')[0] || sessionStorage.getItem('firstName') || '', nameB: '', weddingDate: '', location: '' });
  const [code, setCode] = useState(joinCode || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    listMyPlanners(user.uid).then((list) => {
      setPlanners(list);
      if (list.length === 1 && !joinCode && !isStudio) go(`/p/${list[0].id}`, true);
    }).catch((e) => { setErr(e.message); setPlanners([]); });
  }, [user.uid, joinCode, isStudio]);

  const create = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { go(`/p/${await createPlanner(form)}`); } catch (x) { setErr(x.message); setBusy(false); }
  };
  const join = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { go(`/p/${await joinPlanner(code)}`); } catch (x) { setErr(x.message); setBusy(false); }
  };
  const f = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) });

  return (
    <div className="home">
      <header className="topbar">
        <Logo small />
        <div className="topbar-right">
          {isStudio && <a className="link-btn" href="#/studio">Studio view</a>}
          <button type="button" className="link-btn" onClick={() => signOut(auth)}>Sign out</button>
        </div>
      </header>
      <main className="home-main">
        {planners === null ? <p className="muted center">Loading…</p> : (
          <>
            {planners.length > 0 && (
              <section className="block">
                <h2>Your planners</h2>
                <ul className="planner-list">
                  {planners.map((p) => (
                    <li key={p.id}><a href={`#/p/${p.id}`}><span className="names">{p.nameA} &amp; {p.nameB}</span><span className="muted">{p.weddingDate ? new Date(`${p.weddingDate}T12:00`).toLocaleDateString(undefined, { dateStyle: 'long' }) : 'Date to be set'}</span></a></li>
                  ))}
                </ul>
              </section>
            )}
            <section className="block onboard">
              <p className="eyebrow">{planners.length ? 'Another wedding?' : 'Welcome'}</p>
              <h2>{mode === 'join' ? 'Join your partner’s planner' : 'Let’s start your planner'}</h2>
              <div className="seg">
                <button type="button" className={mode === 'create' ? 'on' : ''} onClick={() => setMode('create')}>Start a new planner</button>
                <button type="button" className={mode === 'join' ? 'on' : ''} onClick={() => setMode('join')}>I have an invite code</button>
              </div>
              {mode === 'create' ? (
                <form onSubmit={create} className="form-grid">
                  <label className="fld"><span className="lbl">Your first name</span><input className="in" required {...f('nameA')} /></label>
                  <label className="fld"><span className="lbl">Your partner’s first name</span><input className="in" required {...f('nameB')} /></label>
                  <label className="fld"><span className="lbl">Wedding date (if you know it)</span><input className="in" type="date" {...f('weddingDate')} /></label>
                  <label className="fld"><span className="lbl">Where</span><input className="in" placeholder="City or venue" {...f('location')} /></label>
                  <div className="wide"><button className="btn" type="submit" disabled={busy}>Create our planner</button></div>
                </form>
              ) : (
                <form onSubmit={join} className="form-grid">
                  <label className="fld wide"><span className="lbl">Invite code</span><input className="in code-in" required value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. K7M2QX9P" /></label>
                  <div className="wide"><button className="btn" type="submit" disabled={busy}>Join planner</button></div>
                </form>
              )}
              {err && <p className="error">{err}</p>}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
