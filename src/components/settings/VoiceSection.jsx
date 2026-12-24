import React, { useRef, useState } from 'react';
import { Play, Square } from 'lucide-react';
import { VOICE_GROUPS, SAMPLE, DEFAULT_VOICE, loadVoice, saveVoice, speakLbcVoice } from '@/lib/lbcVoice';
// Voice settings: one clean LBC API warm voice, Women/Men/Neutral, Preview.
export default function VoiceSection() {
  const [voice, setVoice] = useState(loadVoice);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  const cancelRef = useRef(null);
  const stop = () => { cancelRef.current?.(); setPlaying(false); };
  const preview = () => {
    if (playing) { stop(); return; }
    setError(''); setPlaying(true);
    cancelRef.current = speakLbcVoice(SAMPLE, { voice, onDone: (ok) => {
      setPlaying(false);
      if (!ok) setError('Warm voice could not play. Check you are signed in and try again.');
    }});
  };
  const choose = (v) => { stop(); setVoice(saveVoice(v)); };
  return (
    <section aria-labelledby="voice-heading" className="space-y-3">
      <div>
        <p className="text-[12px] text-muted-foreground mt-0.5">Warm human voice. Nova lady voice by default — pick Women, Men, or Neutral.</p>
      </div>
      <div className="rounded-xl border border-border bg-card px-4 py-4 space-y-4">
        {VOICE_GROUPS.map((g) => (
          <div key={g.label}>
            <div className="text-[12px] font-medium mb-1.5">{g.label}</div>
            <div className="flex flex-wrap gap-2" role="group" aria-label={g.label}>
              {g.voices.map((v) => (
                <button key={v.id} type="button" onClick={() => choose(v.id)} aria-pressed={voice === v.id}
                  className={`min-h-[40px] px-3 rounded-full border text-[12.5px] hover:bg-accent ${voice === v.id ? 'border-primary bg-accent font-medium' : 'border-border'}`}>
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        ))}
        {error && <p className="text-[12px] text-destructive">{error}</p>}
        <button type="button" onClick={preview}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-full border border-border text-[13px] hover:bg-accent">
          {playing ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          {playing ? 'Stop Preview' : 'Preview Voice'}
        </button>
        <button type="button" onClick={() => choose(DEFAULT_VOICE)} className="ml-2 inline-flex items-center min-h-[44px] px-4 rounded-full border border-border text-[13px] hover:bg-accent">Reset to Nova</button>
      </div>
    </section>
  );
}
