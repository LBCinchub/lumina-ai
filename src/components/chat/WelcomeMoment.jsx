import React, { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { loadVoicePrefs, voicePlan } from '@/lib/voicePreferences';
import { Volume2, Loader2 } from 'lucide-react';

// Login welcome moment: once a day, the twin greets the user with a fresh
// generated photo and a spoken line in their chosen voice style. Generation
// is best-effort; the greeting always shows even if the image fails.
const KEY = 'lbc.welcome.day.v1';

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Still up? I kept everything ready for you.';
  if (h < 12) return 'Good morning. Ready to build today?';
  if (h < 18) return 'Good afternoon. What are we moving forward?';
  return 'Good evening. Let us finish the day strong.';
}

export default function WelcomeMoment() {
  const [image, setImage] = useState('');
  const [busy, setBusy] = useState(false);
  const started = useRef(false);
  const line = greeting();

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const today = new Date().toDateString();
    try {
      const saved = JSON.parse(window.localStorage.getItem(KEY) || '{}');
      if (saved.day === today && saved.image) { setImage(saved.image); return; }
    } catch (_) { /* fresh welcome */ }
    setBusy(true);
    base44.functions.invoke('lbcTwinImage', {
      action: 'generate_with_text',
      prompt: `Warm welcome photo for the owner of LBC, ${line} Elegant digital twin portrait, cinematic light, confident smile, premium studio look, no text.`,
    }).then((res) => {
      const d = res?.data || res || {};
      const url = d.base_image_url || d.image_url || '';
      if (url) {
        setImage(url);
        try { window.localStorage.setItem(KEY, JSON.stringify({ day: today, image: url })); } catch (_) {}
      }
    }).catch(() => {}).finally(() => setBusy(false));
  }, [line]);

  const speak = () => {
    if (!('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const plan = voicePlan(synth.getVoices(), loadVoicePrefs());
    const utter = new SpeechSynthesisUtterance(`${line} I'm your digital twin. Talk to me like you talk to yourself, and we will get it done.`);
    utter.rate = plan.rate;
    utter.pitch = plan.pitch;
    if (plan.voice) utter.voice = plan.voice;
    synth.speak(utter);
  };

  return (
    <div className="w-full max-w-xl mt-6 rounded-2xl border border-border bg-card overflow-hidden">
      {image
        ? <img src={image} alt="Your twin's welcome photo for today" className="w-full h-48 object-cover" />
        : <div className="h-24 flex items-center justify-center text-muted-foreground text-sm">
            {busy ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Creating your welcome photo…</> : 'Your twin is here.'}
          </div>}
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <p className="text-sm">{line}</p>
        <button type="button" onClick={speak} aria-label="Hear your twin greet you"
          className="shrink-0 inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-full border border-border text-xs hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Volume2 className="w-4 h-4" /> Hear me
        </button>
      </div>
    </div>
  );
}
