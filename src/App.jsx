import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, isConfigured } from './lib/firebase.js';
import { useRoute } from './lib/route.js';
import { STUDIO_EMAILS } from './firebase-config.js';
import AuthPage from './pages/Auth.jsx';
import Home from './pages/Home.jsx';
import Planner from './pages/Planner.jsx';
import Studio from './pages/Studio.jsx';
import { Logo } from './components/Logo.jsx';

export default function App() {
  const [user, setUser] = useState(undefined);
  const route = useRoute();
  useEffect(() => onAuthStateChanged(auth, setUser), []);

  if (!isConfigured) return <div className="center-page"><Logo /><p>Add your Firebase settings to <code>src/firebase-config.js</code> to start the planner.</p></div>;
  if (user === undefined) return <div className="center-page"><Logo /></div>;
  if (!user) {
    if (route[0] === 'join' && route[1]) sessionStorage.setItem('joinCode', route[1]);
    return <AuthPage />;
  }
  const isStudio = !!user.email && user.emailVerified && STUDIO_EMAILS.map((e) => e.toLowerCase()).includes(user.email.toLowerCase());
  const pendingJoin = sessionStorage.getItem('joinCode');

  if (route[0] === 'p' && route[1]) return <Planner key={route[1]} pid={route[1]} sectionId={route[2]} user={user} isStudio={isStudio} />;
  if (route[0] === 'studio' && isStudio) return <Studio />;
  const joinCode = route[0] === 'join' ? route[1] : pendingJoin;
  if (pendingJoin) sessionStorage.removeItem('joinCode');
  return <Home user={user} joinCode={joinCode} isStudio={isStudio} />;
}
