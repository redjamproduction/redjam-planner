import { useState } from 'react';
import {
  createUserWithEmailAndPassword, GoogleAuthProvider, sendEmailVerification, sendPasswordResetEmail,
  signInWithEmailAndPassword, signInWithPopup, updateProfile,
} from 'firebase/auth';
import { auth } from '../lib/firebase.js';
import { Logo } from '../components/Logo.jsx';

const MESSAGES = {
  'auth/invalid-credential': 'That email and password do not match.',
  'auth/email-already-in-use': 'There is already an account with that email. Try signing in.',
  'auth/weak-password': 'Please choose a password of at least 6 characters.',
  'auth/invalid-email': 'Please enter a valid email address.',
  'auth/popup-closed-by-user': 'The Google window was closed before signing in.',
  'auth/too-many-requests': 'Too many attempts. Please wait a minute and try again.',
};

export default function AuthPage() {
  const [mode, setMode] = useState('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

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
        if (name) sessionStorage.setItem('firstName', name.trim());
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
        <p className="eyebrow">Your wedding planner</p>
        <h1>{mode === 'signup' ? 'Begin your planner' : mode === 'reset' ? 'Reset your password' : 'Welcome back'}</h1>
        <p className="lede">
          {mode === 'signup'
            ? 'A private place for the two of you to plan everything, from first ideas to the last dance.'
            : 'Feel everything. We’ll help you keep track of the rest.'}
        </p>
        <form onSubmit={submit} className="auth-form">
          {mode === 'signup' && (
            <label className="fld"><span className="lbl">Your first name</span><input className="in" value={name} onChange={(e) => setName(e.target.value)} autoComplete="given-name" /></label>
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
            <button type="button" className="btn ghost" disabled={busy} onClick={() => run(() => signInWithPopup(auth, new GoogleAuthProvider()))}>Continue with Google</button>
          </>
        )}
        {msg && <p className="note">{msg}</p>}
        <div className="auth-links">
          {mode !== 'signin' && <button type="button" className="link-btn" onClick={() => setMode('signin')}>I already have an account</button>}
          {mode !== 'signup' && <button type="button" className="link-btn" onClick={() => setMode('signup')}>Create an account</button>}
          {mode === 'signin' && <button type="button" className="link-btn" onClick={() => setMode('reset')}>Forgot password?</button>}
        </div>
      </div>
    </div>
  );
}
