import { useCallback, useRef, useState } from 'react';
import { speakLbcVoice } from '@/lib/lbcVoice';
export function stripMarkdown(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' Code is in the chat. ')
    .replace(/__CONNECT__[a-z0-9_]+__/gi, '')
    .replace(/__(?:AUTOPILOT|VIDEO)__[^\n]*/g, '')
    .replace(/__IMAGE__[\s\S]*?(?:__CAPTION__|$)/g, '')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'the link in chat')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/\|/g, ' ')
    .replace(/[*_~`]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ').trim();
}
export function speechText(text, max = 1400) {
  const clean = stripMarkdown(text);
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return (end > 400 ? cut.slice(0, end + 1) : cut.trim()) + ' Full reply is in the chat.';
}
// Voice-chat output: one clean LBC API warm voice plug only.
export function useSpeechOutput() {
  const [speaking, setSpeaking] = useState(false);
  const onEndRef = useRef(null); const cancelRef = useRef(null);
  const spokenRef = useRef({ text: '', mark: 0, markAt: null, endedAt: 0 });
  const unlock = useCallback(() => {}, []);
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
