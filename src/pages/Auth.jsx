import { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword, GoogleAuthProvider, sendEmailVerification, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPopup, updateProfile,
} from 'firebase/auth';
import { auth } from '../lib/firebase.js';
import { Logo } from '../components/Logo.jsx';
import { inviteProblem, readAccessInvite } from '../lib/access.js';

const MESSAGES = {
  'auth/invalid-credential': 'That email and password do not match.',
  'auth/email-already-in-use': 'There is already an account with that email. Try signing in.',
  'auth/weak-password': 'Please choose a password of at least 6 characters.',
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/popup-closed-by-user': 'The Google window was closed before signing in.',
  'auth/too-many-requests': 'Too many attempts. Please wait a minute and try again.',
};

export default function AuthPage({ invited = '', code = '', startMode = '', plan = '' }) {
  const [mode, setMode] = useState(invited || startMode === 'signup' ? 'signup' : 'signin');
  const [role, setRole] = useState(plan === 'planner' ? 'planner' : 'couple');
  // A free-access link from the studio (#/access/CODE): show what it gives.
  const [gift, setGift] = useState(null);
  useEffect(() => {
    if (invited !== 'access' || !code) return;
    readAccessInvite(code).then((inv) => setGift({ inv, problem: inviteProblem(inv) })).catch(() => setGift(null));
  }, [invited, code]);
  const [business, setBusiness] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // Remembered across the sign-up, the Google window and the trip to the
  // payment page, so the right plan is suggested and the planner account gets
  // its business name once the plan is active.
  const rememberRole = () => {
    if (mode !== 'signup' || invited) return;
    localStorage.setItem('buyPlan', role);
    if (role === 'planner' && business) localStorage.setItem('business', business.trim());
  };
  const giftPlanner = gift?.inv?.plan === 'planner' && !gift.problem;
  const isPro = mode === 'signup' && ((role === 'planner' && !invited) || giftPlanner);

  const run = async (fn) => {
    setBusy(true); setMsg('');
    try { await fn(); } catch (e) { setMsg(MESSAGES[e.code] || e.message); }
    setBusy(false);
  };

  const submit = (e) => {
    e.preventDefault();
    if (mode === 'reset') {
      run(async () => { await sendPasswordResetEmail(auth, email); setMsg('Check your inbox for a link to reset your password.'); });
    } else if (mode === 'signup') {
      run(async () => {
        if (name) { sessionStorage.setItem('firstName', name.trim()); localStorage.setItem('firstName', name.trim()); }
        if (isPro && business) localStorage.setItem('business', business.trim());
        rememberRole();
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        if (name) await updateProfile(cred.user, { displayName: name });
        sendEmailVerification(cred.user).catch(() => {});
      });
    } else {
      run(() => signInWithEmailAndPassword(auth, email, password));
    }
  };

  return (
    <div className="auth">
      <div className="auth-photo" aria-hidden="true" />
      <div className="auth-panel">
        <Logo />
        <p className="eyebrow">{isPro ? 'For wedding planners' : 'Your wedding planner'}</p>
        <h1>{mode === 'signup' ? (isPro ? 'Create your planner account' : 'Begin your planner') : mode === 'reset' ? 'Reset your password' : 'Welcome back'}</h1>
        <p className="lede">
          {invited === 'access' && gift?.problem && mode !== 'reset'
            ? gift.problem
            : invited === 'access' && gift?.inv?.trialDays && mode !== 'reset'
            ? `You’ve been given ${gift.inv.trialDays} ${gift.inv.trialDays === 1 ? 'day' : 'days'} to try the planner. Your time starts when you create your account.`
            : invited === 'access' && gift && mode !== 'reset'
            ? `You’ve been given free access${giftPlanner ? ' as a wedding planner' : ''}. Create your account (or sign in) and you’re in.`
            : invited === 'pro' && mode !== 'reset'
            ? 'Your wedding planner invited you, so your planner is free. Create an account (or sign in) to start it, and it will be shared with them.'
            : isPro
              ? 'See and help with the planners of the couples you work with. Each couple chooses to share theirs with you.'
              : mode === 'signup' && !invited
                ? 'A private place for the two of you to plan everything, from first ideas to the last dance. Create your login, then choose your plan.'
                : mode === 'signup'
                ? 'A private place for the two of you to plan everything, from first ideas to the last dance.'
                : 'Feel everything. We’ll help you keep track of the rest.'}
        </p>
        {mode === 'signup' && !invited && (
          <div className="seg role-seg">
            <button type="button" className={role === 'couple' ? 'on' : ''} onClick={() => setRole('couple')}>We’re getting married</button>
            <button type="button" className={role === 'planner' ? 'on' : ''} onClick={() => setRole('planner')}>I’m a wedding planner</button>
          </div>
        )}
        <form onSubmit={submit} className="auth-form">
          {mode === 'signup' && (
            <label className="fld"><span className="lbl">Your first name</span><input className="in" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" /></label>
          )}
          {isPro && (
            <label className="fld"><span className="lbl">Business name (optional)</span><input className="in" value={business} onChange={(e) => setBusiness(e.target.value)} autoComplete="organization" /></label>
          )}
          <label className="fld"><span className="lbl">Email</span><input className="in" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" /></label>
          {mode !== 'reset' && (
            <label className="fld"><span className="lbl">Password</span><input className="in" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} /></label>
          )}
          <button className="btn" type="submit" disabled={busy}>
            {mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in'}
          </button>
        </form>
        {mode !== 'reset' && (
          <>
            <div className="or"><span>or</span></div>
            <button type="button" className="btn ghost" disabled={busy} onClick={() => { rememberRole(); if (isPro && name) localStorage.setItem('firstName', name.trim()); if (isPro && business) localStorage.setItem('business', business.trim()); run(() => signInWithPopup(auth, new GoogleAuthProvider())); }}>Continue with Google</button>
          </>
        )}
        {msg && <p className="note">{msg}</p>}
        {mode === 'signup' && <p className="muted small">By creating an account you agree to the <a href="#/terms">terms</a> and <a href="#/privacy">privacy policy</a>.</p>}
        <div className="auth-links">
          {mode !== 'signin' && <button type="button" className="link-btn" onClick={() => setMode('signin')}>I already have an account</button>}
          {mode !== 'signup' && <button type="button" className="link-btn" onClick={() => setMode('signup')}>Create an account</button>}
          {mode === 'signin' && <button type="button" className="link-btn" onClick={() => setMode('reset')}>Forgot password?</button>}
          <a className="link-btn" href="#/">About the planner</a>
        </div>
      </div>
    </div>
  );
}
