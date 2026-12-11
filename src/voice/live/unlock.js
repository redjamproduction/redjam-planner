// Tiny and loaded with the page: called inside the "Talk it through" tap so phones
// (iPhone especially) allow sound and the microphone for the conversation.
let ctx = null;
export function unlockAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!ctx || ctx.state === 'closed') ctx = new AC();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    // A silent blip inside the tap wakes the speaker up.
    const b = ctx.createBuffer(1, 1, 22050); const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0);
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch { /* not supported */ }
  } catch { /* no audio */ }
  return ctx;
}
export const sharedAudio = () => (ctx && ctx.state !== 'closed' ? ctx : null);
export function releaseAudio() { const c = ctx; ctx = null; if (c && c.state !== 'closed') c.close().catch(() => {}); }
