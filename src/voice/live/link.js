// Keeps one Gemini Live conversation going for as long as the couple wants to talk.
//
// Google ends every Live connection after about 10 minutes (with a "going away" notice about a
// minute before) and closes it after a couple of quiet minutes. This keeps the microphone and
// speaker open the whole time and quietly moves the conversation onto a fresh connection:
//  - On the notice, it waits for a natural pause (nobody talking, no reply under way), then
//    hands over using Google's session resumption handle, so Gemini remembers everything.
//  - If a connection drops without warning, it reconnects straight away, with the handle when
//    it has one, otherwise with a short recap of the conversation in the instructions.
//  - Microphone audio from the switch-over is held and sent on, so nothing they say is lost.
//  - When the line drops because the room has gone quiet (or the mic is paused), it rests, and
//    wakes the moment they speak, type or tap.
// It only gives up (and the app switches to the simpler voice) on real problems: quota, access,
// or a line that keeps failing.
// No Firebase imports here, so tests can drive it with stand-in connections.

const QUIET_MS = 1200; // a pause this long after they speak counts as a natural gap
const HOLD_MAX = 250; // mic chunks kept while switching (40 ms each, ~10 s)
const HOLD_RESTING = 25; // while resting, keep only the last second, so their first words survive
const WAKE_LEVEL = 0.02;
const RESUME_WAIT_MS = 2500; // how long a resume may take before starting fresh instead // mic level that counts as someone talking
const FATAL = /quota|exhaust|resource.?exhausted|\b429\b|rate.?limit|permission|denied|api.?key|app.?check|unauthori[sz]ed|forbidden|\b403\b|billing|\b404\b|not found|unsupported|invalid.?argument/i;

const errText = (e) => String(e?.message || e || '');
export const isFatal = (text) => FATAL.test(String(text || ''));

export const CARRY_ON = '(The connection was refreshed in the background; the couple did not notice. Carry on naturally from exactly where you were: finish your reply, or answer what they just said. Do not greet them again and never mention a pause, a reconnection or a lost connection.)';

/**
 * Run a conversation over a series of connections.
 *  first: an open session. open({ handle, continuing }) -> a new open session.
 *  makeAudio({ onChunk, onLevel, onPlaying }) -> audio controller (see audio.js).
 *  handlers: onState, onText, onTool, onLevel, onError(err, { fatal: true }).
 * A session has receive(), send(text, turnComplete), sendAudioRealtime(chunk),
 * sendFunctionResponses(list), close(), and optionally why() (Google's close reason).
 */
