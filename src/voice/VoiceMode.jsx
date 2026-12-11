import { useEffect, useMemo, useRef, useState } from 'react';
import { canListen, canSpeak, listenOnce, speak, stopSpeaking } from '../lib/speech.js';
import { addImage, compressImage, loadImages, MAX_IMAGES } from '../lib/store.js';
import { createEngine } from './engine.js';

const SPEAK_KEY = 'rj-voice-speak';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default function VoiceMode({ api, onClose }) {
  const [msgs, setMsgs] = useState([]);
  const [interim, setInterim] = useState('');
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [chips, setChips] = useState([]);
  const [action, setAction] = useState(null);
  const [context, setContext] = useState(null);
  const [text, setText] = useState('');
  const [micBlocked, setMicBlocked] = useState(!canListen);
  const [readAloud, setReadAloud] = useState(() => localStorage.getItem(SPEAK_KEY) !== 'off' && canSpeak);
  const [busy, setBusy] = useState('');
  const [finished, setFinished] = useState(false);
  const [round, setRound] = useState(0);

  const resolver = useRef(null);
  const abort = useRef(null);
  const closed = useRef(false);
  const started = useRef(0);
  const silent = useRef(0);
  const readRef = useRef(readAloud);
  const blockedRef = useRef(micBlocked);
  const apiRef = useRef(api);
  apiRef.current = api;
  readRef.current = readAloud;
  blockedRef.current = micBlocked;
  const endRef = useRef(null);
  const inputRef = useRef(null);
  const fileRef = useRef(null);

  const push = (m) => setMsgs((x) => [...x, { id: Math.random(), ...m }]);

  const submit = (raw) => {
    const value = String(raw || '').trim();
    if (!value || !resolver.current) return;
    abort.current?.abort();
    setListening(false); setInterim(''); setText(''); setWaiting(false);
    push({ who: 'me', text: value });
    const r = resolver.current; resolver.current = null;
    r(value);
  };

  const startListening = () => {
    if (!canListen || blockedRef.current || !resolver.current || closed.current) return;
    stopSpeaking(); setSpeaking(false);
    abort.current?.abort();
    const ctrl = new AbortController(); abort.current = ctrl;
    setListening(true); setInterim('');
    listenOnce({ onInterim: setInterim, signal: ctrl.signal }).then((heard) => {
      if (ctrl.signal.aborted || closed.current) return;
      setListening(false); setInterim('');
      if (heard) { silent.current = 0; submit(heard); return; }
      silent.current += 1;
      if (silent.current < 2) startListening(); // one quiet retry, then wait for a tap
    }).catch((err) => {
      setListening(false);
      if (['not-allowed', 'service-not-allowed', 'audio-capture', 'unsupported'].includes(err?.code)) {
        setMicBlocked(true);
        push({ who: 'note', text: err.code === 'audio-capture' ? 'No microphone found, so type your answers below.' : 'The microphone is blocked for this site. Type your answers below, or allow the microphone in your browser settings and tap the mic.' });
      }
    });
  };

  const io = useMemo(() => ({
    async say(line) {
      if (closed.current || !line) return;
      push({ who: 'claude', text: line });
      if (readRef.current) { setSpeaking(true); await speak(line); setSpeaking(false); } else await sleep(350);
    },
    hear({ chips: c } = {}) {
      if (closed.current) return Promise.resolve('stop');
      setChips(c || []);
      setWaiting(true);
      return new Promise((resolve) => {
        resolver.current = resolve;
        silent.current = 0;
        if (!blockedRef.current) startListening();
        else setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 50);
      });
    },
    setAction, setContext,
  }), []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { closed.current = false; return () => { closed.current = true; stopSpeaking(); abort.current?.abort(); }; }, []);
  useEffect(() => {
    if (started.current === round + 1) return;
    started.current = round + 1;
    setFinished(false);
    const engine = createEngine(io, {
      t: (s) => apiRef.current.t(s),
      getData: () => apiRef.current.getData(),
      update: (...a) => apiRef.current.update(...a),
      sections: () => apiRef.current.sections(),
      progressOf: (s) => apiRef.current.progressOf(s),
      goSection: (id) => apiRef.current.goSection(id),
      focusBlock: (...a) => apiRef.current.focusBlock?.(...a),
      celebrate: () => apiRef.current.celebrate?.(),
      get planner() { return apiRef.current.planner; },
      get timeline() { return apiRef.current.timeline; },
    });
    engine.run().catch((e) => { console.error(e); push({ who: 'note', text: 'Something went wrong. Close voice mode and try again.' }); }).finally(() => { setWaiting(false); setChips([]); if (!closed.current) setFinished(true); });
    return undefined;
  }, [io, round]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [msgs, interim]);

  const close = () => {
    closed.current = true;
    stopSpeaking(); abort.current?.abort();
    if (resolver.current) { const r = resolver.current; resolver.current = null; r('stop'); }
    onClose();
  };
  const toggleRead = () => {
    const next = !readAloud; setReadAloud(next);
    localStorage.setItem(SPEAK_KEY, next ? 'on' : 'off');
    if (!next) { stopSpeaking(); setSpeaking(false); }
  };

  const addPhotos = async (files) => {
    const list = [...files].filter((f) => f.type.startsWith('image/'));
    if (!list.length || !action?.board) return;
    let have = (await loadImages(api.pid))?.length || 0; let added = 0;
    for (const f of list) {
      if (have >= MAX_IMAGES) { push({ who: 'note', text: `You’ve reached ${MAX_IMAGES} photos across your boards.` }); break; }
      setBusy(`Adding photo ${added + 1} of ${list.length}…`);
      try { const img = await compressImage(f); await addImage(api.pid, { ...img, board: action.board, caption: '', tag: '' }); added++; have++; } catch (e) { push({ who: 'note', text: e.message }); }
    }
    setBusy('');
    if (added) push({ who: 'note', text: `Added ${added} photo${added === 1 ? '' : 's'} to your board. Say next when you’re ready.` });
  };

  const state = listening ? 'listening' : speaking ? 'speaking' : waiting ? 'waiting' : 'idle';
  return (
    <aside className="voice" role="dialog" aria-label="Voice planner">
      <header className="voice-head">
        <div>
          <p className="eyebrow">Voice planner</p>
          <p className="voice-ctx">{context?.section ? `${context.section}${context.part ? ` · ${context.part}` : ''}` : 'Plan by talking'}</p>
        </div>
        <div className="voice-head-btns">
          {canSpeak && <button type="button" className="link-btn" onClick={toggleRead} aria-pressed={readAloud}>{readAloud ? 'Voice on' : 'Voice off'}</button>}
          <button type="button" className="icon-btn" onClick={close} aria-label="Close voice mode">×</button>
        </div>
      </header>
      <div className="voice-log" aria-live="polite">
        {msgs.map((m) => <p key={m.id} className={`vmsg ${m.who}`}>{m.text}</p>)}
        {interim && <p className="vmsg me interim">{interim}</p>}
        {busy && <p className="vmsg note">{busy}</p>}
        <div ref={endRef} />
      </div>
      {action?.kind === 'photos' && (
        <div className="voice-action">
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>{action.label}</button>
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
        </div>
      )}
      <div className="voice-foot">
        {chips.length > 0 && waiting && (
          <div className="voice-chips">
            {chips.map((c) => <button type="button" key={c} onClick={() => submit(c)}>{c}</button>)}
            <button type="button" onClick={() => submit('skip')}>Skip</button>
            <button type="button" onClick={() => submit('repeat')}>Repeat</button>
          </div>
        )}
        {finished && (
          <div className="voice-again">
            <button type="button" className="btn" onClick={() => { setMsgs([]); setContext(null); setRound((r) => r + 1); }}>Start again</button>
            <button type="button" className="btn ghost" onClick={close}>Close</button>
          </div>
        )}
        {!finished && <div className="voice-input">
          {canListen && (
            <button
              type="button" className={`mic ${state}`} disabled={!waiting}
              onClick={() => { if (micBlocked) setMicBlocked(false); blockedRef.current = false; if (listening) { abort.current?.abort(); setListening(false); } else { silent.current = 0; startListening(); } }}
              aria-label={listening ? 'Stop listening' : 'Tap to talk'}
            >
              <span className="mic-dot" />
            </button>
          )}
          <form onSubmit={(e) => { e.preventDefault(); submit(text); }}>
            <input ref={inputRef} className="in" value={text} onChange={(e) => setText(e.target.value)} placeholder={!waiting ? '…' : listening ? 'Listening… or type here' : 'Type your answer'} aria-label="Your answer" disabled={!waiting} />
          </form>
        </div>}
        <p className="voice-status muted small">
          {state === 'listening' ? 'Listening…' : state === 'speaking' ? 'Speaking… tap the mic to answer straight away' : waiting ? (canListen && !micBlocked ? 'Tap the mic to talk, or type' : 'Type your answer and press enter') : ' '}
        </p>
        {!canListen && <p className="muted small">This browser can’t listen, so type your answers. Chrome, Edge and Safari support speaking.</p>}
      </div>
    </aside>
  );
}
