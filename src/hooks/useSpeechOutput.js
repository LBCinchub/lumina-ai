import { useCallback, useRef, useState } from 'react';
import { speakLbcVoice, unlockLbcVoice } from '@/lib/lbcVoice';
export function speechText(text) {
  return stripMarkdown(String(text||'')
    .replace(/__IMAGE__[\s\S]*$/,'').replace(/__(AUTOPILOT|CONNECT|EMAIL)__\S*/g,' ').replace(/__VIDEO__\S+/g,'').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/```[\s\S]*?```/g,' ')
    .replace(/https?:\/\/\S+/g,' ').replace(/^\|.*\|$/gm,' ')
    .replace(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu,' '));
}
export function stripMarkdown(text) {
  return text.replace(/\*\*(.*?)\*\*/g, '$1').replace(/\*(.*?)\*/g, '$1')
    .replace(/#{1,3}\s/g, '').replace(/`(.*?)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\n+/g, ' ').trim();
}
// Voice-chat output: one clean LBC API warm voice plug only.
export function useSpeechOutput() {
  const [speaking, setSpeaking] = useState(false);
  const onEndRef = useRef(null); const cancelRef = useRef(null);
  const spokenRef = useRef({ text: '', mark: 0, markAt: null, endedAt: 0 });
  const unlock = useCallback(() => unlockLbcVoice(), []);
  const speak = useCallback((text, onEnd) => {
    const clean = speechText(text);
    if (!clean) { onEnd?.(); return; }
    cancelRef.current?.();
    onEndRef.current = onEnd;
    spokenRef.current = { text: clean, mark: 0, markAt: null, endedAt: null };
    setSpeaking(true);
    cancelRef.current = speakLbcVoice(clean, {
      onStart: () => { spokenRef.current.markAt = Date.now(); },
      onDone: () => {
        spokenRef.current.endedAt = Date.now(); setSpeaking(false);
        const cb = onEndRef.current; onEndRef.current = null; cb?.();
      },
    });
  }, []);
  const stop = useCallback(() => {
    cancelRef.current?.(); onEndRef.current = null;
    if (spokenRef.current.endedAt == null) spokenRef.current.endedAt = Date.now();
    setSpeaking(false);
  }, []);
  const getSpoken = useCallback(() => spokenRef.current, []);
  return { speak, stop, speaking, unlock, getSpoken };
}

// unmount cleanup handled by caller stop(); speaking flag cleared on done/stop
