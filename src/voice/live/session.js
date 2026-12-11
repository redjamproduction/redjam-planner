// One Gemini Live conversation: microphone in, natural voice out, planner tools in between.
// Loaded only when voice mode opens, so the rest of the app stays light.
import { getAI, getLiveGenerativeModel, GoogleAIBackend, ResponseModality } from 'firebase/ai';
import { app } from '../../lib/firebase.js';
import { LIVE, liveVoice } from './config.js';
import { openAudio } from './audio.js';
import { DECLARATIONS } from './tools.js';

let appCheckReady = null;
async function ensureAppCheck() {
  if (!LIVE.recaptchaSiteKey) return;
  if (!appCheckReady) {
    appCheckReady = import('firebase/app-check').then(({ initializeAppCheck, ReCaptchaEnterpriseProvider }) => {
      // For testing on this computer, set localStorage 'rj-appcheck-debug' to 'true' and register the token printed in the console.
      if (localStorage.getItem('rj-appcheck-debug') === 'true') self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
      try { initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(LIVE.recaptchaSiteKey), isTokenAutoRefreshEnabled: true }); } catch { /* already on */ }
    });
  }
  await appCheckReady;
}

/**
 * Start talking. Returns a controller. Calls:
 *  onState('connecting'|'listening'|'thinking'|'speaking'|'closed'), onText({who, text, final}),
 *  onTool(call) -> result (async), onLevel(level), onError(err, {fatal}).
 */
export async function startLive({ audioCtx, systemInstruction, opening, handlers }) {
  const { onState, onText, onTool, onLevel, onError } = handlers;
  onState('connecting');
  // A test hook: lets automated tests stand in for Gemini without a network.
  const fake = typeof window !== 'undefined' && window.__RJ_FAKE_LIVE;
  let session;
  if (fake) session = await fake.connect({ systemInstruction, tools: DECLARATIONS });
  else {
    await ensureAppCheck();
    const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
    watchCloses();
    let lastErr = null;
    for (const name of [LIVE.model, ...LIVE.fallbackModels]) {
      lastClose = '';
      try { session = await connectModel(ai, name, systemInstruction); lastErr = null; break; } catch (e) {
        // Google says why it closed the line; keep it, and try the next model only if this one isn't offered.
        lastErr = new Error(`${e?.message || e}${lastClose ? ` Reason: ${lastClose}` : ''}`);
        if (!/model|not found|not supported|unsupported|404/i.test(lastClose)) break;
      }
    }
    if (lastErr) throw lastErr;
  }
  return run(session, { audioCtx, opening, handlers, fake });
}

let lastClose = '';
let watching = false;
function watchCloses() {
  if (watching || typeof WebSocket === 'undefined') return;
  watching = true;
  const Native = window.WebSocket;
  window.WebSocket = class extends Native {
    constructor(...a) {
      super(...a);
      let first = true;
      this.addEventListener('message', async (e) => {
        if (!first) return; first = false;
        const text = typeof e.data === 'string' ? e.data : await e.data?.text?.().catch(() => '');
        if (text && !text.includes('setupComplete')) lastClose = `message ${String(text).slice(0, 300)}`;
      });
      this.addEventListener('close', (e) => { if (!lastClose && e.reason !== 'Handshake failure' && (e.reason || e.code !== 1000)) lastClose = `${e.code}${e.reason ? ` ${e.reason}` : ''}`; });
    }
  };
}

function connectModel(ai, modelName, systemInstruction) {
    const model = getLiveGenerativeModel(ai, {
      model: modelName,
      systemInstruction,
      tools: [{ functionDeclarations: DECLARATIONS }],
      generationConfig: {
        responseModalities: [ResponseModality.AUDIO],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: liveVoice() } } },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
      },
    });
    return model.connect();
}

async function run(session, { audioCtx, opening, handlers, fake }) {
  const { onState, onText, onTool, onLevel, onError } = handlers;
  let closed = false; let userTurn = ''; let modelTurn = ''; let dropAudio = false;
  const audio = fake?.audio ? fake.audio({ onPlaying }) : await openAudio(audioCtx, {
    onChunk: (chunk) => { if (!closed) session.sendAudioRealtime(chunk).catch(() => {}); },
    onLevel,
    onPlaying,
  });
  function onPlaying(p) { if (!closed) onState(p ? 'speaking' : 'listening'); }

  const flushUser = () => { if (userTurn.trim()) onText({ who: 'me', text: userTurn.trim(), final: true }); userTurn = ''; };
  const flushModel = () => { if (modelTurn.trim()) onText({ who: 'claude', text: modelTurn.trim(), final: true }); modelTurn = ''; };

  const loop = (async () => {
    try {
      for await (const msg of session.receive()) {
        if (closed) break;
        if (msg.type === 'serverContent') {
          if (msg.interrupted) { audio.stopPlayback(); flushModel(); }
          if (msg.inputTranscription?.text) {
            userTurn += msg.inputTranscription.text;
            onText({ who: 'me', text: userTurn.trim(), final: false });
            if (!audio.playing) onState('thinking');
          }
          if (msg.outputTranscription?.text) {
            if (userTurn) flushUser();
            modelTurn += msg.outputTranscription.text;
            onText({ who: 'claude', text: modelTurn.trim(), final: false });
          }
          const parts = msg.modelTurn?.parts || [];
          for (const part of parts) {
            if (part.inlineData?.mimeType?.startsWith('audio/') && !dropAudio) { if (userTurn) flushUser(); audio.play(part.inlineData.data); }
          }
          if (msg.turnComplete) { flushUser(); flushModel(); dropAudio = false; if (!audio.playing) onState('listening'); }
        } else if (msg.type === 'toolCall') {
          flushUser();
          const responses = [];
          for (const call of msg.functionCalls || []) {
            const response = await onTool(call);
            responses.push({ id: call.id, name: call.name, response: response || { ok: true } });
          }
          if (!closed) await session.sendFunctionResponses(responses);
        }
      }
      if (!closed) onError(new Error('closed'), { fatal: false, ended: true });
    } catch (e) {
      if (!closed) onError(e, { fatal: false, ended: true });
    }
  })();

  // Let Gemini speak first.
  await session.send(opening, true);
  onState('thinking');

  return {
    /** The couple tapped while the planner was talking: stop and listen. */
    interrupt() { audio.stopPlayback(); dropAudio = true; flushModel(); onState('listening'); },
    mute(m) { audio.setMuted(m); },
    /** Tell Gemini something that happened on screen (like an undo), without the couple saying it. */
    note(text) { if (!closed) session.send(text, true).catch(() => {}); },
    sendText(text) { if (!closed) { audio.stopPlayback(); session.send(text, true).catch(() => {}); } },
    async stop() {
      if (closed) return;
      closed = true;
      audio.close();
      try { await session.close(); } catch { /* already closed */ }
      await Promise.race([loop, new Promise((r) => setTimeout(r, 500))]);
      onState('closed');
    },
  };
}
