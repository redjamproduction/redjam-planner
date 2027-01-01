import { lazy, Suspense, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, isConfigured } from './lib/firebase.js';
import { go, useRoute } from './lib/route.js';
import { STUDIO_EMAILS } from './firebase-config.js';
import { createPlannerProfile, loadProfile } from './lib/store.js';
import { isActive, isPlannerPlan, isTrialOver, onTrial, readAccessInvite, redeemAccessInvite, watchAccess } from './lib/access.js';
import AuthPage from './pages/Auth.jsx';
import Sales from './pages/Sales.jsx';
import Policies, { POLICY_ROUTES } from './pages/Policies.jsx';
import Home from './pages/Home.jsx';
// Bigger pages load only when opened, so the sales page and sign-in stay light.
const Planner = lazy(() => import('./pages/Planner.jsx'));
const Studio = lazy(() => import('./pages/Studio.jsx'));
const Pro = lazy(() => import('./pages/Pro.jsx'));
import { Logo } from './components/Logo.jsx';
import { Welcome } from './components/BuyBox.jsx';

// Pages a signed-out visitor can open directly; anything else shows the sales page.
const SIGN_IN_ROUTES = ['signin', 'signup', 'join', 'pro', 'access', 'p', 'studio', 'welcome'];

export default function App() {
  const [user, setUser] = useState(undefined);
  // Wedding planner accounts have a profile ({ role: 'planner' }); couples have none (null).
  const [profile, setProfile] = useState(undefined);
  // Whether this person may start new planners (paid, invited or an existing user).
  const [access, setAccess] = useState(undefined);
  const [accessMsg, setAccessMsg] = useState('');
  const route = useRoute();
  useEffect(() => onAuthStateChanged(auth, setUser), []);

  useEffect(() => {
    setAccess(undefined);
    if (!user) return undefined;
    return watchAccess(user.uid, setAccess);
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!user) { setProfile(undefined); return undefined; }
    let live = true;
    loadProfile(user.uid).then((p) => { if (live) setProfile(p); });
    return () => { live = false; };
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  // A planner plan (bought or from a planner access link) sets up the
  // wedding-planner account the first time.
  useEffect(() => {
    if (!user || profile !== null || !isPlannerPlan(access)) return;
    createPlannerProfile({ name: localStorage.getItem('firstName') || sessionStorage.getItem('firstName') || '', business: localStorage.getItem('business') || '' })
      .then((p) => { localStorage.removeItem('business'); localStorage.removeItem('buyPlan'); setProfile(p); })
      .catch(() => {});
  }, [user?.uid, profile, access]); // eslint-disable-line react-hooks/exhaustive-deps

  // A free-access link (#/access/CODE) is used as soon as the person is signed in.
  const pendingAccess = sessionStorage.getItem('accessCode');
  useEffect(() => {
    if (!user || access === undefined || !pendingAccess) return;
    sessionStorage.removeItem('accessCode');
    (async () => {
      try {
        const inv = await readAccessInvite(pendingAccess);
        const started = inv?.trialDays ? `You’re in! Your ${inv.trialDays}-day trial starts now. Start your planner below.` : inv?.plan === 'planner' ? 'You’re in! Your wedding planner account is ready.' : 'You’re in! Start your planner below.';
        if (inv && isTrialOver(access) && access.code === inv.code) {
          // Came back through the trial link after it ended: the page says so.
        } else if (inv && isActive(access) && access.code === inv.code) {
          // Already used just now: the page can show again before it leaves #/access/CODE.
          setAccessMsg(started);
        } else if (inv && isActive(access) && (access.plan === 'planner' || inv.plan === 'couple') && (inv.trialDays || !onTrial(access))) {
          setAccessMsg('You already have access, so that link was not needed. Welcome back!');
        } else {
          await redeemAccessInvite(pendingAccess);
          setAccessMsg(onTrial(access) ? 'You’re in! Your planner has no time limit now.' : started);
        }
      } catch (e) { setAccessMsg(e.message); }
      if (route[0] === 'access') go('/', true);
    })();
  }, [user?.uid, access === undefined, pendingAccess]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isConfigured) return <div className="center-page"><Logo /><p>Add your Firebase settings to <code>src/firebase-config.js</code> to start the planner.</p></div>;
  // Invite links: #/join/CODE (partner, or a couple claiming a planner set up for them),
  // #/pro/CODE (wedding planner), #/access/CODE (free access from the studio).
  if (route[0] === 'join' && route[1]) sessionStorage.setItem('joinCode', route[1]);
  if (route[0] === 'pro' && route[1]) sessionStorage.setItem('proCode', route[1]);
  if (route[0] === 'access' && route[1]) sessionStorage.setItem('accessCode', route[1]);
  if (route[0] === 'signup' && (route[1] === 'couple' || route[1] === 'planner')) localStorage.setItem('buyPlan', route[1]);
  if (POLICY_ROUTES.includes(route[0])) return <Policies page={route[0]} />;
  if (user === undefined) return <div className="center-page"><Logo /></div>;
  if (!user) {
    if (!SIGN_IN_ROUTES.includes(route[0])) return <Sales audience={route[0] === 'planners' ? 'planner' : 'couple'} />;
    const invited = ['pro', 'join', 'access'].includes(route[0]) ? route[0] : '';
    return <AuthPage invited={invited} code={route[1] || ''} startMode={route[0] === 'signup' ? 'signup' : ''} plan={route[0] === 'signup' ? route[1] : ''} />;
  }
  if (profile === undefined || access === undefined) return <div className="center-page"><Logo /></div>;
  const isStudio = !!user.email && user.emailVerified && STUDIO_EMAILS.map((e) => e.toLowerCase()).includes(user.email.toLowerCase());
  const isPlannerAccount = profile?.role === 'planner';
  const pendingJoin = sessionStorage.getItem('joinCode');

  if (route[0] === 'welcome') return <Welcome access={access} />;
  const wait = <div className="center-page"><Logo /></div>;
  if (route[0] === 'p' && route[1]) return <Suspense fallback={wait}><Planner key={route[1]} pid={route[1]} sectionId={route[2]} user={user} isStudio={isStudio} /></Suspense>;
  if (route[0] === 'studio' && isStudio) return <Suspense fallback={wait}><Studio tab={route[1] || ''} /></Suspense>;
  if (isPlannerAccount && !pendingJoin) {
    sessionStorage.removeItem('proCode');
    return <Suspense fallback={wait}><Pro user={user} profile={profile} setProfile={setProfile} isStudio={isStudio} access={access} note={accessMsg} /></Suspense>;
  }
  const joinCode = route[0] === 'join' ? route[1] : pendingJoin;
  if (pendingJoin) sessionStorage.removeItem('joinCode');
  const proCode = sessionStorage.getItem('proCode');
  return <Home user={user} joinCode={joinCode} proCode={proCode} isStudio={isStudio} access={access} note={accessMsg} />;
}
