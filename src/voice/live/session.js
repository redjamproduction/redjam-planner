// One Gemini Live conversation: microphone in, natural voice out, planner tools in between.
// Loaded only when voice mode opens, so the rest of the app stays light.
import { getAI, getLiveGenerativeModel, GoogleAIBackend, ResponseModality } from 'firebase/ai';
import { app } from '../../lib/firebase.js';
import { LIVE, liveVoice } from './config.js';
import { openAudio } from './audio.js';
import { DECLARATIONS } from './tools.js';
import { runLink } from './link.js';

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
 * Start talking. Returns a controller (see link.js). buildInstruction(recap) gives the system
 * instruction, with a recap of the conversation so far when a line has to start fresh. Calls:
 *  onState('connecting'|'listening'|'thinking'|'speaking'|'resting'|'closed'), onText({who, text, final}),
 *  onTool(call) -> result (async), onLevel(level), recap() -> text, onError(err, {fatal}).
 */
export async function startLive({ audioCtx, buildInstruction, opening, handlers }) {
  const { onState } = handlers;
  onState('connecting');
  // A test hook: lets automated tests stand in for Gemini without a network.
  const fake = typeof window !== 'undefined' && window.__RJ_FAKE_LIVE;
  let ai = null; let modelName = LIVE.model;
  const instructionFor = (handle, continuing) => buildInstruction(continuing && !handle ? (handlers.recap?.() || '') : null);
  // Every new line uses the voice chosen now, the planner as it is now and, when it can, Google's
  // resumption handle, so Gemini remembers the whole conversation.
  const open = async ({ handle = null, continuing = false } = {}) => {
    const systemInstruction = instructionFor(handle, continuing);
    if (fake) return fake.connect({ systemInstruction, tools: DECLARATIONS, resumption: handle ? { handle } : {} });
    lastClose = '';
    try { return withWhy(await connectModel(ai, modelName, systemInstruction, handle)); } catch (e) {
      throw new Error(`${e?.message || e}${lastClose ? ` Reason: ${lastClose}` : ''}`);
    }
  };

  let first;
  if (fake) first = await open();
  else {
    await ensureAppCheck();
    ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
    watchCloses();
    let lastErr = null;
    for (const name of [LIVE.model, ...LIVE.fallbackModels]) {
      modelName = name;
      try { first = await open(); lastErr = null; break; } catch (e) {
        // Google says why it closed the line; try the next model only if this one isn't offered.
        lastErr = e;
        if (!/model|not found|not supported|unsupported|404/i.test(lastClose)) break;
      }
    }
    if (lastErr) throw lastErr;
  }
  return runLink({
    first,
    open,
    opening,
    handlers,
    makeAudio: (cb) => (fake?.audio ? fake.audio(cb) : openAudio(audioCtx, cb)),
  });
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
        if (text && !text.includes('setupComplete')) { this.__rjWhy = `message ${String(text).slice(0, 300)}`; lastClose = this.__rjWhy; }
      });
      this.addEventListener('close', (e) => {
        if (this.__rjWhy || e.reason === 'Handshake failure' || (!e.reason && e.code === 1000)) return;
        this.__rjWhy = `${e.code}${e.reason ? ` ${e.reason}` : ''}`;
        if (!lastClose) lastClose = this.__rjWhy;
      });
    }
  };
}

/** Lets the link read why Google closed this particular line. */
function withWhy(session) {
  session.why = () => session._webSocketHandler?.ws?.__rjWhy || '';
  return session;
}

function connectModel(ai, modelName, systemInstruction, handle) {
  const model = getLiveGenerativeModel(ai, {
    model: modelName,
    systemInstruction,
    tools: [{ functionDeclarations: DECLARATIONS }],
    generationConfig: {
      responseModalities: [ResponseModality.AUDIO],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: liveVoice() } } },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      // Without this, Google caps an audio conversation at about 15 minutes. With it, the oldest
      // turns are trimmed as needed (the instructions are always kept), so it can run on and on.
      contextWindowCompression: { slidingWindow: {} },
    },
  });
  // An empty object switches on session resumption; a handle picks up a previous conversation.
  return model.connect(handle ? { handle } : {});
}
