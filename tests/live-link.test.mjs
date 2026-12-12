// Run with: npm test. Checks the Gemini voice stays connected across Google's time limits, using stand-in connections.
import { runLink, CARRY_ON } from '../src/voice/live/link.js';
import assert from 'node:assert/strict';
globalThis.console.warn = () => {};
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));
let clock = 0; const now = () => clock;

function fakeSession(id, log) {
  const q = []; let wake = null; let closed = false;
  const s = {
    id, sent: [], audio: [], fn: [], whyText: '',
    push(m) { q.push(m); wake?.(); },
    end(why = '') { s.whyText = why; closed = true; wake?.(); },
    async *receive() { while (true) { if (q.length) { yield q.shift(); continue; } if (closed) return; await new Promise((r) => { wake = r; }); wake = null; } },
    async send(t) { if (closed) throw new Error('closed'); s.sent.push(t); },
    async sendAudioRealtime(c) { if (closed) throw new Error('closed'); s.audio.push(c); },
    async sendFunctionResponses(r) { s.fn.push(r); },
    async close() { closed = true; wake?.(); log.push(`close ${id}`); },
    why: () => s.whyText,
  };
  return s;
}

async function setup({ openImpl } = {}) {
  const log = []; const sessions = []; const states = []; const texts = [];
  let n = 0;
  const first = fakeSession(n++, log); sessions.push(first);
  const opens = [];
  const open = async (o) => { opens.push(o); if (openImpl) { const r = await openImpl(o, opens.length); if (r === 'fail') throw new Error('network blip'); if (r instanceof Error) throw r; } const s = fakeSession(n++, log); sessions.push(s); return s; };
  let cb; const audio = { playing: false, play() {}, stopPlayback() {}, setMuted(m) { audio.muted = m; }, close() { audio.closed = true; } };
  const errors = [];
  const ctrl = await runLink({ first, open, opening: 'hi', now, wait: () => tick(1),
    makeAudio: (c) => { cb = c; return audio; },
    handlers: { onState: (s) => states.push(s), onText: (x) => texts.push(x), onTool: async () => ({ ok: true }), onLevel: () => {}, onError: (e, o) => errors.push([e.message, o]) } });
  return { texts, ctrl, sessions, opens, states, errors, log, mic: (c) => cb.onChunk(c), level: (l) => cb.onLevel(l), audio };
}

