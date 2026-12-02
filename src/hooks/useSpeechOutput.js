import { useCallback, useRef, useState } from 'react';
import { voicePlan } from '@/lib/voicePreferences';

export function stripMarkdown(text) {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/#{1,3}\s/g, '')
    .replace(/`(.*?)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\n+/g, ' ')
    .trim();
}

export function useSpeechOutput() {
  const [speaking, setSpeaking] = useState(false);
  const onEndRef = useRef(null);
  const stoppedRef = useRef(false); // true when stop() was called manually
  const tokenRef = useRef(0); // latest speak() call; callbacks of older ones are ignored
  // What she is saying (endedAt null) or said last, and where in it she is
  // (`mark`, the character her voice last reported, at `markAt`), so the mic
  // can tell her own voice coming back through the speaker from the caller's.
  const spokenRef = useRef({ text: '', mark: 0, markAt: null, endedAt: 0 });

  // Call this on a direct user gesture (e.g. clicking the voice button)
  // to unlock the browser's speech synthesis autoplay policy
  const unlock = useCallback(() => {
    if (!window.speechSynthesis) return;
    const utter = new SpeechSynthesisUtterance('');
    utter.volume = 0;
    window.speechSynthesis.speak(utter);
  }, []);

  const speak = useCallback((text, onEnd) => {
    const synth = window.speechSynthesis;
    const clean = stripMarkdown(String(text || ''));
    // Nothing can be played: hand back at once so a voice call keeps going.
    if (!synth || !clean) { onEnd?.(); return; }

    const token = ++tokenRef.current;
    stoppedRef.current = false;
    onEndRef.current = onEnd;
    spokenRef.current = { text: clean, mark: 0, markAt: null, endedAt: null };
    synth.cancel();
    const current = () => token === tokenRef.current && !stoppedRef.current;
    // Finished, or failed to play: either way the call moves on, once.
    const done = () => {
      if (!current()) return; // manual stop or a newer reply — do nothing
      spokenRef.current.endedAt = Date.now();
      setSpeaking(false);
      const cb = onEndRef.current;
      onEndRef.current = null;
      cb?.();
    };

    const doSpeak = () => {
      if (!current()) return;
      // The owner's saved voice and speed, with a warm fallback when that
      // voice is not installed on this device.
      const plan = voicePlan(synth.getVoices());
      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = plan.rate;
      utter.pitch = 1.0;
      utter.volume = 1;
      if (plan.voice) utter.voice = plan.voice;

      utter.onstart = () => {
        if (!current()) return;
        spokenRef.current.markAt = Date.now();
        setSpeaking(true);
      };
      // Voices that report each word keep her place exact; others are timed.
      utter.onboundary = (e) => {
        if (current()) Object.assign(spokenRef.current, { mark: e.charIndex, markAt: Date.now() });
      };
      utter.onend = done;
      utter.onerror = done;

      synth.speak(utter);
    };

    // Voices may load late, or never on some systems: wait up to a second,
    // then speak with the default voice.
    if (synth.getVoices().length > 0) { doSpeak(); return; }
    let begun = false;
    const begin = () => {
      if (begun) return;
      begun = true;
      synth.onvoiceschanged = null;
      doSpeak();
    };
    synth.onvoiceschanged = begin;
    setTimeout(begin, 1000);
  }, []);

  const stop = useCallback(() => {
    if (!window.speechSynthesis) return;
    stoppedRef.current = true; // block any pending onend/onerror callbacks
    onEndRef.current = null;
    if (spokenRef.current.endedAt == null) spokenRef.current.endedAt = Date.now();
    window.speechSynthesis.cancel();
    setTimeout(() => window.speechSynthesis.cancel(), 50);
    setTimeout(() => window.speechSynthesis.cancel(), 150);
    setSpeaking(false);
  }, []);

  const getSpoken = useCallback(() => spokenRef.current, []);

  return { speak, stop, speaking, unlock, getSpoken };
}