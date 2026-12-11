// The browser's own speech: free, no keys, nothing to install.
// Listening: Chrome/Edge/Safari (incl. iPhone). Speaking: every modern browser.
const Rec = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
export const canListen = !!Rec;
export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

// Safari (iPhone, iPad and Mac) only lets listening start from a tap.
export const isSafari = typeof navigator !== 'undefined' && /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent);
export const isIOS = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
export const needsTapToTalk = isSafari || isIOS;

const VOICE_KEY = 'rj-voice-name';
let voice = null;
const lang2 = () => (navigator.language || 'en-US').slice(0, 2).toLowerCase();
// Higher is better: neural/natural voices first, then well-known good defaults.
const voiceRank = (v) => {
  const n = v.name;
  if (/natural|neural|premium|enhanced|siri/i.test(n)) return 0;
  if (/google (us|uk) english|google english|samantha|ava|allison|aria|jenny|guy|serena|karen|moira|daniel|tessa|zoe|evan|nathan|noelle|joelle/i.test(n)) return 1;
  if (/google/i.test(n)) return 2;
  if (/compact|eloquence|espeak|albert|bad news|bells|boing|bubbles|cellos|wobble|zarvox|trinoids|whisper|organ|jester|superstar|grandma|grandpa|rocko|shelley|flo|reed|sandy/i.test(n)) return 9;
  return v.localService ? 4 : 3;
};
export function listVoices() {
  if (!canSpeak) return [];
  const all = window.speechSynthesis.getVoices();
  const mine = all.filter((v) => v.lang?.toLowerCase().startsWith(lang2()));
  const pool = mine.length ? mine : all.filter((v) => v.lang?.toLowerCase().startsWith('en'));
  return [...pool].sort((a, b) => voiceRank(a) - voiceRank(b) || a.name.localeCompare(b.name));
}
function pickVoice() {
  const list = listVoices();
  if (!list.length) return null;
  const saved = localStorage.getItem(VOICE_KEY);
  return list.find((v) => v.name === saved) || list[0];
}
export const currentVoice = () => voice;
export function setVoice(name) { localStorage.setItem(VOICE_KEY, name); voice = pickVoice(); }
export function onVoicesReady(cb) {
  if (!canSpeak) return () => {};
  const h = () => { voice = pickVoice(); cb(listVoices()); };
  window.speechSynthesis.addEventListener?.('voiceschanged', h);
  if (window.speechSynthesis.getVoices().length) h();
  return () => window.speechSynthesis.removeEventListener?.('voiceschanged', h);
}
if (canSpeak) {
  voice = pickVoice();
  window.speechSynthesis.addEventListener?.('voiceschanged', () => { voice = pickVoice(); });
}

/** Call inside a tap: browsers (iPhone especially) only allow speech that starts from one. */
export function primeSpeech() {
  if (!canSpeak) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    window.speechSynthesis.speak(u);
    window.speechSynthesis.resume?.();
  } catch { /* nothing to unlock */ }
}

export function stopSpeaking() { if (canSpeak) window.speechSynthesis.cancel(); }

export function speak(text, { rate = 1 } = {}) {
  return new Promise((resolve) => {
    if (!canSpeak || !text) { resolve(); return; }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/[*_#]/g, ''));
    if (voice) u.voice = voice;
    u.lang = voice?.lang || navigator.language || 'en-US';
    u.rate = rate;
    let done = false;
    const end = () => { if (!done) { done = true; clearTimeout(guard); resolve(); } };
    u.onend = end; u.onerror = end;
    // Some browsers never fire onend; don't hang the conversation.
    const guard = setTimeout(end, 1500 + text.length * 90);
    window.speechSynthesis.speak(u);
    // Chrome can stall long utterances; a nudge keeps it going.
    window.speechSynthesis.resume?.();
  });
}

/**
 * Listen once. onInterim(text) gets live partial words.
 * Resolves with the final text ('' if nothing was heard). Rejects with
 * { code: 'not-allowed' | 'unsupported' | ... } when listening isn't possible.
 */
export function listenOnce({ onInterim, signal } = {}) {
  return new Promise((resolve, reject) => {
    if (!Rec) { reject({ code: 'unsupported' }); return; }
    const r = new Rec();
    r.lang = navigator.language || 'en-US';
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    let final = ''; let latest = ''; let settled = false;
    const finish = (fn, v) => { if (!settled) { settled = true; fn(v); } };
    r.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) final += res[0].transcript; else interim += res[0].transcript;
      }
      latest = (final + interim).trim();
      onInterim?.(latest);
    };
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') finish(resolve, (final || latest).trim());
      else finish(reject, { code: e.error });
    };
    // Safari often never marks words as final, so fall back to the latest words heard.
    r.onend = () => finish(resolve, (final || latest).trim());
    signal?.addEventListener('abort', () => { try { r.abort(); } catch { /* already stopped */ } finish(resolve, ''); });
    // Safari can keep listening long after someone stops talking: stop 1.6s after the last word.
    let idle = null;
    const prev = r.onresult;
    r.onresult = (e) => { prev(e); clearTimeout(idle); idle = setTimeout(() => { try { r.stop(); } catch { /* done */ } }, 1600); };
    try { r.start(); } catch (err) { finish(reject, { code: 'start-failed', err }); }
  });
}