// 1. goAway at a quiet moment hands over with the latest handle, no greeting, no apology.
{
  clock = 100000;
  const t = await setup();
  const [s0] = t.sessions;
  assert.deepEqual(s0.sent, ['hi']);
  s0.push({ type: 'sessionResumptionUpdate', resumable: true, newHandle: 'h1' });
  s0.push({ type: 'serverContent', outputTranscription: { text: 'Hello' } });
  s0.push({ type: 'serverContent', turnComplete: true });
  s0.push({ type: 'sessionResumptionUpdate', resumable: true, newHandle: 'h2' });
  await tick();
  s0.push({ type: 'goingAwayNotice', timeLeft: 60 });
  await tick(20);
  assert.equal(t.opens.length, 1);
  assert.equal(t.opens[0].handle, 'h2');
  const s1 = t.sessions[1];
  assert.deepEqual(s1.sent, [], 'nothing said on a quiet handover');
  t.mic('a1'); assert.deepEqual(s1.audio, ['a1']);
  assert.equal(t.errors.length, 0);
  // Old line closing afterwards doesn't trigger anything.
  s0.end(); await tick();
  assert.equal(t.opens.length, 1);
  console.log('ok 1 quiet handover with handle');

  // 2. goAway while they're mid-sentence waits for the pause.
  s1.push({ type: 'serverContent', inputTranscription: { text: 'We want' } });
  await tick();
  s1.push({ type: 'goingAwayNotice', timeLeft: 60 });
  await tick(30);
  assert.equal(t.opens.length, 1, 'waits while they talk');
  s1.push({ type: 'serverContent', outputTranscription: { text: 'Lovely' } });
  s1.push({ type: 'serverContent', turnComplete: true });
  clock += 2000;
  await tick(300);
  assert.equal(t.opens.length, 2, 'hands over after the pause');
  console.log('ok 2 waits for a natural pause');

  // 3. Unexpected drop mid-reply: reconnects (no handle -> fresh with recap) and nudges to carry on.
  const s2 = t.sessions[2];
  clock += 20000;
  s2.push({ type: 'serverContent', inputTranscription: { text: 'How about May' } });
  await tick();
  t.mic('held1');
  s2.end('1011 Internal error'); await tick(20);
  assert.equal(t.opens.length, 3);
  assert.equal(t.opens[2].handle, 'h2', 'still uses last handle');
  const s3 = t.sessions[3];
  assert.deepEqual(s3.sent, [CARRY_ON]);
  console.log('ok 3 surprise drop mid-reply reconnects and carries on');

  // 4. Many handovers: unlimited.
  let s = s3;
  for (let i = 0; i < 12; i++) {
    clock += 600000;
    s.push({ type: 'goingAwayNotice', timeLeft: 60 }); await tick(20);
    s = t.sessions[t.sessions.length - 1];
  }
  assert.equal(t.opens.length, 15); assert.equal(t.errors.length, 0);
  console.log('ok 4 twelve more handovers, no fallback');

  // 5. Quiet room: first quiet drop reconnects, second rests, speaking wakes it with held audio.
  clock += 200000; s.end('1000 idle'); await tick(20);
  assert.equal(t.opens.length, 16);
  s = t.sessions.at(-1); clock += 200000; s.end(''); await tick(20);
  assert.equal(t.opens.length, 16, 'rests instead of reconnecting');
  assert.equal(t.states.at(-1), 'resting');
  for (let i = 0; i < 40; i++) t.mic('quiet' + i);
  t.level(0.001); t.level(0.05); t.level(0.05); assert.equal(t.opens.length, 16);
  t.mic('first-word');
  t.level(0.05); await tick(20);
  assert.equal(t.opens.length, 17, 'wakes on speech');
  s = t.sessions.at(-1);
  assert.equal(s.audio.length, 25, 'only the last second is sent');
  assert.equal(s.audio.at(-1), 'first-word');
  assert.deepEqual(s.sent, [], 'no apology on waking');
  console.log('ok 5 rests when quiet, wakes on speech, keeps first words');

  // 6. Typing while resting wakes and sends the text.
  clock += 200000; s.end(''); await tick(20);
  assert.equal(t.states.at(-1), 'resting');
  t.ctrl.sendText('Add Aunt May'); await tick(20);
  s = t.sessions.at(-1);
  assert.deepEqual(s.sent, ['Add Aunt May']);
  console.log('ok 6 typing wakes it');

  // 7. Muted drop rests; unmute wakes.
  t.ctrl.mute(true); clock += 200000; s.end(''); await tick(20);
  const before = t.opens.length; assert.equal(t.states.at(-1), 'resting');
  t.level(0.2); t.level(0.2); t.level(0.2); await tick(10); assert.equal(t.opens.length, before, 'muted: no wake on sound');
  t.ctrl.mute(false); await tick(20); assert.equal(t.opens.length, before + 1);
  console.log('ok 7 muted rests, unmute wakes');

  // 8. Quota close falls back.
  s = t.sessions.at(-1); clock += 100000; s.end('1011 RESOURCE_EXHAUSTED quota'); await tick(20);
  assert.equal(t.errors.length, 1); assert.equal(t.errors[0][1].fatal, true);
  console.log('ok 8 quota falls back');
  await t.ctrl.stop();
}

