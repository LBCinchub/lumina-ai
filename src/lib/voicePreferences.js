// LBC AI's spoken voice: a warm, confident English voice chosen from what this
// device actually offers, with a saved preference and an honest fallback.
// Nothing here clones or imitates a specific person's voice.
const STORAGE_KEY = 'lbc.voice.prefs.v1';

export const RATE_MIN = 0.8;
export const RATE_MAX = 1.15;
export const DEFAULT_RATE = 0.95;

// Warm, conversational English voices, in order of preference. Names differ by
// platform, so the list spans macOS/iOS, Windows, Android and Chrome.
const WARM_VOICES = [
  /Serena/i,
  /Samantha/i,
  /Microsoft Aria/i,
  /Microsoft Jenny/i,
  /Microsoft Emma/i,
  /Microsoft Libby/i,
  /Sonia/i,
  /Google UK English Female/i,
  /Google US English/i,
  /Karen/i,
  /Moira/i,
];

export function isEnglish(voice) {
  return typeof voice?.lang === 'string' && /^en/i.test(voice.lang);
}

export function englishVoices(voices) {
  return (Array.isArray(voices) ? voices : []).filter((v) => v && v.name && isEnglish(v));
}

export function clampRate(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_RATE;
  return Math.min(RATE_MAX, Math.max(RATE_MIN, Math.round(n * 100) / 100));
}

// How the agent acts and talks: delivery presets applied to pitch/pace and
// the sample line, so the voice sounds directed, not robotic.
export const VOICE_STYLES = [
  { id: 'warm', label: 'Warm & Friendly', pitch: 1.05, rate: 0.95, sample: "Hey, I'm LBC AI. Tell me what we're building today, and I'll walk with you step by step." },
  { id: 'confident', label: 'Confident & Direct', pitch: 0.95, rate: 1.0, sample: "I'm LBC AI. Here's the plan, here's why it works, and here's your next move." },
  { id: 'playful', label: 'Playful & Bright', pitch: 1.15, rate: 1.05, sample: "I'm LBC AI, your creative partner. Give me an idea and watch what we make of it!" },
  { id: 'calm', label: 'Calm & Steady', pitch: 0.9, rate: 0.85, sample: "I'm LBC AI. Take your time. We'll sort this out together, one clear step at a time." },
  { id: 'presenter', label: 'Presenter', pitch: 1.0, rate: 0.98, sample: "Welcome to LBC. In the next minute, I'll show you exactly what your agent can do." },
];
export function voiceStyle(id) {
  return VOICE_STYLES.find((s) => s.id === id) || VOICE_STYLES[0];
}

export function loadVoicePrefs() {
  const fallback = { voiceName: '', rate: DEFAULT_RATE, style: 'warm' };
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      voiceName: typeof raw?.voiceName === 'string' ? raw.voiceName.slice(0, 120) : '',
      rate: clampRate(raw?.rate),
      style: voiceStyle(raw?.style).id,
    };
  } catch {
    return fallback;
  }
}

export function saveVoicePrefs(patch) {
  const next = { ...loadVoicePrefs(), ...(patch || {}) };
  const clean = {
    voiceName: typeof next.voiceName === 'string' ? next.voiceName.slice(0, 120) : '',
    rate: clampRate(next.rate),
    style: voiceStyle(next.style).id,
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean)); } catch { /* private mode */ }
  }
  return clean;
}

// The saved voice when this device has it; otherwise the warmest available
// English voice, so speech always works.
export function pickVoice(voices, preferredName = '') {
  const list = (Array.isArray(voices) ? voices : []).filter((v) => v && v.name);
  if (!list.length) return null;
  if (preferredName) {
    const exact = list.find((v) => v.name === preferredName);
    if (exact) return exact;
  }
  for (const pattern of WARM_VOICES) {
    const match = list.find((v) => isEnglish(v) && pattern.test(v.name));
    if (match) return match;
  }
  return list.find(isEnglish) || list[0] || null;
}

// What will actually be spoken, and whether the saved choice had to give way.
export function voicePlan(voices, prefs = loadVoicePrefs()) {
  const voice = pickVoice(voices, prefs.voiceName);
  const fellBack = !!prefs.voiceName && (!voice || voice.name !== prefs.voiceName);
  const style = voiceStyle(prefs.style);
  return { voice, rate: clampRate(prefs.rate), pitch: style.pitch, style, fellBack };
}