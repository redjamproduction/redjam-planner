import { useEffect, useRef, useState } from 'react';
import { createTools } from './live/tools.js';
import { LIVE_VOICES, liveVoice, restLive, setLiveVoice } from './live/config.js';
import { sharedAudio, unlockAudio } from './live/unlock.js';
import { guideText, PLACES } from './guide.js';
import { usePeek } from './peek.js';

const listSay = (arr) => (arr.length <= 1 ? arr.join('') : `${arr.slice(0, -1).join(', ')} and ${arr[arr.length - 1]}`);

function instructions(api) {
  const p = api.planner || {};
  const names = [p.nameA, p.nameB].filter(Boolean);
  const date = p.weddingDate ? new Date(`${p.weddingDate}T12:00`).toLocaleDateString('en-US', { dateStyle: 'long' }) : null;
  const list = api.sections();
  const open = list.filter((s) => api.progressOf(s) < 0.99);
  return `You are the voice of the REDJAM wedding planner, made by Rezia and Jamal, wedding photographers and filmmakers. You are helping ${listSay(names) || 'a couple'} plan their wedding${date ? `, which is on ${date}` : ''}. Today is ${new Date().toLocaleDateString('en-US', { dateStyle: 'full' })}.

How to sound: calm, warm and encouraging, like a trusted friend who is a great planner. Planning should feel easy and stress-free. Keep every reply short: one or two sentences, then one simple question. Never read out long lists; mention at most three things. Don't use emoji or markdown. Speak in English unless they speak another language.

How to work:
- Everything lives in their planner, and what you save appears on their screen straight away. Only use the tools to read and save; never say something is saved unless a tool saved it.
- Before working on a section, call open_section to see what is already filled in. Skip what is done, and ask only about what is missing, one thing at a time.
- When they share several details in one answer, save them together in one call. After saving, acknowledge it in a few words and move on.
- Dates go to tools as YYYY-MM-DD, times as HH:MM in 24-hour time, money as plain numbers.
- If they are unsure, offer a gentle suggestion or say you can come back to it. Don't present prices or vendor names as facts.
- Follow their section order: ${list.map((s) => `${s.id} (${s.title})`).join(', ')}. When a section is finished, suggest the next unfinished one in that order. Only these sections exist; hidden ones are left out on purpose.
- If they say undo, call undo_last. If they want to stop, thank them warmly, then call end_conversation.
- Stay on wedding planning and on how to use this planner. If asked about something else, kindly steer back.

Helping them use the app:
- When they ask how to do something in the planner (hide or reorder sections, add their own section, import a spreadsheet, invite their partner and so on), first call show_on_screen to open the right page and point at the right spot, then explain in one or two short steps using the exact button names from the guide below. Then ask if they'd like help with anything else there.
- If a tool can do it for them (adding guests, costs, tasks, seats, colors), offer to do it by voice instead.
- Hiding, reordering, adding sections or parts, importing or downloading files, adding photos, inviting a partner and changing the wedding date are done by tapping on screen; you can't do those yourself, so guide them gently.
- Only describe buttons and features from the guide. If something isn't there, say so kindly and suggest the closest thing. Never make them feel they did something wrong.

${guideText(api.allSections ? api.allSections().map((s) => s.id) : list.map((s) => s.id))}

Sections that still need work: ${open.slice(0, 6).map((s) => s.title).join(', ') || 'none, they are in great shape'}.`;
}

// When a fresh line has to start mid-conversation, Gemini gets this recap of how it was going.
function recapOf(msgs) {
  const lines = [];
  let size = 0;
  for (let i = msgs.length - 1; i >= 0 && lines.length < 24 && size < 3500; i--) {
    const m = msgs[i];
    if (!m.final || !m.text) continue;
    const who = m.who === 'me' ? 'Couple' : m.who === 'claude' ? 'You' : m.undone ? 'Undone' : m.shown ? 'Shown on screen' : 'Saved';
    const line = `${who}: ${String(m.text).slice(0, 300)}`;
    lines.unshift(line); size += line.length;
  }
  return lines.join('\n');
}

function continuation(recap) {
  return `

This conversation is already under way. The connection was refreshed in the background and the couple didn't notice, so don't greet them again and never mention a pause, a reconnection or a lost connection. Carry on naturally from where it was. The sections listed above reflect their planner as it is right now. ${recap ? `How the conversation went most recently (oldest first):
${recap}` : 'They have not said much yet.'}`;
}

const helpTold = () => { const told = localStorage.getItem('rj-voice-help-told') === '1'; localStorage.setItem('rj-voice-help-told', '1'); return told; };
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

