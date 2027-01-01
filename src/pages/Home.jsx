import { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase.js';
import { createPlanner, joinPlanner, linkPro, listMyPlanners, readProInvite, MAX_PROS } from '../lib/store.js';
import { Logo } from '../components/Logo.jsx';
import { go } from '../lib/route.js';
import { isActive, isTrialOver } from '../lib/access.js';
import { TrialEnded } from '../components/Trial.jsx';
import { BuyBox } from '../components/BuyBox.jsx';

export default function Home({ user, joinCode, proCode, isStudio, access, note }) {
  // Starting a new planner needs access (paid, free link, or an existing user). Joining never does.
  // Couples who come in through a wedding planner's invite link start free.
  const ownAccess = isStudio || isActive(access);
  const [planners, setPlanners] = useState(null);
  const [mode, setMode] = useState(joinCode ? 'join' : 'create');
  const [form, setForm] = useState({ nameA: user.displayName?.split(' ')[0] || sessionStorage.getItem('firstName') || '', nameB: '', weddingDate: '', location: '' });
  const [code, setCode] = useState(joinCode || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  // A wedding planner's invite (#/pro/CODE): the couple can share a planner with them.
  const [proInvite, setProInvite] = useState(null);
  const [proMsg, setProMsg] = useState('');

  useEffect(() => {
    if (!proCode) return;
    readProInvite(proCode).then((inv) => {
      if (inv && inv.proUid !== user.uid) setProInvite(inv);
      else { sessionStorage.removeItem('proCode'); if (!inv) setProMsg('That planner invite link was not found. Ask your planner to send it again.'); }
    }).catch(() => setProMsg('Could not open that planner invite. Try the link again.'));
  }, [proCode, user.uid]);

  useEffect(() => {
    listMyPlanners(user.uid).then((list) => {
      setPlanners(list);
      if (list.length === 1 && !joinCode && !proCode && !isStudio) go(`/p/${list[0].id}`, true);
    }).catch((e) => { setErr(e.message); setPlanners([]); });
  }, [user.uid, joinCode, proCode, isStudio]);

  const freeFrom = !ownAccess && proInvite ? proInvite : null;
  const canCreate = ownAccess || !!freeFrom;
  const trialOver = !canCreate && isTrialOver(access);
  const proName = proInvite ? (proInvite.business ? `${proInvite.name} (${proInvite.business})` : proInvite.name || 'your wedding planner') : '';
  const doneWithInvite = () => { sessionStorage.removeItem('proCode'); setProInvite(null); };
  const share = async (p) => {
    setBusy(true); setErr('');
    try { await linkPro(p.id, proInvite); doneWithInvite(); go(`/p/${p.id}/settings`); } catch (x) { setErr(`Could not share: ${x.message}`); setBusy(false); }
  };

  const create = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const pid = await createPlanner(form, freeFrom);
      if (proInvite && !freeFrom) await linkPro(pid, proInvite).catch(() => {});
      if (proInvite) doneWithInvite();
      go(`/p/${pid}`);
    } catch (x) {
      setErr(freeFrom ? `Could not start your planner from ${proName}’s invite. Their planner account may not be active right now: ask them about it, or choose a plan.` : x.message);
      setBusy(false);
    }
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
        {note && <p className="note">{note}</p>}
        {proMsg && <p className="note">{proMsg}</p>}
        {planners === null ? <p className="muted center">Loading…</p> : (
          <>
            {proInvite && (
              <section className="block pro-invite">
                <p className="eyebrow">An invitation</p>
                <h2>Share your planner with {proName}?</h2>
                <p className="muted">{freeFrom && planners.length === 0
                  ? 'Your planner is free because they invited you. They’ll be able to see and help with everything in it, and they stay on as your wedding planner.'
                  : 'They’ll be able to see and help with everything in your planner. Nobody else can. You can remove them any time in Settings & sharing.'}</p>
                {planners.length > 0 ? (
                  <div className="row-btns">
                    {planners.map((p) => {
                      const linked = (p.proUids || []).includes(proInvite.proUid);
                      const full = (p.proUids || []).length >= MAX_PROS;
                      return linked ? <span key={p.id} className="muted">{p.nameA} &amp; {p.nameB}: already shared</span>
                        : full ? <span key={p.id} className="muted">{p.nameA} &amp; {p.nameB}: already has {MAX_PROS} planners</span>
                          : <button key={p.id} type="button" className="btn" disabled={busy} onClick={() => share(p)}>Share {planners.length > 1 ? `${p.nameA} & ${p.nameB}` : 'my planner'}</button>;
                    })}
                    <button type="button" className="link-btn" onClick={doneWithInvite}>No thanks</button>
                  </div>
                ) : <p>Start your planner below{freeFrom ? ', free,' : ''} and it will be shared with them.</p>}
              </section>
            )}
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
              <h2>{mode === 'join' ? 'Join your partner’s planner' : canCreate || trialOver ? 'Let’s start your planner' : 'Choose your plan'}</h2>
              <div className="seg">
                <button type="button" className={mode === 'create' ? 'on' : ''} onClick={() => setMode('create')}>Start a new planner</button>
                <button type="button" className={mode === 'join' ? 'on' : ''} onClick={() => setMode('join')}>I have an invite code</button>
              </div>
              {mode === 'create' && trialOver ? <TrialEnded page={false} /> : mode === 'create' && !canCreate ? (
                <BuyBox intro="Starting a planner is part of a plan. Joining your partner’s planner is always free: choose “I have an invite code”." />
              ) : mode === 'create' ? (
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