// 9. Expired handle falls back to a fresh line with recap; network blips retry.
{
  clock = 0;
  const t = await setup({ openImpl: (o, i) => (o.handle ? new Error('session not resumable, handle expired') : i < 4 ? 'fail' : null) });
  const [s0] = t.sessions;
  s0.push({ type: 'sessionResumptionUpdate', resumable: true, newHandle: 'old' });
  await tick(); clock = 60000;
  s0.end(''); await tick(50);
  assert.equal(t.errors.length, 0, JSON.stringify(t.errors));
  assert.equal(t.opens[0].handle, 'old');
  assert.equal(t.opens.at(-1).handle, null);
  assert.equal(t.opens.at(-1).continuing, true);
  assert.equal(t.sessions.length, 2);
  console.log('ok 9 expired handle -> fresh with recap after retries');
  await t.ctrl.stop();
}

// 10. A line that dies instantly over and over gives up.
{
  clock = 0;
  const t = await setup();
  for (let i = 0; i < 6; i++) { const s = t.sessions.at(-1); s.push({ type: 'serverContent', inputTranscription: { text: 'hi' } }); await tick(); s.end('1006'); await tick(20); clock += 1000; }
  assert.equal(t.errors.length, 1);
  console.log('ok 10 keeps-dropping falls back');
  await t.ctrl.stop();
}

// 11. Voice change restarts fresh with a nudge.
{
  clock = 0;
  const t = await setup();
  t.sessions[0].push({ type: 'sessionResumptionUpdate', resumable: true, newHandle: 'h' }); await tick();
  await t.ctrl.restart('new voice'); await tick();
  assert.equal(t.opens[0].handle, null);
  assert.deepEqual(t.sessions[1].sent, ['new voice']);
  console.log('ok 11 voice change');
  await t.ctrl.stop();
}
// 12. Google refuses a resume right after a cut-off ("already connected"): go fresh at once.
{
  clock = 0;
  const t = await setup({ openImpl: (o) => (o.handle ? new Error('Handshake failed. Reason: 1008 BidiGenerateContent session is already connected to an existing client') : null) });
  t.sessions[0].push({ type: 'sessionResumptionUpdate', resumable: true, newHandle: 'h' }); await tick();
  clock = 60000; t.sessions[0].end('1006'); await tick(50);
  assert.deepEqual(t.opens.map((o) => o.handle), ['h', null]);
  assert.equal(t.errors.length, 0);
  console.log('ok 12 refused resume -> fresh line straight away');
  await t.ctrl.stop();
}

// 12b. A slow resume is abandoned after a moment; the late line is closed.
{
  clock = 0;
  const t = await setup({ openImpl: (o) => (o.handle ? new Promise((r) => setTimeout(r, 2700)) : null) });
  t.sessions[0].push({ type: 'sessionResumptionUpdate', resumable: true, newHandle: 'h' }); await tick();
  clock = 60000; t.sessions[0].end('1006');
  await tick(2600);
  assert.deepEqual(t.opens.map((o) => o.handle), ['h', null]);
  await tick(300);
  assert.ok(t.log.includes('close 2'), 'late resumed line closed: ' + t.log);
  assert.equal(t.errors.length, 0);
  console.log('ok 12b slow resume abandoned');
  await t.ctrl.stop();
}

// 13. Placeholder transcripts never reach the screen.
{
  clock = 0;
  const t = await setup();
  t.sessions[0].push({ type: 'serverContent', outputTranscription: { text: '<no speech detected>' } });
  t.sessions[0].push({ type: 'serverContent', turnComplete: true });
  await tick();
  assert.equal(t.texts.length, 0, JSON.stringify(t.texts));
  t.sessions[0].push({ type: 'serverContent', outputTranscription: { text: 'Hello there' } });
  t.sessions[0].push({ type: 'serverContent', turnComplete: true });
  await tick();
  assert.equal(t.texts.at(-1).text, 'Hello there');
  console.log('ok 13 placeholder transcript hidden');
  await t.ctrl.stop();
}
console.log('all passed');
