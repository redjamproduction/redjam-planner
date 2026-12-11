// Microphone in (16 kHz PCM for Gemini) and voice out (24 kHz PCM from Gemini), with the browser's
// echo cancelling. While the planner is talking the mic is held, so it never hears itself.
const WORKLET = `
class RjMic extends AudioWorkletProcessor {
  constructor() { super(); this.buf = []; this.ratio = sampleRate / 16000; this.pos = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (; this.pos < ch.length; this.pos += this.ratio) {
        const s = Math.max(-1, Math.min(1, ch[Math.floor(this.pos)]));
        this.buf.push(s < 0 ? s * 0x8000 : s * 0x7fff);
      }
      this.pos -= ch.length;
      if (this.buf.length >= 640) { const out = Int16Array.from(this.buf); this.buf = []; let sum = 0; for (let i = 0; i < out.length; i += 8) sum += Math.abs(out[i]); this.port.postMessage({ pcm: out.buffer, level: sum / (out.length / 8) / 32768 }, [out.buffer]); }
    }
    return true;
  }
}
registerProcessor('rj-mic', RjMic);`;

const b64 = (buf) => {
  const bytes = new Uint8Array(buf); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

export async function openAudio(ctx, { onChunk, onLevel, onPlaying }) {
  try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch { /* not supported */ }
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
  if (!ctx.__rjMic) { await ctx.audioWorklet.addModule(url); ctx.__rjMic = true; }
  const src = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'rj-mic');
  src.connect(node);
  // Some browsers only run a worklet that is connected to the output: route it through silence.
  const mute = ctx.createGain(); mute.gain.value = 0; node.connect(mute); mute.connect(ctx.destination);

  let sending = true; let held = false; let quietUntil = 0;
  node.port.onmessage = (e) => {
    onLevel?.(e.data.level);
    if (!sending || held || performance.now() < quietUntil) return;
    onChunk({ mimeType: 'audio/pcm;rate=16000', data: b64(e.data.pcm) });
  };

  // ── playback ──
  const out = ctx.createGain(); out.connect(ctx.destination);
  let sources = []; let nextAt = 0; let playing = false;
  const setPlaying = (p) => {
    if (p === playing) return;
    playing = p; held = p;
    if (!p) quietUntil = performance.now() + 300; // let the room go quiet before listening again
    onPlaying?.(p);
  };
  const play = (base64) => {
    const bin = atob(base64); const n = bin.length >> 1;
    const pcm = new Int16Array(n);
    for (let i = 0; i < n; i++) { const lo = bin.charCodeAt(i * 2); const hi = bin.charCodeAt(i * 2 + 1); pcm[i] = (hi << 8) | lo; }
    const buffer = ctx.createBuffer(1, n, 24000);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = pcm[i] / 32768;
    const s = ctx.createBufferSource(); s.buffer = buffer; s.connect(out);
    nextAt = Math.max(ctx.currentTime + 0.03, nextAt);
    s.start(nextAt); nextAt += buffer.duration;
    sources.push(s);
    setPlaying(true);
    s.onended = () => { sources = sources.filter((x) => x !== s); if (!sources.length) setPlaying(false); };
  };
  const stopPlayback = () => { sources.forEach((s) => { try { s.onended = null; s.stop(); } catch { /* done */ } }); sources = []; nextAt = 0; setPlaying(false); };

  return {
    play, stopPlayback,
    get playing() { return playing; },
    setMuted(m) { sending = !m; },
    close() {
      stopPlayback();
      node.port.onmessage = null;
      try { src.disconnect(); node.disconnect(); mute.disconnect(); out.disconnect(); } catch { /* gone */ }
      stream.getTracks().forEach((t) => t.stop());
      URL.revokeObjectURL(url);
    },
  };
}
