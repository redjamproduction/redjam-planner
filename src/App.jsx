import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, isConfigured } from './lib/firebase.js';
import { useRoute } from './lib/route.js';
import { STUDIO_EMAILS } from './firebase-config.js';
import { createPlannerProfile, loadProfile } from './lib/store.js';
import AuthPage from './pages/Auth.jsx';
import Home from './pages/Home.jsx';
import Planner from './pages/Planner.jsx';
import Studio from './pages/Studio.jsx';
import Pro from './pages/Pro.jsx';
import { Logo } from './components/Logo.jsx';

export default function App() {
  const [user, setUser] = useState(undefined);
  // Wedding planner accounts have a profile ({ role: 'planner' }); couples have none (null).
  const [profile, setProfile] = useState(undefined);
  const route = useRoute();
  useEffect(() => onAuthStateChanged(auth, setUser), []);
  useEffect(() => {
    if (!user) { setProfile(undefined); return undefined; }
    let live = true;
    (async () => {
      let p = await loadProfile(user.uid);
      if (!p && sessionStorage.getItem('signupRole') === 'planner') {
        p = await createPlannerProfile({ name: sessionStorage.getItem('firstName') || '', business: sessionStorage.getItem('business') || '' }).catch(() => null);
      }
      sessionStorage.removeItem('signupRole');
      sessionStorage.removeItem('business');
      if (live) setProfile(p);
    })();
    return () => { live = false; };
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isConfigured) return <div className="center-page"><Logo /><p>Add your Firebase settings to <code>src/firebase-config.js</code> to start the planner.</p></div>;
  // Invite links: #/join/CODE (partner, or a couple claiming a planner set up for them), #/pro/CODE (wedding planner).
  if (route[0] === 'join' && route[1]) sessionStorage.setItem('joinCode', route[1]);
  if (route[0] === 'pro' && route[1]) sessionStorage.setItem('proCode', route[1]);
  if (user === undefined) return <div className="center-page"><Logo /></div>;
  if (!user) return <AuthPage invited={route[0] === 'pro' ? 'pro' : route[0] === 'join' ? 'join' : ''} />;
  if (profile === undefined) return <div className="center-page"><Logo /></div>;
  const isStudio = !!user.email && user.emailVerified && STUDIO_EMAILS.map((e) => e.toLowerCase()).includes(user.email.toLowerCase());
  const isPlannerAccount = profile?.role === 'planner';
  const pendingJoin = sessionStorage.getItem('joinCode');

  if (route[0] === 'p' && route[1]) return <Planner key={route[1]} pid={route[1]} sectionId={route[2]} user={user} isStudio={isStudio} />;
  if (route[0] === 'studio' && isStudio) return <Studio />;
  if (isPlannerAccount && !pendingJoin) {
    sessionStorage.removeItem('proCode');
    return <Pro user={user} profile={profile} setProfile={setProfile} isStudio={isStudio} />;
  }
  const joinCode = route[0] === 'join' ? route[1] : pendingJoin;
  if (pendingJoin) sessionStorage.removeItem('joinCode');
  const proCode = sessionStorage.getItem('proCode');
  return <Home user={user} joinCode={joinCode} proCode={proCode} isStudio={isStudio} />;
}
