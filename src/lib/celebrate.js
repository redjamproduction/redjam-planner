// Little rewards: a soft chime made with Web Audio (no sound files to load)
// and a burst of petals in the brand colors. Respects reduced-motion and a
// sound on/off preference saved on the device.

const SOUND_KEY = 'rj-sound';
export const soundOn = () => localStorage.getItem(SOUND_KEY) !== 'off';
export const setSound = (on) => localStorage.setItem(SOUND_KEY, on ? 'on' : 'off');
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

let ctx;
function audio() {
  if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ctx = new A(); }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function bell(ac, freq, start, dur = 1.4, vol = 0.12) {
  const o = ac.createOscillator(); const o2 = ac.createOscillator(); const g = ac.createGain();
  o.type = 'sine'; o2.type = 'sine';
  o.frequency.value = freq; o2.frequency.value = freq * 2.01; // soft overtone
  const g2 = ac.createGain(); g2.gain.value = 0.25;
  o.connect(g); o2.connect(g2); g2.connect(g); g.connect(ac.destination);
  const t = ac.currentTime + start;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
}

export function chime(kind = 'task') {
  if (!soundOn()) return;
  const ac = audio(); if (!ac) return;
  if (kind === 'task') { bell(ac, 1046.5, 0, 0.9, 0.08); bell(ac, 1568, 0.07, 1.1, 0.06); }
  else { // section / milestone: a little rising arpeggio
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => bell(ac, f, i * 0.09, 1.6, 0.09));
  }
}

const COLORS = ['#72403e', '#c08f8a', '#d8d1c6', '#e8d6b3', '#bdb5a9', '#efe4e0'];

function layer() {
  let el = document.getElementById('celebrate-layer');
  if (!el) { el = document.createElement('div'); el.id = 'celebrate-layer'; el.setAttribute('aria-hidden', 'true'); document.body.appendChild(el); }
  return el;
}

export function petals({ x, y, count = 14, spread = 1 } = {}) {
  if (reduced()) return;
  const el = layer();
  const ox = x ?? window.innerWidth / 2; const oy = y ?? window.innerHeight / 2;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i');
    const a = Math.random() * Math.PI * 2; const d = (40 + Math.random() * 90) * spread;
    p.className = Math.random() < 0.35 ? 'petal dot' : 'petal';
    p.style.left = `${ox}px`; p.style.top = `${oy}px`;
    p.style.background = COLORS[i % COLORS.length];
    p.style.setProperty('--dx', `${Math.cos(a) * d}px`);
    p.style.setProperty('--dy', `${Math.sin(a) * d - 40 * spread}px`);
    p.style.setProperty('--r', `${Math.random() * 540 - 270}deg`);
    p.style.animationDuration = `${700 + Math.random() * 500}ms`;
    el.appendChild(p);
    setTimeout(() => p.remove(), 1400);
  }
}

export function shower(count = 70) {
  if (reduced()) return;
  const el = layer();
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i');
    p.className = Math.random() < 0.3 ? 'petal fall dot' : 'petal fall';
    p.style.left = `${Math.random() * 100}vw`;
    p.style.background = COLORS[i % COLORS.length];
    p.style.setProperty('--dx', `${Math.random() * 160 - 80}px`);
    p.style.setProperty('--r', `${Math.random() * 720 - 360}deg`);
    p.style.animationDelay = `${Math.random() * 600}ms`;
    p.style.animationDuration = `${1800 + Math.random() * 1400}ms`;
    el.appendChild(p);
    setTimeout(() => p.remove(), 4000);
  }
}

export function toast(title, sub) {
  const el = layer();
  el.querySelectorAll('.cel-toast').forEach((t) => t.remove());
  const t = document.createElement('div');
  t.className = 'cel-toast';
  t.innerHTML = '<span class="cel-mark">✦</span><div class="cel-body"><strong></strong><span class="cel-sub"></span></div>';
  t.querySelector('strong').textContent = title;
  t.querySelector('.cel-sub').textContent = sub || '';
  el.appendChild(t);
  setTimeout(() => t.classList.add('out'), 3200);
  setTimeout(() => t.remove(), 3800);
}

// Called when a task is ticked off. `from` is the click event, for placing the burst.
export function celebrateTask(from) {
  chime('task');
  const r = from?.target?.getBoundingClientRect?.();
  petals(r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, count: 12 } : { count: 12 });
}

export function celebrateBig(title, sub) {
  chime('big');
  shower();
  toast(title, sub);
}
