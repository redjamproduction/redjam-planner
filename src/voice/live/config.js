// Gemini Live settings. Free: Gemini Developer API through Firebase AI Logic (no billing needed).
export const LIVE = {
  enabled: true,
  model: 'gemini-3.8-live',
  // Tried in turn only if Google says the model above isn't offered.
  fallbackModels: ['gemini-3.1-flash-live-preview', 'gemini-2.5-flash-native-audio-preview-12-2025'],
  // reCAPTCHA Enterprise site key for Firebase App Check (App Check is enforced for AI Logic),
  // so only this app can use the free Gemini allowance. Site keys are public by design.
  recaptchaSiteKey: '6LeNfUUuAAAAAGDOep1XZ7PkxtYBa56wOAsuCzZM',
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
