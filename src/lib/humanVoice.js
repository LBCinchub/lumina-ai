// LBC Hub human voice — fresh, clean implementation (Dec 22).
//
// Mister T heard LBC AI's warm LBC Auto assistant greeting and asked for that
// feeling on lbchub.site: friendly, warm, unhurried, with natural pauses —
// not flat robotic reading. The old voice code was removed and this module
// plugged in clean instead.
//
// Honest scope: this is the browser's speech voice, chosen and delivered
// well. It is not a cloned voice and not a backend TTS service, so the exact
// timbre depends on the device. What we control — and do here — is picking
// the warmest voice the device offers, a warm default pace/pitch, and human
// delivery: clause/sentence chunks with real breaths between them, a gentle
// lift on questions, and a settled finish.

const STORAGE_KEY = 'lbc.humanVoice.v2'; // v2: clean start, stale prefs ignored

export const RATE_MIN = 0.8;
export const RATE_MAX = 1.15;

// Warm conversational voices first. Names differ by platform, so the lists
// span Windows, macOS/iOS, Android and Chrome.
const WOMAN_WARM = [
  /Microsoft Aria/i, /Microsoft Jenny/i, /Microsoft Emma/i, /Samantha/i,
  /Google US English/i, /Serena/i, /Microsoft Libby/i, /Sonia/i,
  /Google UK English Female/i, /Karen/i, /Moira/i,
  /en[-_]us[-_]x[-_].*female/i, /female/i, /en[-_]us/i,
];

// Men/women options Mister T asked to keep, fitting the clean design:
// each is just a voice preference + warm pitch/pace.
export const VOICE_OPTIONS = [
  { id: 'woman-warm', label: 'Woman — Warm', pitch: 0.98, rate: 0.93, match: WOMAN_WARM },
  { id: 'woman-bright', label: 'Woman — Bright', pitch: 1.1, rate: 0.98, match: [/Samantha/i, /Microsoft Jenny/i, /Google US English/i, /female/i] },
  { id: 'man-calm', label: 'Man — Calm', pitch: 0.86, rate: 0.92, match: [/Microsoft Guy/i, /Microsoft Christopher/i, /Daniel/i, /Google UK English Male/i, /en[-_]us[-_]x[-_].*male/i, /male/i] },
  { id: 'man-deep', label: 'Man — Deep', pitch: 0.74, rate: 0.9, match: [/Microsoft Eric/i, /Microsoft Brian/i, /Alex/i, /male/i] },
  { id: 'presenter', label: 'Presenter', pitch: 1.0, rate: 1.0, match: [/Microsoft Aria/i, /Microsoft Libby/i, /Google US English/i, /female/i] },
];

export const DEFAULT_OPTION = VOICE_OPTIONS[0]; // Woman — Warm
export const SAMPLE = "Hi, I'm your LBC assistant. How can I help you today? Talk to me like you talk to yourself, and we'll get it done together.";

export function clampRate(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return DEFAULT_OPTION.rate;
  return Math.min(RATE_MAX, Math.max(RATE_MIN, Math.round(n * 100) / 100));
}

export function isEnglish(voice) {
  return typeof voice?.lang === 'string' && /^en/i.test(voice.lang);
}

export function englishVoices(voices) {
  // Browsers often list the same voice twice (e.g. Samantha, Daniel) —
  // one dropdown entry per name+language, preferring the default voice.
  const byKey = new Map();
  for (const v of Array.isArray(voices) ? voices : []) {
    if (!v || !v.name || !isEnglish(v)) continue;
    const key = `${v.name.trim().toLowerCase()}|${String(v.lang).toLowerCase()}`;
    const prev = byKey.get(key);
    if (!prev || (v.default && !prev.default)) byKey.set(key, v);
  }
  return [...byKey.values()];
}

export function loadVoicePrefs() {
  const fallback = { optionId: DEFAULT_OPTION.id, voiceName: '', rate: DEFAULT_OPTION.rate };
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
    const option = VOICE_OPTIONS.find((o) => o.id === raw?.optionId) || DEFAULT_OPTION;
    return {
      optionId: option.id,
      voiceName: typeof raw?.voiceName === 'string' ? raw.voiceName.slice(0, 120) : '',
      rate: clampRate(raw?.rate ?? option.rate),
    };
  } catch {
    return fallback;
  }
}

export function saveVoicePrefs(patch) {
  const next = { ...loadVoicePrefs(), ...(patch || {}) };
  const option = VOICE_OPTIONS.find((o) => o.id === next.optionId) || DEFAULT_OPTION;
  const clean = {
    optionId: option.id,
    voiceName: typeof next.voiceName === 'string' ? next.voiceName.slice(0, 120) : '',
    rate: clampRate(next.rate),
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean)); } catch { /* private mode */ }
  }
  return clean;
}

// Best device voice for an option; an explicit saved voice name wins.
export function pickVoice(voices, prefs = loadVoicePrefs()) {
  const list = (Array.isArray(voices) ? voices : []).filter((v) => v && v.name);
  if (!list.length) return null;
  if (prefs.voiceName) {
    const exact = list.find((v) => v.name === prefs.voiceName);
    if (exact) return exact;
  }
  const option = VOICE_OPTIONS.find((o) => o.id === prefs.optionId) || DEFAULT_OPTION;
  for (const pattern of option.match) {
    const match = list.find((v) => isEnglish(v) && pattern.test(v.name));
    if (match) return match;
  }
  return list.find((v) => /^en[-_]US/i.test(v.lang || '')) || list.find(isEnglish) || list[0] || null;
}

