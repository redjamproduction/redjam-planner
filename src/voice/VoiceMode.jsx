import { useEffect, useMemo, useRef, useState } from 'react';
import { canListen, canSpeak, currentVoice, isIOS, listenOnce, needsTapToTalk, onVoicesReady, primeSpeech, setVoice, speak, speechTrouble, stopSpeaking } from '../lib/speech.js';
import { addImage, compressImage, loadImages, MAX_IMAGES } from '../lib/store.js';
import { createEngine } from './engine.js';
import { PLACES, SPOTS } from './guide.js';
import { usePeek } from './peek.js';

const SPEAK_KEY = 'rj-voice-speak';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default function VoiceMode({ api, onClose, intro, onNatural }) {
  const [msgs, setMsgs] = useState(() => (intro ? [{ id: 0, who: 'note', text: intro }] : []));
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
  const [tapMode, setTapMode] = useState(needsTapToTalk);
  const [settings, setSettings] = useState(false);
  const [voices, setVoices] = useState([]);
  const [voiceName, setVoiceName] = useState(() => currentVoice()?.name || '');
  const tapRef = useRef(tapMode);
  tapRef.current = tapMode;
  useEffect(() => onVoicesReady((list) => { setVoices(list); setVoiceName(currentVoice()?.name || ''); }), []);
  const [round, setRound] = useState(0);
  const [peek, setPeek] = usePeek();

  const resolver = useRef(null);
  const abort = useRef(null);
  const closed = useRef(false);
  const started = useRef(0);
  const silent = useRef(0);
  const warned = useRef(false);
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

  const listeningNow = useRef(false);
  const startListening = (fromTap = false) => {
    if (!canListen || blockedRef.current || !resolver.current || closed.current || listeningNow.current) return;
    listeningNow.current = true;
    stopSpeaking(); setSpeaking(false);
    abort.current?.abort();
    const ctrl = new AbortController(); abort.current = ctrl;
    setListening(true); setInterim('');
    listenOnce({ onInterim: setInterim, signal: ctrl.signal }).then((heard) => {
      listeningNow.current = false;
      if (ctrl.signal.aborted || closed.current) return;
      setListening(false); setInterim('');
      if (heard) { silent.current = 0; submit(heard); return; }
      silent.current += 1;
      if (silent.current < 2 && !tapRef.current) startListening(); // one quiet retry, then wait for a tap
    }).catch((err) => {
      listeningNow.current = false;
      setListening(false);
      const code = err?.code;
      if (!fromTap && ['not-allowed', 'service-not-allowed', 'start-failed'].includes(code)) {
        // This browser only listens after a tap: switch to tap-to-talk quietly.
        setTapMode(true); tapRef.current = true;
        return;
      }
      if (['not-allowed', 'service-not-allowed', 'audio-capture', 'unsupported', 'start-failed'].includes(code)) {
        setMicBlocked(true); blockedRef.current = true;
        push({
          who: 'note',
          text: code === 'audio-capture' ? 'No microphone found, so type your answers below.'
            : isIOS ? 'Safari couldn’t use the microphone. Tap “aA” in the address bar, then Website Settings, and set Microphone to Allow. Siri also needs to be on (Settings, Siri), because Safari uses it to understand speech. You can type below in the meantime, then tap the mic to try again.'
              : 'The microphone is blocked for this site. Allow it from the icon in the address bar and tap the mic again, or type your answers below.',
        });
      }
    });
  };

  const io = useMemo(() => ({
    async say(line) {
      if (closed.current || !line) return;
      push({ who: 'claude', text: line });
      if (readRef.current) {
        setSpeaking(true); await speak(line); setSpeaking(false);
        if (speechTrouble() && !warned.current) {
          warned.current = true;
          push({ who: 'note', text: isIOS ? 'I can’t play my voice right now. Check the volume is up and the switch on the side of your phone isn’t on silent, then tap the mic. Your questions will always show here too.' : 'I can’t play my voice right now. Check the volume is up, then tap the mic. Your questions will always show here too.' });
        }
      } else await sleep(350);
    },
    hear({ chips: c } = {}) {
      if (closed.current) return Promise.resolve('stop');
      setChips(c || []);
      setWaiting(true);
      return new Promise((resolve) => {
        resolver.current = resolve;
        silent.current = 0;
        if (!blockedRef.current && !tapRef.current) setTimeout(() => startListening(), 250);
        else if (blockedRef.current) setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 50);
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
      showHelp: (topic) => {
        const a = apiRef.current;
        if (topic.place && PLACES[topic.place]) a.goPlace?.(topic.place); else if (topic.place) a.goSection(topic.place);
        if (SPOTS[topic.spot]) a.spotlight?.(SPOTS[topic.spot]);
      },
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
    if (!next) { stopSpeaking(); setSpeaking(false); } else { warned.current = false; primeSpeech(); }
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
    <aside className={`voice${peek ? ' peek' : ''}`} role="dialog" aria-label="Voice planner">
      <header className="voice-head">
        <div>
          <p className="eyebrow">Voice planner</p>
          <p className="voice-ctx">{context?.section ? `${context.section}${context.part && context.part !== context.section ? ` · ${context.part}` : ''}` : 'Plan by talking'}</p>
        </div>
        <div className="voice-head-btns">
          {peek && <button type="button" className="link-btn peek-btn" onClick={() => setPeek(false)}>Show chat</button>}
          {canSpeak && <button type="button" className="link-btn" onClick={toggleRead} aria-pressed={readAloud} title="Read questions aloud">{readAloud ? 'Voice on' : 'Voice off'}</button>}
          {canSpeak && <button type="button" className="link-btn" onClick={() => setSettings(!settings)} aria-expanded={settings}>Settings</button>}
          <button type="button" className="icon-btn" onClick={close} aria-label="Close voice mode">×</button>
        </div>
      </header>
      {settings && (
        <div className="voice-settings">
          <label className="switch-row">
            <span>Read questions aloud</span>
            <label className="switch small"><input type="checkbox" checked={readAloud} onChange={toggleRead} /><span /></label>
          </label>
          {voices.length > 0 && (
            <label className="fld">
              <span className="lbl">Voice</span>
              <select className="in" value={voiceName} onChange={(e) => { setVoice(e.target.value); setVoiceName(e.target.value); }}>
                {voices.map((v) => <option key={v.name} value={v.name}>{v.label || v.name}</option>)}
              </select>
            </label>
          )}
          <button type="button" className="btn ghost small" onClick={() => { warned.current = false; primeSpeech(); speak('Hi! This is how I’ll read your questions.'); }}>Hear this voice</button>
          {onNatural && <button type="button" className="btn small" onClick={onNatural}>Try the natural Gemini voice</button>}
          <p className="muted small">
            {isIOS ? 'Can’t hear me? Turn the volume up and check your phone isn’t on silent. For an even softer voice, download Ava (Premium) in Settings, Accessibility, Spoken Content, Voices.'
              : 'Can’t hear me? Check your volume, then tap “Hear this voice”.'}
          </p>
        </div>
      )}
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
              type="button" className={`mic ${state} ${waiting && !listening && (tapMode || micBlocked) ? 'tap-me' : ''}`} disabled={!waiting}
              onClick={() => {
                if (micBlocked) setMicBlocked(false);
                blockedRef.current = false;
                if (listening) { abort.current?.abort(); listeningNow.current = false; setListening(false); return; }
                silent.current = 0;
                if (readRef.current) primeSpeech({ once: true }); // the first tap also unlocks speech for the next question
                startListening(true);
              }}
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
          {state === 'listening' ? 'Listening… I’ll stop when you pause' : state === 'speaking' ? 'Speaking… tap the mic to answer straight away' : waiting ? (canListen && !micBlocked ? (tapMode ? 'Tap the mic and answer, or type' : 'Tap the mic to talk, or type') : 'Type your answer and press enter') : ' '}
        </p>
        {!canListen && <p className="muted small">This browser can’t listen, so type your answers. Chrome, Edge and Safari support speaking.</p>}
      </div>
    </aside>
  );
}
