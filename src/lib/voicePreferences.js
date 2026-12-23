// LBC AI's spoken voice: a warm, confident English voice chosen from what this
// device actually offers, with a saved preference and an honest fallback.
// Nothing here clones or imitates a specific person's voice.
const STORAGE_KEY = 'lbc.voice.prefs.v1';

export const RATE_MIN = 0.8;
export const RATE_MAX = 1.15;
export const DEFAULT_RATE = 0.95;

// Warm, conversational English voices, in order of preference. Names differ by
// platform, so the list spans macOS/iOS, Windows, Android and Chrome.
// Matched to LBC ULTRA sister's voice: feminine, American, mid-range, warm,
// smooth, moderate pace, calm and professional.
const WARM_VOICES = [
  /Microsoft Aria/i,
  /Microsoft Jenny/i,
  /Microsoft Emma/i,
  /Samantha/i,
  /Google US English/i,
  /Serena/i,
  /Microsoft Libby/i,
  /Sonia/i,
  /Google UK English Female/i,
  /Karen/i,
  /Moira/i,
  /en[-_]us[-_]x[-_].*female/i,
  /female/i,
  /en[-_]us/i,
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

// One human voice: warm, natural pace and pitch, the way a person speaks.
// No style options to pick; she just talks like a human.
export const HUMAN_VOICE = {
  pitch: 1.0,
  rate: 0.95,
  sample: "Hey, I'm LBC AI, your digital twin. Talk to me like you talk to yourself, and we'll get it done together.",
};

export function loadVoicePrefs() {
  const fallback = { voiceName: '', rate: HUMAN_VOICE.rate };
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
    return {
      voiceName: typeof raw?.voiceName === 'string' ? raw.voiceName.slice(0, 120) : '',
      rate: clampRate(raw?.rate),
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
  // A saved voice only wins if it is one of the warm human voices. An old
  // saved pick (often a weird robotic device voice) must not override her.
  if (preferredName && WARM_VOICES.some((pattern) => pattern.test(preferredName))) {
    const exact = list.find((v) => v.name === preferredName);
    if (exact) return exact;
  }
  for (const pattern of WARM_VOICES) {
    const match = list.find((v) => isEnglish(v) && pattern.test(v.name));
    if (match) return match;
  }
  return list.find((v) => /^en[-_]US/i.test(v.lang || '')) || list.find(isEnglish) || list[0] || null;
}

// What will actually be spoken, and whether the saved choice had to give way.
export function voicePlan(voices, prefs = loadVoicePrefs()) {
  const voice = pickVoice(voices, prefs.voiceName);
  const fellBack = !!prefs.voiceName && (!voice || voice.name !== prefs.voiceName);
  return { voice, rate: clampRate(prefs.rate), pitch: HUMAN_VOICE.pitch, sample: HUMAN_VOICE.sample, fellBack };
}
