// The browser's own speech: free, no keys, nothing to install.
// Listening: Chrome/Edge/Safari (incl. iPhone). Speaking: every modern browser.
const Rec = typeof window !== 'undefined' ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
export const canListen = !!Rec;
export const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window;

let voice = null;
function pickVoice() {
  if (!canSpeak) return null;
  const all = window.speechSynthesis.getVoices();
  if (!all.length) return null;
  const lang = (navigator.language || 'en-US').slice(0, 2);
  const mine = all.filter((v) => v.lang?.toLowerCase().startsWith(lang));
  const pool = mine.length ? mine : all.filter((v) => v.lang?.startsWith('en'));
  // Prefer natural-sounding voices where the device has them.
  const rank = (v) => (/natural|neural|premium|enhanced/i.test(v.name) ? 0 : /samantha|ava|allison|google us english|aria|jenny|serena|karen|moira/i.test(v.name) ? 1 : v.localService ? 2 : 3);
  return pool.sort((a, b) => rank(a) - rank(b))[0] || all[0];
}
if (canSpeak) {
  voice = pickVoice();
  window.speechSynthesis.addEventListener?.('voiceschanged', () => { voice = pickVoice(); });
}

export function stopSpeaking() { if (canSpeak) window.speechSynthesis.cancel(); }

export function speak(text, { rate = 1.02 } = {}) {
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
    let final = ''; let settled = false;
    const finish = (fn, v) => { if (!settled) { settled = true; fn(v); } };
    r.onresult = (e) => {
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) final += res[0].transcript; else interim += res[0].transcript;
      }
      onInterim?.((final + interim).trim());
    };
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') finish(resolve, '');
      else finish(reject, { code: e.error });
    };
    r.onend = () => finish(resolve, final.trim());
    signal?.addEventListener('abort', () => { try { r.abort(); } catch { /* already stopped */ } finish(resolve, ''); });
    try { r.start(); } catch (err) { finish(reject, { code: 'start-failed', err }); }
  });
}