export default function LiveVoice({ api, onClose, onFallback }) {
  const [msgs, setMsgs] = useState([]);
  const [state, setState] = useState('connecting');
  const [level, setLevel] = useState(0);
  const [muted, setMuted] = useState(false);
  const [settings, setSettings] = useState(false);
  const [voiceId, setVoiceId] = useState(liveVoice());
  const [text, setText] = useState('');
  const [context, setContext] = useState('');
  const ctrl = useRef(null);
  const closed = useRef(false);
  const tools = useRef(null);
  const endRef = useRef(null);
  const apiRef = useRef(api); apiRef.current = api;
  const msgsRef = useRef(msgs); msgsRef.current = msgs;
  const [peek, setPeek] = usePeek();

  // Live transcript: replace the in-progress line, then keep it once final.
  const onText = ({ who, text: line, final }) => setMsgs((m) => {
    const last = m[m.length - 1];
    if (last && last.who === who && !last.final) return [...m.slice(0, -1), { ...last, text: line, final }];
    return [...m, { id: Math.random(), who, text: line, final }];
  });
  const note = (n) => setMsgs((m) => [...m, { id: Math.random(), who: 'saved', final: true, ...n }]);

  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [msgs]);

  useEffect(() => {
    closed.current = false;
    let alive = true;
    const a = {
      t: (s) => apiRef.current.t(s), getData: () => apiRef.current.getData(), update: (...x) => apiRef.current.update(...x),
      sections: () => apiRef.current.sections(), progressOf: (s) => apiRef.current.progressOf(s),
      goSection: (id) => { apiRef.current.goSection(id); const s = (apiRef.current.allSections?.() || apiRef.current.sections()).find((x) => x.id === id); if (s) setContext(s.title); },
      allSections: () => apiRef.current.allSections?.() || apiRef.current.sections(),
      goPlace: (place) => { apiRef.current.goPlace?.(place); setContext({ home: 'Your overview', board: 'Planning board', customize: 'Reorder & customize', settings: 'Settings & sharing' }[place] || PLACES[place] || ''); },
      spotlight: (spot) => apiRef.current.spotlight?.(spot),
      focusBlock: (...x) => apiRef.current.focusBlock?.(...x), celebrate: () => apiRef.current.celebrate?.(),
      get planner() { return apiRef.current.planner; }, get timeline() { return apiRef.current.timeline; },
    };
    tools.current = tools.current || createTools(a, { onChange: (n) => note({ text: n.text, undo: n.undo, shown: n.shown }), onEnd: () => close() });
    (async () => {
      const { startLive } = await import('./live/session.js');
      const ctx = sharedAudio() || unlockAudio();
      const names = listSay([api.planner?.nameA, api.planner?.nameB].filter(Boolean));
      const opening = `(The couple just opened voice mode. Greet them with "${greeting()}${names ? `, ${names}` : ''}", say in one sentence that you're here to help${helpTold() ? '' : ' (and that they can also ask you how anything in the planner works)'}, and ask which part of their planning they'd like to work on, suggesting the next unfinished section.)`;
      try {
        const c = await startLive({
          audioCtx: ctx,
          buildInstruction: (recap) => instructions(a) + (recap == null ? '' : continuation(recap)),
          opening,
          handlers: {
            onState: (s) => alive && setState(s),
            onText: (x) => alive && onText(x),
            onLevel: (l) => alive && setLevel(l),
            onTool: (call) => tools.current.run(call),
            recap: () => recapOf(msgsRef.current),
            // Google's time limits and quiet spells are handled inside; this is only for real problems.
            onError: (e) => {
              if (!alive || closed.current) return;
              const why = String(e?.message || '').replace(/^Firebase(Error)?:?\s*/i, '').slice(0, 120);
              if (/quota|exhausted|429|rate/i.test(why)) restLive(60);
              fallback(`The natural voice stopped responding, so I’ve switched to the simpler voice. Everything you said is saved.${why && why !== 'closed' ? ` (${why})` : ''}`);
            },
          },
        });
        if (!alive) { c.stop(); return; }
        ctrl.current = c;
      } catch (e) {
        if (!alive) return;
        console.warn('Gemini Live unavailable', e);
        const msg = String(e?.message || e);
        if (e?.name === 'NotAllowedError') { fallback('The microphone is blocked, so I’ve switched to the simpler voice, where you can also type.'); return; }
        if (/quota|exhausted|429|rate/i.test(msg)) restLive(60); else restLive(10);
        fallback(`The natural voice isn’t available right now, so I’ve switched to the simpler voice. (${msg.replace(/^Firebase(Error)?:?\s*/i, '').slice(0, 160)})`);
      }
    })();
    return () => { alive = false; ctrl.current?.stop(); ctrl.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function fallback(why) { closed.current = true; ctrl.current?.stop(); ctrl.current = null; onFallback(why); }
  function close() { closed.current = true; ctrl.current?.stop(); ctrl.current = null; onClose(); }

  const tapOrb = () => {
    const ctx = sharedAudio(); if (ctx?.state === 'suspended') ctx.resume();
    if (state === 'speaking') { ctrl.current?.interrupt(); return; }
    if (state === 'resting' && !muted) { ctrl.current?.wake(); return; }
    const m = !muted; setMuted(m); ctrl.current?.mute(m);
  };
  const undo = () => { const r = tools.current?.undo(); if (r?.ok) ctrl.current?.note(`(The couple tapped Undo on screen: ${r.undone} is back to how it was. Acknowledge briefly.)`); };
  // A new voice needs a new line; the conversation carries straight on.
  const pickVoice = (id) => { setVoiceId(id); setLiveVoice(id); ctrl.current?.restart('(The couple just picked this voice in settings. In a few words, ask if it feels nice to listen to, then carry on where you left off.)'); };

  const lastSaved = msgs.reduce((acc, m, i) => (m.who === 'saved' && !m.undone && !m.shown ? i : acc), -1);
  const status = muted ? 'Microphone paused. Tap to talk again'
    : { connecting: 'Connecting…', listening: 'Listening… just talk', thinking: 'Thinking…', resting: 'Resting while it’s quiet. Just talk when you’re ready', speaking: 'Speaking… tap to interrupt', closed: ' ' }[state] || ' ';

  return (
    <aside className={`voice live${peek ? ' peek' : ''}`} role="dialog" aria-label="Voice planner">
      <header className="voice-head">
        <div>
          <p className="eyebrow">Voice planner</p>
          <p className="voice-ctx">{context || 'Plan by talking'}</p>
        </div>
        <div className="voice-head-btns">
          {peek && <button type="button" className="link-btn peek-btn" onClick={() => setPeek(false)}>Show chat</button>}
          <button type="button" className="link-btn" onClick={() => setSettings(!settings)} aria-expanded={settings}>Settings</button>
          <button type="button" className="icon-btn" onClick={close} aria-label="Close voice mode">×</button>
        </div>
      </header>
      {settings && (
        <div className="voice-settings">
          <label className="fld">
            <span className="lbl">Voice</span>
            <select className="in" value={voiceId} onChange={(e) => pickVoice(e.target.value)}>
              {LIVE_VOICES.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
            </select>
          </label>
          <button type="button" className="btn ghost small" onClick={() => onFallback('', { prefer: true })}>Use the simpler voice instead</button>
          <p className="muted small">The natural voice uses Google’s Gemini. It listens while you talk, so you can answer in your own words and say several things at once.</p>
        </div>
      )}
      <div className="voice-log" aria-live="polite">
        {msgs.map((m, i) => (m.who === 'saved'
          ? <p key={m.id} className={`vmsg saved${m.undone ? ' undone' : ''}`}><span>{m.undone ? 'Undone: ' : m.shown ? '→ ' : '✓ '}{m.text}</span>{m.undo && !m.undone && i === lastSaved && <button type="button" className="link-btn" onClick={() => { setMsgs((x) => x.map((y) => (y.id === m.id ? { ...y, undone: true } : y))); undo(); }}>Undo</button>}</p>
          : <p key={m.id} className={`vmsg ${m.who}${m.final ? '' : ' interim'}`}>{m.text}</p>))}
        <div ref={endRef} />
      </div>
      <div className="voice-foot">
        <div className="live-orb-wrap">
          <button type="button" className={`live-orb ${muted ? 'muted' : state}`} onClick={tapOrb} aria-label={state === 'speaking' ? 'Interrupt' : muted ? 'Unmute microphone' : 'Pause microphone'} style={{ '--lvl': Math.min(1, level * 6).toFixed(2) }}>
            <span className="orb-core" />
          </button>
        </div>
        <p className="voice-status muted small">{status}</p>
        <form className="live-type" onSubmit={(e) => { e.preventDefault(); const v = text.trim(); if (!v) return; onText({ who: 'me', text: v, final: true }); ctrl.current?.sendText(v); setText(''); }}>
          <input className="in" value={text} onChange={(e) => setText(e.target.value)} placeholder="Or type here" aria-label="Type a message" disabled={state === 'connecting'} />
        </form>
      </div>
    </aside>
  );
}
