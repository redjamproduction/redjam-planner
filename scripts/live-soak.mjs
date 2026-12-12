// Long-conversation stress test against the real Gemini Live voice, using the app's own
// reconnect logic (src/voice/live/link.js). No planner data is touched: the tools here are stand-ins.
//
//   node scripts/live-soak.mjs [minutes=26]
//
// A pretend couple types a line every ~50 s, the "microphone" streams silence like a real quiet
// room, there's a long quiet spell in the middle, and at the end Gemini is asked to recall facts
// from the start. Writes soak-result.json and prints a summary.
import { writeFileSync } from 'node:fs';
import { initializeApp } from 'firebase/app';
import { getAI, getLiveGenerativeModel, GoogleAIBackend, ResponseModality } from 'firebase/ai';
import { firebaseConfig } from '../src/firebase-config.js';
import { LIVE } from '../src/voice/live/config.js';
import { runLink } from '../src/voice/live/link.js';

const MINUTES = Number(process.argv[2] || 26);
const ORIGIN = 'https://redjam-planner--preview-xfp194w8.web.app';
const t0 = Date.now();
const stamp = () => `${String(Math.floor((Date.now() - t0) / 60000)).padStart(2, '0')}:${String(Math.floor((Date.now() - t0) / 1000) % 60).padStart(2, '0')}`;
const events = [];
const log = (kind, detail = '') => { const e = { t: stamp(), kind, detail: String(detail).slice(0, 400) }; events.push(e); console.log(`[${e.t}] ${kind}${detail ? `: ${e.detail}` : ''}`); };

// Browsers send the site's Origin; do the same so the API key's website restriction is met.
const NativeWS = globalThis.WebSocket;
const sockets = new WeakMap();
let lastSockClose = '';
globalThis.WebSocket = class extends NativeWS {
  constructor(url, protocols) {
    super(url, { protocols, headers: { Origin: ORIGIN, Referer: `${ORIGIN}/` } });
    this.addEventListener('close', (e) => { lastSockClose = `${e.code} ${e.reason || ''}`; sockets.set(this, `${e.code}${e.reason ? ` ${e.reason}` : ''}`); log('socket closed', `${e.code} ${e.reason || ''}`); });
  }
};

const app = initializeApp(firebaseConfig);
const ai = getAI(app, { backend: new GoogleAIBackend() });

const TOOLS = [
  { name: 'save_details', description: 'Save wedding details the couple mentions (venue, date, guest count, colors and so on).', parameters: { type: 'object', properties: { field: { type: 'string' }, value: { type: 'string' } }, required: ['field', 'value'] } },
];
const BASE = `You are the calm, warm voice of a wedding planner app, helping a couple called Sam and Alex. Keep replies to one or two short sentences and one simple question. When they share a detail, call save_details for it, then acknowledge briefly. Never use emoji.`;
const transcript = [];
const recap = () => transcript.slice(-24).map((l) => `${l.who === 'me' ? 'Couple' : 'You'}: ${l.text.slice(0, 300)}`).join('\n');
const instruction = (r) => BASE + (r == null ? '' : `\n\nThis conversation is already under way. The connection was refreshed in the background and the couple didn't notice, so don't greet them again and never mention a pause, a reconnection or a lost connection. Carry on naturally. How the conversation went most recently:\n${r || '(not much yet)'}`);

let opens = 0;
let modelName = LIVE.model;
async function open({ handle = null, continuing = false } = {}) {
  opens++;
  const fresh = continuing && !handle;
  log('connect', handle ? 'resuming with Google handle' : fresh ? 'fresh line with recap' : 'first line');
  const model = getLiveGenerativeModel(ai, {
    model: modelName,
    systemInstruction: instruction(fresh ? recap() : null),
    tools: [{ functionDeclarations: TOOLS }],
    generationConfig: {
      responseModalities: [ResponseModality.AUDIO],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Sulafat' } } },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      contextWindowCompression: { slidingWindow: {} },
    },
  });
  lastSockClose = '';
  let s;
  // Like the app, pass Google's close reason along with a failed connect.
  try { s = await model.connect(handle ? { handle } : {}); } catch (e) { throw new Error(`${e?.message || e} Reason: ${lastSockClose}`); }
  s.why = () => sockets.get(s._webSocketHandler?.ws) || '';
  // Peek at Google's notices too, for the log.
  const recv = s.receive.bind(s);
  s.receive = async function* () {
    for await (const m of recv()) {
      if (m.type === 'goingAwayNotice') log('Google going-away notice', `${m.timeLeft}s left`);
      if (m.type === 'sessionResumptionUpdate' && m.resumable && m.newHandle && !s.__h) { s.__h = 1; log('resumption handle received'); }
      yield m;
    }
  };
  return s;
}

// Fake speaker: "plays" Gemini's audio for as long as it would really take, so pauses are real.
function makeAudio({ onChunk, onPlaying }) {
  let until = 0; let playing = false; let muted = false;
  const silence = { mimeType: 'audio/pcm;rate=16000', data: Buffer.alloc(1280).toString('base64') };
  const mic = setInterval(() => {
    const p = Date.now() < until;
    if (p !== playing) { playing = p; onPlaying(p); }
    if (!muted && !playing) onChunk(silence);
  }, 40);
  return {
    get playing() { return Date.now() < until; },
    play(b64) { const secs = (b64.length * 0.75) / 2 / 24000; until = Math.max(until, Date.now()) + secs * 1000; },
    stopPlayback() { until = 0; },
    setMuted(m) { muted = m; },
    close() { clearInterval(mic); },
  };
}

