import React, { useEffect, useRef, useState } from 'react';
import { Play, Square } from 'lucide-react';
import {
  englishVoices, loadVoicePrefs, saveVoicePrefs, voicePlan, VOICE_STYLES, RATE_MIN, RATE_MAX,
} from '@/lib/voicePreferences';

const SAMPLE = "I'm LBC AI. I keep the context that matters and think it through with you, so the next step is always clear.";

// Voice: which warm English voice speaks replies, and how quickly. The choice
// is saved on this device; when the saved voice is not installed here, the
// warmest available one is used and said so plainly.
export default function VoiceSection() {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [prefs, setPrefs] = useState(loadVoicePrefs);
  const [voices, setVoices] = useState([]);
  const [playing, setPlaying] = useState(false);
  const utterRef = useRef(null);

  useEffect(() => {
    if (!supported) return;
    const synth = window.speechSynthesis;
    const read = () => setVoices(englishVoices(synth.getVoices()));
    read();
    synth.addEventListener?.('voiceschanged', read);
    return () => {
      synth.removeEventListener?.('voiceschanged', read);
      synth.cancel();
    };
  }, [supported]);

  const plan = voicePlan(voices, prefs);
  const stopSample = () => {
    window.speechSynthesis?.cancel();
    setPlaying(false);
  };

  const playSample = () => {
    if (!supported) return;
    if (playing) { stopSample(); return; }
    const synth = window.speechSynthesis;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(plan.style.sample);
    utter.rate = plan.rate;
    utter.pitch = plan.pitch;
    if (plan.voice) utter.voice = plan.voice;
    utter.onend = () => setPlaying(false);
    utter.onerror = () => setPlaying(false);
    utterRef.current = utter;
    setPlaying(true);
    synth.speak(utter);
  };

  const changeVoice = (name) => setPrefs(saveVoicePrefs({ voiceName: name }));
  const changeRate = (rate) => setPrefs(saveVoicePrefs({ rate }));
  const changeStyle = (style) => {
    const preset = VOICE_STYLES.find((s) => s.id === style);
    setPrefs(saveVoicePrefs({ style, rate: preset ? preset.rate : prefs.rate }));
  };

  return (
    <section aria-labelledby="voice-heading" className="space-y-3">
      <div>
        <h2 id="voice-heading" className="text-sm font-medium">Voice</h2>
        <p className="text-[12px] text-muted-foreground mt-0.5">
          The Warm, Confident English Voice That Reads Replies In Voice Chat.
        </p>
      </div>

      {!supported ? (
        <p className="rounded-xl border border-border bg-card px-4 py-3 text-[12.5px] text-muted-foreground leading-relaxed">
          This browser cannot play LBC AI's voice. Replies are still written in the chat, and voice chat works in Chrome, Edge or Safari.
        </p>
      ) : (
        <div className="rounded-xl border border-border bg-card px-4 py-4 space-y-4">
          <div>
            <label htmlFor="voice-choice" className="block text-[12px] font-medium mb-1.5">Voice</label>
            <select
              id="voice-choice"
              value={plan.voice?.name || ''}
              onChange={(e) => changeVoice(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-input bg-background px-3 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {voices.length === 0 && <option value="">Loading voices…</option>}
              {voices.map((v) => (
                <option key={`${v.name}-${v.lang}`} value={v.name}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
            <p className="text-[11.5px] text-muted-foreground mt-1.5 leading-relaxed">
              {plan.fellBack
                ? `Your saved voice is not available on this device, so ${plan.voice?.name || 'the default voice'} is being used.`
                : `Using ${plan.voice?.name || 'your browser’s default English voice'}.`}
            </p>
          </div>

          <div>
            <span className="block text-[12px] font-medium mb-1.5">How I Act And Talk</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Voice style">
              {VOICE_STYLES.map((s) => (
                <button key={s.id} type="button" onClick={() => changeStyle(s.id)} aria-pressed={plan.style.id === s.id}
                  className={`px-3 py-1.5 rounded-full border text-xs min-h-[36px] ${plan.style.id === s.id ? 'border-foreground bg-foreground text-background' : 'border-border text-muted-foreground hover:text-foreground'}`}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="voice-rate" className="block text-[12px] font-medium mb-1.5">
              Speed <span className="text-muted-foreground font-normal">({plan.rate.toFixed(2)}×)</span>
            </label>
            <input
              id="voice-rate"
              type="range"
              min={RATE_MIN}
              max={RATE_MAX}
              step={0.05}
              value={plan.rate}
              onChange={(e) => changeRate(Number(e.target.value))}
              aria-valuetext={`${plan.rate.toFixed(2)} times normal speed`}
              className="w-full accent-primary"
            />
            <div className="flex justify-between text-[10.5px] text-muted-foreground/70 mt-1">
              <span>Slower</span>
              <span>Natural</span>
              <span>Brisker</span>
            </div>
          </div>

          <button
            type="button"
            onClick={playSample}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full border border-border text-[13px] hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {playing ? <Square className="w-3.5 h-3.5" aria-hidden="true" /> : <Play className="w-3.5 h-3.5" aria-hidden="true" />}
            {playing ? 'Stop Sample' : 'Hear A Sample'}
          </button>
        </div>
      )}
    </section>
  );
}