export async function runLink({ first, open, makeAudio, opening, handlers, now = () => Date.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const { onState, onText, onTool, onLevel, onError } = handlers;
  let session = null; let handle = null;
  let stopped = false; let muted = false; let resting = false; let switching = false;
  let userTurn = ''; let modelTurn = ''; let dropAudio = false;
  let modelBusy = false; let toolBusy = false; let awaitingReply = false;
  let lastSpeech = 0; let connectedAt = 0; let quietDrops = 0; let quickDrops = 0; let speechRun = 0;
  let handoverTimer = null; let queuedText = null;
  const held = [];

  const audio = await makeAudio({
    onChunk(chunk) {
      if (stopped) return;
      if (session && !switching) { send(() => session.sendAudioRealtime(chunk)); return; }
      held.push(chunk);
      while (held.length > (resting ? HOLD_RESTING : HOLD_MAX)) held.shift();
    },
    onLevel(l) {
      onLevel?.(l);
      if (!resting || muted || stopped) return;
      speechRun = l > WAKE_LEVEL ? speechRun + 1 : 0;
      if (speechRun >= 3) wake();
    },
    onPlaying(p) { if (!stopped && !resting) onState(p ? 'speaking' : 'listening'); },
  });

  function send(fn) { try { const r = fn(); if (r?.catch) r.catch(() => {}); } catch { /* line closing */ } }
  const heard = () => { lastSpeech = now(); quietDrops = 0; };
  const flushUser = () => { if (userTurn.trim()) onText({ who: 'me', text: userTurn.trim(), final: true }); userTurn = ''; };
  const flushModel = () => { if (modelTurn.trim()) onText({ who: 'claude', text: modelTurn.trim(), final: true }); modelTurn = ''; };
  const quiet = () => !modelBusy && !toolBusy && !audio.playing && !userTurn && now() - lastSpeech > QUIET_MS;

  async function listen(s) {
    let err = null;
    try {
      for await (const msg of s.receive()) {
        if (stopped || s !== session) return;
        await handle_(s, msg);
      }
    } catch (e) { err = e; }
    if (!stopped && s === session) dropped(s, err);
  }

  async function handle_(s, msg) {
    if (msg.type === 'serverContent') {
      // Google sometimes sends placeholders like "<no speech detected>" (seen after a resume): never show them.
      for (const k of ['inputTranscription', 'outputTranscription']) {
        if (msg[k]?.text) msg = { ...msg, [k]: { ...msg[k], text: msg[k].text.replace(/<[^<>]{1,40}>/g, '') } };
        if (msg[k] && !msg[k].text.trim() && !/\s/.test(msg[k].text)) msg = { ...msg, [k]: undefined };
      }
      if (msg.interrupted) { audio.stopPlayback(); flushModel(); modelBusy = false; }
      if (msg.inputTranscription?.text) {
        heard(); awaitingReply = true;
        userTurn += msg.inputTranscription.text;
        onText({ who: 'me', text: userTurn.trim(), final: false });
        if (!audio.playing) onState('thinking');
      }
      if (msg.outputTranscription?.text) {
        if (userTurn) flushUser();
        modelBusy = true; awaitingReply = false;
        modelTurn += msg.outputTranscription.text;
        onText({ who: 'claude', text: modelTurn.trim(), final: false });
      }
      for (const part of msg.modelTurn?.parts || []) {
        if (part.inlineData?.mimeType?.startsWith('audio/') && !dropAudio) {
          if (userTurn) flushUser();
          modelBusy = true; awaitingReply = false;
          audio.play(part.inlineData.data);
        }
      }
      if (msg.turnComplete) { flushUser(); flushModel(); dropAudio = false; modelBusy = false; if (!audio.playing) onState('listening'); }
    } else if (msg.type === 'toolCall') {
      flushUser(); toolBusy = true; awaitingReply = false;
      try {
        const responses = [];
        for (const call of msg.functionCalls || []) {
          const response = await onTool(call);
          responses.push({ id: call.id, name: call.name, response: response || { ok: true } });
        }
        // Answers belong to the line that asked; after a switch, the carry-on note covers it.
        if (!stopped && s === session) send(() => s.sendFunctionResponses(responses));
      } finally { toolBusy = false; modelBusy = true; }
    } else if (msg.type === 'sessionResumptionUpdate') {
      if (msg.resumable && msg.newHandle) handle = msg.newHandle;
    } else if (msg.type === 'goingAwayNotice') {
      planHandover(s, msg.timeLeft);
    }
  }

  // Google said this line will close soon: move over at the next natural pause.
  function planHandover(s, timeLeft) {
    clearTimeout(handoverTimer);
    const deadline = now() + Math.max(2, (Number(timeLeft) || 50) - 6) * 1000;
    const tick = () => {
      if (stopped || s !== session || switching) return;
      if (quiet() || now() >= deadline) reconnect();
      else handoverTimer = setTimeout(tick, 250);
    };
    tick();
  }

  function dropped(s, err) {
    const why = `${errText(err)} ${s.why?.() || ''}`;
    if (isFatal(why)) { fail(new Error(why.trim())); return; }
    quickDrops = now() - connectedAt < 8000 ? quickDrops + 1 : 0;
    if (quickDrops >= 4) { fail(new Error(`The connection keeps dropping. ${why}`.trim())); return; }
    session = null;
    // Quiet room or paused mic: rest until they're back, rather than holding a line open.
    const busy = toolBusy || modelBusy || awaitingReply || !!queuedText;
    if (!busy && (muted || quietDrops >= 1)) { rest(); return; }
    if (!busy) quietDrops++;
    reconnect();
  }

  function rest() {
    resting = true; speechRun = 0; held.length = 0;
    flushUser(); flushModel();
    onState('resting');
  }

  function wake() {
    if (!resting || stopped) return;
    // If the room stays quiet after this, rest again at the next drop.
    resting = false; speechRun = 0; quietDrops = 1;
    onState('listening');
    reconnect();
  }

  async function reconnect({ fresh = false, nudge = null } = {}) {
    if (switching || stopped) return;
    switching = true; clearTimeout(handoverTimer);
    const old = session; session = null;
    const midReply = modelBusy || toolBusy || awaitingReply;
    flushUser(); flushModel(); modelBusy = false; awaitingReply = false;
    if (old) send(() => old.close());
    let s = null; let delay = 800; let tries = 0; let last = null;
    while (!stopped && !s) {
      const h = fresh ? null : handle;
      try { s = await (h ? openQuick(h) : open({ handle: null, continuing: true })); } catch (e) {
        last = e;
        if (isFatal(errText(e))) { switching = false; fail(e); return; }
        // Google can refuse a resume (an expired handle, or "already connected" right after its
        // 10-minute cut-off, which it keeps saying for half a minute or more). Don't wait on it:
        // start a fresh line with a recap instead, which takes about a second.
        if (h) { handle = null; continue; }
        if (++tries >= 6) { switching = false; fail(last); return; }
        await wait(delay); delay = Math.min(delay * 2, 8000);
      }
    }
    if (stopped) { if (s) send(() => s.close()); switching = false; return; }
    session = s; switching = false; connectedAt = now();
    listen(s);
    while (held.length) { const c = held.shift(); send(() => s.sendAudioRealtime(c)); }
    const text = queuedText; queuedText = null;
    if (nudge) send(() => s.send(nudge, true));
    if (text) send(() => s.send(text, true));
    else if (!nudge && midReply) send(() => s.send(CARRY_ON, true));
    if (!audio.playing && !resting) onState(text || nudge || midReply ? 'thinking' : 'listening');
  }

  // A resume normally answers within a second; when Google is going to refuse it, it can take
  // six. Give it a moment, then move on (and close it if it turns up late).
  function openQuick(h) {
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => { done = true; reject(new Error('resume is slow')); }, RESUME_WAIT_MS);
      open({ handle: h, continuing: true }).then(
        (x) => { clearTimeout(timer); if (done) send(() => x.close()); else { done = true; resolve(x); } },
        (e) => { clearTimeout(timer); if (!done) { done = true; reject(e); } },
      );
    });
  }

  function fail(e) {
    if (stopped) return;
    console.warn('Gemini Live stopped', e);
    onError?.(e, { fatal: true });
  }

  // Start on the first line.
  session = first; connectedAt = now();
  listen(first);
  send(() => first.send(opening, true));
  onState('thinking');

  return {
    /** The couple tapped while the planner was talking: stop and listen. */
    interrupt() { audio.stopPlayback(); dropAudio = true; modelBusy = false; flushModel(); onState('listening'); },
    mute(m) { muted = m; audio.setMuted(m); if (!m) wake(); },
    /** Resting after a quiet spell: carry on now. */
    wake,
    get resting() { return resting; },
    /** Tell Gemini something that happened on screen (like an undo), without the couple saying it. */
    note(text) {
      if (stopped) return;
      if (session && !switching) send(() => session.send(text, true));
      else { queuedText = text; wake(); }
    },
    sendText(text) {
      if (stopped) return;
      heard(); audio.stopPlayback(); awaitingReply = true;
      if (session && !switching) send(() => session.send(text, true));
      else { queuedText = text; wake(); }
    },
    /** Start a new line with fresh settings (like a new voice), carrying the conversation over. */
    restart(nudge) { if (stopped) return; resting = false; return reconnect({ fresh: true, nudge }); },
    async stop() {
      if (stopped) return;
      stopped = true; clearTimeout(handoverTimer);
      audio.close();
      const s = session; session = null;
      if (s) { try { await s.close(); } catch { /* already closed */ } }
      onState('closed');
    },
  };
}
