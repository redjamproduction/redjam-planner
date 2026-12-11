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
const isAndroid = typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);
const isMobile = isIOS || isAndroid;
let voice = null;
const lang2 = () => (navigator.language || 'en-US').slice(0, 2).toLowerCase();

// A short, hand-picked list of the calmest, most natural voices on each platform,
// best first. Only the ones this device has are offered.
const PREFERRED = [
  // Edge (free online neural voices)
  'Microsoft Ava Online (Natural)', 'Microsoft Emma Online (Natural)', 'Microsoft Jenny Online (Natural)',
  'Microsoft Aria Online (Natural)', 'Microsoft Andrew Online (Natural)', 'Microsoft Sonia Online (Natural)', 'Microsoft Guy Online (Natural)',
  // Apple (iPhone, iPad, Mac): downloaded Premium/Enhanced voices first
  'Ava (Premium)', 'Zoe (Premium)', 'Ava (Enhanced)', 'Zoe (Enhanced)', 'Samantha (Enhanced)', 'Evan (Enhanced)', 'Nathan (Enhanced)',
  'Serena (Premium)', 'Serena (Enhanced)', 'Allison (Enhanced)', 'Susan (Enhanced)',
  'Samantha', 'Ava', 'Karen', 'Moira', 'Serena', 'Daniel', 'Tessa',
  // Chrome on a computer
  'Google US English', 'Google UK English Female', 'Google UK English Male',
];
const MAX_VOICES = 6;
const BAD = /compact|eloquence|espeak|albert|bad news|bells|boing|bubbles|cellos|wobble|zarvox|trinoids|whisper|organ|jester|superstar|grandma|grandpa|rocko|shelley|flo\b|reed|sandy|eddy|fred|junior|ralph|kathy|good news|hysterical|deranged|pipe/i;
const accent = (lang = '') => ({ 'en-us': 'American', 'en-gb': 'British', 'en-au': 'Australian', 'en-ie': 'Irish', 'en-za': 'South African', 'en-in': 'Indian', 'en-ca': 'Canadian', 'en-nz': 'New Zealand' }[lang.toLowerCase().replace('_', '-')] || '');

/** Up to six natural voices, best first. Each has .label for the chooser. */
export function listVoices() {
  if (!canSpeak) return [];
  const all = window.speechSynthesis.getVoices();
  const mine = all.filter((v) => v.lang?.toLowerCase().startsWith(lang2()) && !BAD.test(v.name));
  const pool = mine.length ? mine : all.filter((v) => v.lang?.toLowerCase().startsWith('en') && !BAD.test(v.name));
  const picked = [];
  for (const name of PREFERRED) {
    const v = pool.find((x) => x.name === name || x.name.startsWith(`${name} `) || x.name === `${name} (English (United States))`);
    if (v && !picked.includes(v)) picked.push(v);
    if (picked.length >= MAX_VOICES) break;
  }
  // Not enough named favourites on this device (Android, Linux…): fill from the rest, one per name.
  if (picked.length < 3) {
    const rest = pool.filter((v) => !picked.includes(v)).sort((a, b) => (b.localService === false) - (a.localService === false) || (b.default - a.default));
    for (const v of rest) { if (picked.length >= Math.min(MAX_VOICES, 5)) break; picked.push(v); }
  }
  let n = 0;
  return picked.map((v) => {
    let label = v.name.replace(/^Microsoft |^Google /, '').replace(/ Online \(Natural\)| - English.*$| \(English.*\)$/g, '');
    if (/^(en|english)[-_ ]/i.test(label) || /^[a-z]{2}-[a-z]{2}-x-/i.test(v.name) || label.length > 28) label = `Voice ${++n}`;
    const best = /\((premium|enhanced)\)|natural/i.test(v.name);
    label = label.replace(/ \((premium|enhanced)\)/i, '');
    const acc = accent(v.lang);
    const bits = [acc && !/UK|US/.test(label) ? acc : '', best ? 'extra natural' : ''].filter(Boolean).join(', ');
    return Object.assign(v, { label: bits ? `${label} · ${bits}` : label });
  });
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
  // Some browsers load voices late and never say so: look again shortly.
  const t1 = setTimeout(h, 600); const t2 = setTimeout(h, 2000);
  return () => { clearTimeout(t1); clearTimeout(t2); window.speechSynthesis.removeEventListener?.('voiceschanged', h); };
}
if (canSpeak) {
  voice = pickVoice();
  window.speechSynthesis.addEventListener?.('voiceschanged', () => { voice = pickVoice(); });
}

