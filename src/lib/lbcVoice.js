import { base44 } from '@/api/base44Client';

// ONE clean voice plug for lbchub.site (Dec 22): warm human lady voice
// via LBC API TTS (gpt-4o-mini-tts) through Base44 lbcVoice backend.
// Old browser voice plugs/presets removed — no competing path.
export const VOICE_GROUPS = [
  { label: 'Women / Feminine', voices: [
    { id: 'nova', label: 'Nova — Warm Lady' },
    { id: 'coral', label: 'Coral — Bright' },
    { id: 'shimmer', label: 'Shimmer — Soft' },
  ]},
  { label: 'Men / Masculine', voices: [
    { id: 'onyx', label: 'Onyx — Deep' },
    { id: 'echo', label: 'Echo — Calm' },
    { id: 'ash', label: 'Ash — Clear' },
  ]},
  { label: 'Neutral', voices: [
    { id: 'alloy', label: 'Alloy' }, { id: 'ballad', label: 'Ballad' },
    { id: 'fable', label: 'Fable' }, { id: 'sage', label: 'Sage' },
    { id: 'verse', label: 'Verse' },
  ]},
];
export const ALL_VOICES = VOICE_GROUPS.flatMap((g) => g.voices.map((v) => v.id));
export const DEFAULT_VOICE = 'nova';
export const SAMPLE = "Hi Mister T, I'm your LBC assistant. How can I help you today?";
const KEY = 'lbc_voice';
export function loadVoice() {
  try {
    const v = window.localStorage.getItem(KEY);
    return ALL_VOICES.includes(v) ? v : DEFAULT_VOICE;
  } catch { return DEFAULT_VOICE; }
}
export function saveVoice(v) {
  const clean = ALL_VOICES.includes(v) ? v : DEFAULT_VOICE;
  try { window.localStorage.setItem(KEY, clean); } catch { /* private */ }
  // clear old competing prefs
  for (const k of ['lbc.oldVoicePrefs','lbc_voice_id','voice','selectedVoice','humanVoice','lbc_human_voice']) { try { window.localStorage.removeItem(k); } catch {} }
  return clean;
}
export const VOICE_SPEAKING_EVENT = 'lbc:voice-speaking';
let speakingCount = 0;
function setVoiceSpeaking(on) {
  speakingCount = Math.max(0, speakingCount + (on ? 1 : -1));
  if (typeof window === 'undefined') return;
  const speaking = speakingCount > 0;
  document.documentElement.dataset.lbcVoiceSpeaking = speaking ? 'true' : 'false';
  window.dispatchEvent(new CustomEvent(VOICE_SPEAKING_EVENT, { detail: { speaking } }));
}
// Speak via LBC API. Returns cancel fn. onDone(ok) always called once
// unless cancelled. No browser-voice fallback (clean single plug).
export function speakLbcVoice(text, { voice = loadVoice(), onStart, onDone } = {}) {
  let cancelled = false; let audio = null; let signalled = false; let finished = false;
  const signal = (on) => { if (on !== signalled) { signalled = on; setVoiceSpeaking(on); } };
  const finish = (ok) => { if (finished || cancelled) return; finished = true; signal(false); onDone?.(ok); };
  (async () => {
    try {
      const res = await base44.functions.invoke('lbcVoice', { text: String(text || '').slice(0, 2000), voice });
      const d = res?.data || res || {};
      if (cancelled) return;
      if (!d.audio_base64) throw new Error(d.error || 'voice failed');
      audio = new Audio(`data:audio/${d.format || 'mp3'};base64,${d.audio_base64}`);
      audio.onplay = () => { signal(true); onStart?.(); };
      audio.onended = () => finish(true);
      audio.onerror = () => finish(false);
      await audio.play();
    } catch { finish(false); }
  })();
  return () => { cancelled = true; signal(false); try { audio?.pause(); } catch {} };
}
