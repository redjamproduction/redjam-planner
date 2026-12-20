import { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase.js';
import { createDraftPlanner, ensureProInvite, inviteLink, listMyCouples } from '../lib/store.js';
import { Logo } from '../components/Logo.jsx';
import { CoupleTable } from '../components/CoupleTable.jsx';
import { go } from '../lib/route.js';
import { isPlannerPlan } from '../lib/access.js';
import { BuyBox } from '../components/BuyBox.jsx';

// "My couples" for a wedding planner: only the couples who shared their
// planner with them, or whose planner they set up. 1 read per couple.
export default function Pro({ user, profile, setProfile, isStudio, access, note }) {
  // Inviting and setting up new couples needs an active planner plan. Couples already linked stay.
  const canGrow = isStudio || isPlannerPlan(access);
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [past, setPast] = useState(false);
  const [copied, setCopied] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ nameA: '', nameB: '', weddingDate: '', location: '' });

  const load = () => { setList(null); setErr(''); listMyCouples(user.uid).then(setList).catch((e) => setErr(e.message)); };
  useEffect(load, [user.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const today = new Date().toISOString().slice(0, 10);
  const rows = (list || [])
    .filter((p) => past || !p.weddingDate || p.weddingDate >= today)
    .filter((p) => !q || `${p.nameA} ${p.nameB} ${p.location} ${(p.memberEmails || []).join(' ')}`.toLowerCase().includes(q.toLowerCase()));

  const copyInvite = async () => {
    setErr('');
    try {
      const code = await ensureProInvite(profile);
      if (code !== profile.inviteCode) setProfile({ ...profile, inviteCode: code });
      await navigator.clipboard?.writeText(inviteLink(code, 'pro'));
      setCopied(true); setTimeout(() => setCopied(false), 3000);
    } catch (e) { setErr(e.message); }
  };
  const create = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { go(`/p/${await createDraftPlanner(form, profile)}`); } catch (x) { setErr(x.message); setBusy(false); }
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
      <main className="home-main wide">
        <div className="section-head">
          <p className="eyebrow">{profile.business || 'Wedding planner'}</p>
          <h1>My couples</h1>
        </div>

        {note && <p className="note">{note}</p>}
        {!canGrow && (
          <section className="block">
            <h2>Your planner plan isn’t active</h2>
            <BuyBox plans={['planner']} intro="You can still open the couples below. To invite or set up new couples, choose a plan or use a free-access link." />
          </section>
        )}
        {canGrow && <section className="block pro-actions">
          <div>
            <h2>Invite a couple</h2>
            <p className="muted">Send couples your link. Couples new to the planner start free and you stay on as their planner. Couples who already have one can share it with you.</p>
            <button type="button" className="btn ghost" onClick={copyInvite}>{copied ? 'Link copied' : 'Copy my invite link'}</button>
            {profile.inviteCode && <p className="muted small pro-link">{inviteLink(profile.inviteCode, 'pro')}</p>}
          </div>
          <div>
            <h2>Set up a planner for a couple</h2>
            <p className="muted">Fill in the basics and get started for them. Then send them their invite link to take it over. You stay on as their planner: they can’t remove you.</p>
            {!adding ? <button type="button" className="btn ghost" onClick={() => setAdding(true)}>New couple</button> : (
              <form onSubmit={create} className="form-grid">
                <label className="fld"><span className="lbl">First name</span><input className="in" required {...f('nameA')} /></label>
                <label className="fld"><span className="lbl">Partner’s first name</span><input className="in" required {...f('nameB')} /></label>
                <label className="fld"><span className="lbl">Wedding date (if known)</span><input className="in" type="date" {...f('weddingDate')} /></label>
                <label className="fld"><span className="lbl">Where</span><input className="in" placeholder="City or venue" {...f('location')} /></label>
                <div className="wide"><button className="btn" type="submit" disabled={busy}>Create their planner</button> <button type="button" className="link-btn" onClick={() => setAdding(false)}>Cancel</button></div>
              </form>
            )}
          </div>
        </section>}

        <div className="toolbar">
          <input className="in" type="search" placeholder="Search couples" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="tiny"><input type="checkbox" checked={past} onChange={(e) => setPast(e.target.checked)} /> include past weddings</label>
          <button type="button" className="link-btn" onClick={load}>Refresh</button>
        </div>
        {err && <p className="error">{err}</p>}
        {!list && !err && <p className="muted">Loading…</p>}
        {list && <CoupleTable list={rows} empty="No couples yet. Send a couple your invite link, or set up a planner for them." />}
      </main>
    </div>
  );
}
