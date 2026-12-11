import { lazy, Suspense, useState } from 'react';
import GuidedVoice from './VoiceMode.jsx';
import { LIVE, liveResting, prefersGuided, setPrefersGuided, wakeLive } from './live/config.js';
import { unlockAudio } from './live/unlock.js';

const LiveVoice = lazy(() => import('./LiveVoice.jsx'));
const liveCapable = () => typeof window !== 'undefined' && 'AudioWorkletNode' in window && !!navigator.mediaDevices?.getUserMedia && typeof WebSocket !== 'undefined';
const useEmu = import.meta.env.VITE_USE_EMULATORS === 'true';

/** Natural Gemini voice when it's available; the simple built-in voice otherwise (or when chosen). */
export default function VoiceRoot({ api, onClose }) {
  const canLive = LIVE.enabled && liveCapable() && (!useEmu || (typeof window !== 'undefined' && window.__RJ_FAKE_LIVE));
  const [kind, setKind] = useState(() => (canLive && !liveResting() && !prefersGuided() ? 'live' : 'guided'));
  const [intro, setIntro] = useState('');
  if (kind === 'live') {
    return (
      <Suspense fallback={<aside className="voice live" aria-busy="true"><p className="voice-status muted small" style={{ padding: 24 }}>Connecting…</p></aside>}>
        <LiveVoice
          api={api}
          onClose={onClose}
          onFallback={(why, opts) => { if (opts?.prefer) setPrefersGuided(true); setIntro(why); setKind('guided'); }}
        />
      </Suspense>
    );
  }
  return (
    <GuidedVoice
      api={api}
      onClose={onClose}
      intro={intro}
      onNatural={canLive ? () => { unlockAudio(); wakeLive(); setPrefersGuided(false); setIntro(''); setKind('live'); } : null}
    />
  );
}
