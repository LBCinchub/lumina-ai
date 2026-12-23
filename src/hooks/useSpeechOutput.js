import { useCallback, useRef, useState } from 'react';
import { voicePlan, speakHumanly } from '@/lib/humanVoice';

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

// Voice-chat speech output, plugged into the clean human voice
// (src/lib/humanVoice.js): warm voice, natural pauses, interface unchanged.
// Same interface as before: speak / stop / speaking / unlock / getSpoken.
export function useSpeechOutput() {
  const [speaking, setSpeaking] = useState(false);
  const onEndRef = useRef(null);
  const stoppedRef = useRef(false);
  const tokenRef = useRef(0); // latest speak(); older callbacks are ignored
  const cancelRef = useRef(null); // cancels breath pauses between chunks
  // What she is saying (endedAt null) or said last, and where in it she is,
  // so the mic can tell her own voice from the caller's.
  const spokenRef = useRef({ text: '', mark: 0, markAt: null, endedAt: 0 });

  const unlock = useCallback(() => {
    if (!window.speechSynthesis) return;
    const utter = new SpeechSynthesisUtterance('');
    utter.volume = 0;
    window.speechSynthesis.speak(utter);
  }, []);

  const speak = useCallback((text, onEnd) => {
    const synth = window.speechSynthesis;
    const clean = stripMarkdown(String(text || ''));
    if (!synth || !clean) { onEnd?.(); return; }

    const token = ++tokenRef.current;
    stoppedRef.current = false;
    onEndRef.current = onEnd;
    spokenRef.current = { text: clean, mark: 0, markAt: null, endedAt: null };
    cancelRef.current?.();
    synth.cancel();
    const current = () => token === tokenRef.current && !stoppedRef.current;
    const done = () => {
      if (!current()) return;
      spokenRef.current.endedAt = Date.now();
      setSpeaking(false);
      const cb = onEndRef.current;
      onEndRef.current = null;
      cb?.();
    };

    const doSpeak = () => {
      if (!current()) return;
      cancelRef.current = speakHumanly(synth, clean, voicePlan(synth.getVoices()), {
        onChunk: (chunk, charIndex) => {
          if (!current()) return;
          spokenRef.current.mark = chunk.start + charIndex;
          spokenRef.current.markAt = Date.now();
          setSpeaking(true);
        },
        onDone: done,
      });
    };

    // Voices may load late: wait up to a second, then speak anyway.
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
    stoppedRef.current = true;
    cancelRef.current?.();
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