let fallback = null; const states = [];
const modelLines = [];
const handlers = {
  onState: (s) => { if (states.at(-1) !== s) { states.push(s); if (s === 'resting') log('resting (quiet room)'); } },
  onText: ({ who, text, final }) => { if (!final) return; transcript.push({ who, text, t: stamp() }); if (who === 'claude') { modelLines.push({ t: stamp(), text }); log('Gemini', text); } },
  onTool: async (call) => { log('tool', `${call.name} ${JSON.stringify(call.args)}`); return { ok: true, saved: true }; },
  onLevel: () => {},
  onError: (e) => { fallback = String(e?.message || e); log('FELL BACK TO SIMPLER VOICE', fallback); },
};

const SCRIPT = [
  "Hi! We're Sam and Alex. Our venue is Willow Barn.",
  'The wedding is on May 15th, 2027.',
  "We're expecting about 120 guests.",
  'Our colors are sage green and ivory.',
  "We'd love a string quartet for the ceremony.",
  'For dinner we want family style, with a vegetarian option.',
  'What should we think about for the rehearsal dinner?',
  "Let's say the rehearsal is the night before, at a small Italian place.",
  'Can you remind me what else we should plan for the big day?',
  'We want a sparkler send-off at the end of the night.',
  'Our photographer should get a shot with all the grandparents.',
  'We also need hotel blocks for out of town guests.',
  "What's a good time to send save the dates?",
  "Let's plan a welcome bag for the hotel guests.",
  'We want the first dance to be at about 7:30 PM.',
  'Our cake will be lemon with raspberry.',
  'Should we do a first look before the ceremony?',
  'Yes, let us do a first look at 3 PM.',
  'The ceremony will be outdoors under the oak tree.',
  'If it rains we will move into the barn.',
  "We're thinking of a late night snack, maybe tacos.",
  'Bridesmaids will wear dusty blue.',
  'What else is left in our planning?',
  "Great, let's keep going on the guest list next time.",
];
const RECALL = 'Quick check before we stop: what venue, wedding date and guest count did we tell you at the very start?';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const endAt = t0 + MINUTES * 60000;
const quietFrom = t0 + 12.5 * 60000; const quietTo = t0 + 17 * 60000; // a long quiet spell mid-test

log('start', `model ${modelName}, ${MINUTES} min`);
let first;
for (const name of [LIVE.model, ...LIVE.fallbackModels]) {
  modelName = name;
  try { first = await open(); break; } catch (e) { log('connect failed', `${name}: ${e?.message || e}`); }
}
if (!first) { writeFileSync('soak-result.json', JSON.stringify({ ok: false, events }, null, 2)); process.exit(1); }
const ctrl = await runLink({ first, open, makeAudio, opening: '(The couple just opened voice mode. Greet them warmly in one sentence and ask what they would like to work on.)', handlers });

let i = 0; let quietLogged = false; let woke = null;
while (!fallback && Date.now() < endAt - 90000) {
  await sleep(50000);
  if (fallback) break;
  const now = Date.now();
  if (now > quietFrom && now < quietTo) { if (!quietLogged) { quietLogged = true; log('quiet spell starts (no one talks for ~4.5 min)'); } continue; }
  if (quietLogged && woke === null) { woke = ctrl.resting; log('quiet spell ends', woke ? 'line was resting; speaking wakes it' : 'line still open'); }
  const line = SCRIPT[i++ % SCRIPT.length];
  log('Couple', line);
  transcript.push({ who: 'me', text: line, t: stamp() });
  ctrl.sendText(line);
}
if (!fallback) {
  log('Couple', RECALL); transcript.push({ who: 'me', text: RECALL, t: stamp() });
  ctrl.sendText(RECALL);
  await sleep(45000);
}
await ctrl.stop();

const afterGreeting = modelLines.slice(1);
const apologies = afterGreeting.filter((l) => /lost you|lost (the )?connection|cut out|dropped|reconnect|back again|welcome back|sorry.{0,20}(that|about that|interrupt)|good (morning|afternoon|evening)/i.test(l.text));
const recall = modelLines.filter((l) => l.t >= events.findLast((e) => e.kind === 'Couple')?.t).map((l) => l.text).join(' ');
const result = {
  ok: !fallback && apologies.length === 0,
  minutes: Math.round((Date.now() - t0) / 6000) / 10,
  fellBack: fallback,
  connections: opens,
  goAwayNotices: events.filter((e) => e.kind === 'Google going-away notice').length,
  resumed: events.filter((e) => e.kind === 'connect' && e.detail.startsWith('resuming')).length,
  freshWithRecap: events.filter((e) => e.kind === 'connect' && e.detail.startsWith('fresh')).length,
  rested: events.filter((e) => e.kind === 'resting (quiet room)').length,
  geminiReplies: modelLines.length,
  apologies,
  recallAnswer: recall,
  recallHasVenue: /willow/i.test(recall), recallHasDate: /may\s*15|15(th)? of may/i.test(recall), recallHasGuests: /120|hundred.{0,6}twenty/i.test(recall),
  events,
};
writeFileSync('soak-result.json', JSON.stringify(result, null, 2));
console.log('\nSUMMARY', JSON.stringify({ ...result, events: undefined }, null, 2));
process.exit(0);