// What will actually speak: voice, warm pitch, pace, and whether the saved
// choice had to give way on this device.
export function voicePlan(voices, prefs = loadVoicePrefs()) {
  const option = VOICE_OPTIONS.find((o) => o.id === prefs.optionId) || DEFAULT_OPTION;
  const voice = pickVoice(voices, prefs);
  return {
    voice,
    option,
    pitch: option.pitch,
    rate: clampRate(prefs.rate ?? option.rate),
    sample: SAMPLE,
    fellBack: !!prefs.voiceName && (!voice || voice.name !== prefs.voiceName),
  };
}

// Human delivery: clause/sentence chunks with a breath after each, gentle
// pitch/pace variation. Pure and testable.
export function deliveryChunks(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…]+(?:[.!?…]+["')\]]*)?/g)?.map((x) => x.trim()).filter(Boolean) || [clean];
  const raw = [];
  for (const sentence of sentences) {
    const parts = sentence.length > 70
      ? sentence.split(/(?<=[,;:—–])\s+/).map((x) => x.trim()).filter(Boolean)
      : [sentence];
    parts.forEach((part, i) => raw.push({ text: part.replace(/[,;:—–]+$/, ''), clause: i < parts.length - 1 }));
  }
  let offset = 0;
  return raw.map((chunk, i) => {
    const start = clean.indexOf(chunk.text, offset);
    offset = (start < 0 ? offset : start) + chunk.text.length;
    const question = chunk.text.endsWith('?');
    const exclaim = chunk.text.endsWith('!');
    const ellipsis = chunk.text.endsWith('…') || chunk.text.endsWith('...');
    const greeting = i === 0 && /^(hi|hey|hello|welcome)\b/i.test(chunk.text);
    const final = i === raw.length - 1;
    return {
      text: chunk.text,
      start: Math.max(0, start),
      pauseAfterMs: final ? 0 : chunk.clause ? 220 : ellipsis ? 550 : question ? 420 : exclaim ? 360 : 380,
      pitchDelta: (question ? 0.05 : exclaim ? 0.035 : chunk.clause ? 0.015 : 0)
        + (greeting ? 0.02 : 0) + (final && !question ? -0.02 : 0) + (i % 2 ? 0.008 : -0.004),
      rateDelta: (greeting ? -0.02 : 0) + (question ? -0.01 : 0)
        + (chunk.text.length > 110 ? -0.02 : 0) + (i % 2 ? 0.01 : -0.005),
    };
  });
}

// Speaking signal so the living logo can pulse while she talks. Every
// surface speaks through speakHumanly, so this one signal covers voice
// chat, the welcome greeting, and voice samples. Ref-counted so an
// overlapping sample ending doesn't stop the logo mid-sentence.
export const VOICE_SPEAKING_EVENT = 'lbc:voice-speaking';
let speakingCount = 0;
function setVoiceSpeaking(on) {
  speakingCount = Math.max(0, speakingCount + (on ? 1 : -1));
  if (typeof window === 'undefined') return;
  const speaking = speakingCount > 0;
  document.documentElement.dataset.lbcVoiceSpeaking = speaking ? 'true' : 'false';
  window.dispatchEvent(new CustomEvent(VOICE_SPEAKING_EVENT, { detail: { speaking } }));
}

// Speak with breaths on any surface. Returns a cancel function.
export function speakHumanly(synth, text, plan, { onChunk, onDone } = {}) {
  const chunks = deliveryChunks(text);
  let cancelled = false;
  let timer = null;
  let signalled = false;
  const signal = (on) => { if (on !== signalled) { signalled = on; setVoiceSpeaking(on); } };
  if (!synth || !chunks.length) { onDone?.(); return () => {}; }
  signal(true);
  const speakChunk = (i) => {
    if (cancelled) return;
    const chunk = chunks[i];
    const utter = new SpeechSynthesisUtterance(chunk.text);
    utter.rate = Math.min(RATE_MAX, Math.max(RATE_MIN, plan.rate + chunk.rateDelta));
    utter.pitch = Math.min(1.4, Math.max(0.5, plan.pitch + chunk.pitchDelta));
    utter.volume = 1;
    if (plan.voice) utter.voice = plan.voice;
    utter.onstart = () => { if (!cancelled) onChunk?.(chunk, 0); };
    utter.onboundary = (e) => { if (!cancelled) onChunk?.(chunk, e.charIndex || 0); };
    const next = () => {
      if (cancelled) return;
      if (i >= chunks.length - 1) { signal(false); onDone?.(); return; }
      timer = setTimeout(() => speakChunk(i + 1), chunk.pauseAfterMs);
    };
    utter.onend = next;
    utter.onerror = next;
    synth.speak(utter);
  };
  speakChunk(0);
  return () => { cancelled = true; clearTimeout(timer); signal(false); };
}