// iPhone: route speech to the speaker even when the ring/silent switch is on.
function audioSession(type) {
  try { if (navigator.audioSession && navigator.audioSession.type !== type) navigator.audioSession.type = type; } catch { /* not supported */ }
}
// A tiny silent sound played inside a tap wakes up audio on phones.
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
let unlockAudio = null;

/** Call inside a tap: phones only allow speech that starts from one. */
let primed = false;
export function primeSpeech({ once = false } = {}) {
  if (!canSpeak || (once && primed)) return;
  primed = true; lastFail = 0;
  audioSession('playback');
  try {
    unlockAudio = unlockAudio || new Audio(SILENT_WAV);
    unlockAudio.playsInline = true;
    unlockAudio.play()?.catch?.(() => {});
  } catch { /* no audio element */ }
  try {
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) synth.cancel();
    const u = new SpeechSynthesisUtterance('.');
    u.volume = 0; u.rate = 2;
    if (voice) u.voice = voice;
    keep.add(u); u.onend = u.onerror = () => keep.delete(u);
    synth.speak(u);
    synth.resume?.();
  } catch { /* nothing to unlock */ }
}

// Chrome forgets utterances that aren't referenced and then never speaks or never ends them.
const keep = new Set();
let keepAlive = null;
let lastFail = 0;
/** Set by speak(): true when the browser refused to make a sound. */
export const speechTrouble = () => Date.now() - lastFail < 60000;

export function stopSpeaking() {
  if (!canSpeak) return;
  stopped = true;
  clearInterval(keepAlive);
  window.speechSynthesis.cancel();
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function speakOnce(text, rate) {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || navigator.language || 'en-US';
    u.rate = rate;
    keep.add(u);
    let started = false; let done = false;
    const end = (ok) => {
      if (done) return; done = true;
      clearTimeout(startGuard); clearTimeout(guard); clearInterval(keepAlive); keep.delete(u);
      resolve(ok);
    };
    u.onstart = () => { started = true; };
    u.onend = () => end(true);
    u.onerror = (e) => end(e.error === 'interrupted' || e.error === 'canceled' ? true : started);
    // If nothing starts within a few seconds the browser has stalled: give up and retry.
    const startGuard = setTimeout(() => { if (!started && !synth.speaking) end(false); }, 3500);
    // Some browsers never fire onend; don't hang the conversation.
    const guard = setTimeout(() => end(started || synth.speaking), 4000 + text.length * 110);
    synth.speak(u);
    synth.resume?.();
    // Chrome on a computer cuts out after about 15 seconds of speech: a pause/resume nudge keeps it going.
    // (On phones, pausing stops the voice, so leave them alone.)
    clearInterval(keepAlive);
    if (!isMobile) keepAlive = setInterval(() => { if (synth.speaking && !synth.paused) { synth.pause(); synth.resume(); } }, 9000);
  });
}

// Split long lines into sentences so no single utterance is long enough to stall.
const chunks = (text) => (text.match(/[^.!?]+[.!?]+["”’)]*\s*|[^.!?]+$/g) || [text]).map((x) => x.trim()).filter(Boolean)
  .reduce((acc, c) => { const last = acc[acc.length - 1]; if (last && last.length + c.length < 160) acc[acc.length - 1] = `${last} ${c}`; else acc.push(c); return acc; }, []);

export async function speak(text, { rate = 1 } = {}) {
  // Once this device has refused to speak, show the words without waiting (a tap on Voice on or Hear this voice tries again).
  if (!canSpeak || !text || speechTrouble()) return;
  const synth = window.speechSynthesis;
  stopped = false;
  audioSession('playback');
  // Cancelling and speaking in the same moment makes Chrome drop the new line: give it a beat.
  if (synth.speaking || synth.pending || synth.paused) { synth.cancel(); await wait(120); }
  // Right after listening, phones need a moment to switch the speaker back on.
  if (isMobile && Date.now() - lastListen < 900) await wait(900 - (Date.now() - lastListen));
  for (const part of chunks(text.replace(/[*_#]/g, ''))) {
    let ok = await speakOnce(part, rate);
    if (!ok) {
      // Stalled: reset the speech engine once and try again.
      synth.cancel(); await wait(250);
      ok = await speakOnce(part, rate);
      if (!ok) { lastFail = Date.now(); return; }
    }
    if (stopped) { stopped = false; return; }
  }
  lastFail = 0;
}
let stopped = false;
let lastListen = 0;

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
    audioSession('play-and-record');
    lastListen = Date.now();
    const mark = () => { lastListen = Date.now(); };
    r.addEventListener?.('end', mark);
    try { r.start(); } catch (err) { finish(reject, { code: 'start-failed', err }); }
  });
}
