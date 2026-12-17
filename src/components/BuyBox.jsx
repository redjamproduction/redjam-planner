import { useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../lib/firebase.js';
import { go } from '../lib/route.js';
import { cleanCode, isActive, redeemAccessInvite, startCheckout } from '../lib/access.js';
import { SALES } from '../sales-config.js';
import { Logo } from './Logo.jsx';

// Shown to a signed-in person who can't start a planner yet: buy a plan, or
// paste a free-access link from the studio.
export function BuyBox({ plans = ['couple', 'planner'], intro }) {
  const want = localStorage.getItem('buyPlan');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [code, setCode] = useState('');
  const [ok, setOk] = useState('');

  const buy = async (plan) => {
    setBusy(plan); setErr('');
    localStorage.setItem('buyPlan', plan);
    try { await startCheckout(plan); } catch (e) { setErr(e.message); setBusy(''); }
  };
  const redeem = async (e) => {
    e.preventDefault(); setBusy('code'); setErr(''); setOk('');
    const raw = code.includes('/access/') ? code.split('/access/')[1] : code;
    try {
      const inv = await redeemAccessInvite(cleanCode(raw));
      setOk(inv.plan === 'planner' ? 'You’re in! Setting up your wedding planner account…' : 'You’re in! You can start your planner now.');
      setCode('');
    } catch (x) { setErr(x.message); }
    setBusy('');
  };

  return (
    <div className="buybox">
      {intro && <p className="muted">{intro}</p>}
      <div className="plans">
        {plans.map((k) => {
          const p = SALES[k];
          return (
            <div key={k} className={`plan-card${plans.length > 1 && want === k ? ' picked' : ''}`}>
              <p className="eyebrow">{p.name}</p>
              <p className="price"><span>{p.price}</span> <span className="muted small">{p.per}</span></p>
              <p className="muted small">{p.blurb}</p>
              <button type="button" className="btn" disabled={!!busy} onClick={() => buy(k)}>{busy === k ? 'Opening checkout…' : 'Continue to payment'}</button>
            </div>
          );
        })}
      </div>
      <form className="access-code" onSubmit={redeem}>
        <label className="fld"><span className="lbl">Have a free-access link or code?</span>
          <input className="in" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Paste it here" />
        </label>
        <button type="submit" className="btn ghost" disabled={!!busy || !code.trim()}>Use it</button>
      </form>
      {ok && <p className="note">{ok}</p>}
      {err && <p className="error">{err}</p>}
      <p className="muted small">Secure checkout by Stripe. <a href="#/refunds">Refund policy</a> · <a href="#/terms">Terms</a></p>
    </div>
  );
}

// Where Stripe sends people back after paying. Waits for the payment to be
// confirmed (usually a few seconds), then carries on into the app.
export function Welcome({ access }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 20000); return () => clearTimeout(t); }, []);
  useEffect(() => {
    if (!isActive(access)) return undefined;
    const t = setTimeout(() => go('/', true), 1500);
    return () => clearTimeout(t);
  }, [access]);
  return (
    <div className="center-page welcome">
      <Logo />
      {isActive(access) ? (
        <><h1>Thank you!</h1><p className="muted">Your payment went through. Taking you in…</p></>
      ) : (
        <>
          <h1>Confirming your payment…</h1>
          <p className="muted">This usually takes a few seconds. Please keep this page open.</p>
          {slow && <p className="note">Still waiting. If you paid, your receipt is in your email and access will switch on shortly. You can also write to us and we’ll sort it out straight away.</p>}
          <p><button type="button" className="link-btn" onClick={() => go('/', true)}>Back to the start</button> · <button type="button" className="link-btn" onClick={() => signOut(auth)}>Sign out</button></p>
        </>
      )}
    </div>
  );
}
