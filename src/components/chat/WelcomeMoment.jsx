import React, { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Loader2, Volume2, VolumeX } from 'lucide-react';
import { speakLbcVoice, unlockLbcVoice } from '@/lib/lbcVoice';

// Login welcome moment: once a day, the twin greets the user with a fresh
// generated photo and a line. Generation is best-effort; the greeting
// always shows even if the image fails.
// NOTE: the "Hear me" spoken greeting was removed with the old voice
// stack (Dec 29 2026 live-voice rebuild) and restored the same day on
// Tarek's yes (Dec 29 ~21:59 EST) — it calls the existing speakLbcVoice
// one-shot plug and never listens. Talk to the twin with the live voice call.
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

  // "Hear me": speaks the greeting line once via the existing one-shot
  // TTS plug. unlockLbcVoice runs synchronously in the tap handler (iOS
  // autoplay priming, same pattern as useSpeechOutput). A second tap
  // cancels; the returned cancel fn is the single owner of the audio.
  const [speaking, setSpeaking] = useState(false);
  const cancelRef = useRef(null);
  const toggleHearMe = () => {
    if (speaking) {
      cancelRef.current?.();
      cancelRef.current = null;
      setSpeaking(false);
      return;
    }
    unlockLbcVoice();
    setSpeaking(true);
    cancelRef.current = speakLbcVoice(line, {
      onDone: () => {
        cancelRef.current = null;
        setSpeaking(false);
      },
    });
  };
  // Cancel any in-flight greeting on unmount — no leaked audio.
  useEffect(() => () => { cancelRef.current?.(); }, []);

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

  return (
    <div className="w-full max-w-xl mt-6 rounded-2xl border border-border bg-card overflow-hidden">
      {image
        ? <img src={image} alt="Your twin's welcome photo for today" className="w-full h-48 object-cover" />
        : <div className="h-24 flex items-center justify-center text-muted-foreground text-sm">
            {busy ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Creating your welcome photo…</> : 'Your twin is here.'}
          </div>}
      <div className="flex items-center gap-3 px-4 py-3">
        <p className="text-sm flex-1">{line}</p>
        <button
          type="button"
          onClick={toggleHearMe}
          className="shrink-0 flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
          aria-label={speaking ? 'Stop the greeting' : 'Hear me'}
          title={speaking ? 'Stop' : 'Hear me'}
        >
          {speaking
            ? <VolumeX className="w-4 h-4" strokeWidth={1.75} />
            : <Volume2 className="w-4 h-4" strokeWidth={1.75} />
          }
          {speaking ? 'Stop' : 'Hear me'}
        </button>
      </div>
    </div>
  );
}
