// Gemini Live settings. Free: Gemini Developer API through Firebase AI Logic (no billing needed).
export const LIVE = {
  enabled: true,
  model: 'gemini-3.8-live',
  // Optional: a reCAPTCHA v3 site key turns on Firebase App Check, so only this app can use the Gemini quota.
  recaptchaSiteKey: '',
};
// Calm, natural Gemini voices for the chooser (first is the default).
export const LIVE_VOICES = [
  { id: 'Sulafat', label: 'Sulafat · warm' },
  { id: 'Achernar', label: 'Achernar · soft' },
  { id: 'Vindemiatrix', label: 'Vindemiatrix · gentle' },
  { id: 'Aoede', label: 'Aoede · light and breezy' },
  { id: 'Algieba', label: 'Algieba · smooth, deeper' },
  { id: 'Umbriel', label: 'Umbriel · easy-going, deeper' },
];
const OFF_KEY = 'rj-live-off-until';
export const liveVoice = () => localStorage.getItem('rj-live-voice') || LIVE_VOICES[0].id;
export const setLiveVoice = (id) => localStorage.setItem('rj-live-voice', id);
/** After a quota or connection problem, use the simple voice for a while instead of retrying every time. */
export const liveResting = () => Number(localStorage.getItem(OFF_KEY) || 0) > Date.now();
export const restLive = (minutes) => localStorage.setItem(OFF_KEY, String(Date.now() + minutes * 60000));
export const wakeLive = () => localStorage.removeItem(OFF_KEY);
export const prefersGuided = () => localStorage.getItem('rj-voice-kind') === 'guided';
export const setPrefersGuided = (v) => localStorage.setItem('rj-voice-kind', v ? 'guided' : 'live');
