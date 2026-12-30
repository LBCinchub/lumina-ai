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
// Shared audio element primed inside a user gesture (iOS autoplay policy:
// a fresh Audio after an async fetch is blocked). unlockLbcVoice must be
// called synchronously from tap/click handlers.
let sharedAudio = null; let activeCancel = null; let unlockGen = 0;
export function unlockLbcVoice() {
  try {
    if (!sharedAudio) sharedAudio = new Audio();
    sharedAudio.src = 'data:audio/mp3;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjU4Ljc2LjEwMAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAACAAADhAC7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7//////////////////////////////////////////////////////////////////8AAAAATGF2YzU4LjEzAAAAAAAAAAAAAAAAJAAAAAAAAAAAAYYoRwH/AAAAAAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWGluZwAAAA8AAAACAAADhAC7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7u7//////////////////////////////////////////////////////////////////8AAAAATGF2YzU4LjEzAAAAAAAAAAAAAAAAJAAAAAAAAAAAAYYoRwH/AAAAAAAAAAAAAAAAAAAA';
    const g = ++unlockGen; const pr = sharedAudio.play(); pr?.then(() => { if (g === unlockGen && !activeCancel) { sharedAudio.pause(); sharedAudio.currentTime = 0; } }).catch(() => {});
    try { window.speechSynthesis?.getVoices(); } catch {}
  } catch {}
}
function browserVoiceFallback(text, finish, signal, onStart) {
  try {
    const synth = window.speechSynthesis; if (!synth) return finish(false, 'not_allowed');
    const u = new SpeechSynthesisUtterance(text.slice(0, 900));
    const voices = synth.getVoices() || [];
    u.voice = voices.find(v => /en/i.test(v.lang) && /female|samantha|zira|aria|jenny/i.test(v.name)) || voices.find(v => /en/i.test(v.lang)) || null;
    u.onstart = () => { signal(true); onStart?.(); };
    u.onend = () => finish(true); u.onerror = () => finish(false, 'fallback_failed');
    synth.cancel(); synth.speak(u);
  } catch { finish(false, 'fallback_failed'); }
}
// Speak via LBC API, browser-voice fallback so user always hears something.
// onDone(ok, errorKind) always called once unless cancelled.
/**
 * @typedef {Object} SpeakLbcVoiceOptions
 * @property {string} [voice] - Voice id; defaults to the saved voice.
 * @property {() => void} [onStart] - Called when audio actually starts.
 * @property {(ok: boolean, errorKind?: string) => void} [onDone] - Called
 *   once when speaking ends, fails, or is cancelled.
 */
/**
 * @param {string} text
 * @param {SpeakLbcVoiceOptions} [options]
 * @returns {() => void} Cancel function for this utterance.
 */
export function speakLbcVoice(text, { voice = loadVoice(), onStart, onDone } = {}) {
  activeCancel?.(); unlockGen++; // single owner of shared audio
  let cancelled = false; let signalled = false; let finished = false;
  const signal = (on) => { if (on !== signalled) { signalled = on; setVoiceSpeaking(on); } };
  const finish = (ok, err) => { if (finished) return; finished = true; signal(false); onDone?.(ok, err); };
  const chunks = String(text || '').match(/[^.!?]+[.!?]+|[^.!?]+$/g)?.map(c => c.trim()).filter(Boolean) || [];
  const queue = []; let cur = '';
  for (const c of chunks) { if ((cur + ' ' + c).length > 900 && cur) { queue.push(cur); cur = c; } else cur = cur ? cur + ' ' + c : c; }
  if (cur) queue.push(cur);
  (async () => {
    const all = queue.length ? queue : [String(text || '')];
    for (let qi = 0; qi < all.length; qi++) { const chunk = all[qi];
      if (cancelled) return;
      try {
        const res = await base44.functions.invoke('lbcVoice', { text: chunk.slice(0, 2000), voice });
        const d = res?.data || res || {};
        if (cancelled) return;
        if (!d.audio_base64) throw new Error(d.error || 'voice failed');
        const fmt = String(d.format || 'mp3').replace(/^audio\//, '').replace(/^\./, '').replace('mpeg', 'mp3');
        if (!sharedAudio) sharedAudio = new Audio();
        const audio = sharedAudio;
        await new Promise((resolve, reject) => {
          audio.onplay = () => { signal(true); onStart?.(); };
          audio.onended = resolve; audio.onerror = () => reject(new Error('decode'));
          audio.src = `data:audio/${fmt};base64,${d.audio_base64}`;
          audio.play().catch(reject);
        });
      } catch (e) {
        console.warn('LBC voice failed, browser fallback', e?.name || e?.message || e);
        if (!cancelled) return browserVoiceFallback(all.slice(qi).join(' '), finish, signal, onStart); // only unplayed remainder
        return;
      }
    }
    finish(true);
  })();
  const cancel = () => { if (cancelled) return; cancelled = true; signal(false); try { sharedAudio?.pause(); } catch {} try { window.speechSynthesis?.cancel(); } catch {} if (activeCancel === cancel) activeCancel = null; finish(false, 'cancelled'); };
  activeCancel = cancel;
  return cancel;
}
