import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
} from 'firebase/firestore';
import { firebaseConfig } from '../firebase-config.js';

const useEmu = import.meta.env.VITE_USE_EMULATORS === 'true';
const config = useEmu ? { apiKey: 'demo', authDomain: 'demo-redjam.firebaseapp.com', projectId: 'demo-redjam', appId: 'demo' } : firebaseConfig;

export const app = initializeApp(config);
export const auth = getAuth(app);
// Local cache: the planner opens instantly from the device and works offline;
// Firestore only sends what changed.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
});

// Server functions (buying a plan, studio tools). Only loaded when used.
export const functions = getFunctions(app);

if (useEmu) {
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
export const isConfigured = useEmu || !String(firebaseConfig.apiKey).includes('REPLACE_ME');
