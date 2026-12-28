import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Mic, MicOff, PhoneOff, ChevronDown, ChevronUp } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { useSpeechInput } from '@/hooks/useSpeechInput';
import { useSpeechOutput, speechText } from '@/hooks/useSpeechOutput';
import { useVoiceOnset } from '@/hooks/useVoiceOnset';
import { useWakeLock } from '@/hooks/useWakeLock';
import { isFiller } from '@/hooks/useCallTurns';
import LbcAvatar from '@/components/brand/LbcAvatar';
import CallCaption from '@/components/chat/CallCaption';
import CallTypeBox from '@/components/chat/CallTypeBox';

const CallCtx = createContext(null);
export const useCall = () => useContext(CallCtx);

// Persistent call dock: lives above Routes/Suspense/AppShell so switching
// pages never unmounts the mic, TTS, or turn logic. Expanded = non-modal
// right side panel; collapsed = mini pill above mobile bottom nav.
export function CallProvider({ children }) {
  const [active, setActive] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [muted, setMuted] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [reply, setReply] = useState('');
  const [typed, setTyped] = useState('');
  const [sending, setSending] = useState(false);
  const activeRef = useRef(false); const mutedRef = useRef(false);
  const convoRef = useRef(null); const sendingRef = useRef(false);
  const bridgeRef = useRef(null); const pendingRef = useRef([]);
  const spokenIdsRef = useRef(new Set()); const genRef = useRef(0);
  const queuedTurnRef = useRef(''); // words said while she was thinking: answered next, never dropped
  const { speak, stop: stopSpeaking, speaking, unlock, getSpoken } = useSpeechOutput();
  const location = useLocation(); const navigate = useNavigate();

  const appendTurn = useCallback((msg) => {
    if (bridgeRef.current) bridgeRef.current(msg);
    else pendingRef.current.push(msg);
  }, []);

  const submitTurn = useCallback(async (raw) => {
    const text = String(raw || '').trim();
    if (!text || !activeRef.current) return;
    if (sendingRef.current) {
      // Continuous conversation: queue what the caller added while she
      // thinks instead of dropping it (and leaving the mic dead).
      if (!isFiller(text)) queuedTurnRef.current = `${queuedTurnRef.current} ${text}`.trim();
      return;
    }
    sendingRef.current = true; setSending(true); setTranscript('');
    const gen = genRef.current;
    // Keep listening while she thinks/speaks so caller can barge in.
    setTimeout(() => { if (activeRef.current && !mutedRef.current) micRef.current?.restart(); }, 300);
    try {
      if (!convoRef.current) {
        const res = await base44.functions.invoke('createConversation', { title: text.slice(0, 40) });
        convoRef.current = (res?.data || res || {}).id || null;
      }
      if (!activeRef.current || gen !== genRef.current) return;
      const now = Date.now();
      appendTurn({ id: 'call-user-' + now, role: 'user', content: text, conversation_id: convoRef.current, fresh: true });
      const result = await base44.functions.invoke('chatWithLumina', {
        conversation_id: convoRef.current, message: text, file_urls: [], attachments: [],
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        live_search: /\b(weather|news|today|current|latest|price|market|search|score|stock)\b/i.test(text),
        explicit_context: { document_ids: [], conversation_ids: [] },
      });
      if (!activeRef.current || gen !== genRef.current) return; // ended mid-turn: no ghost speech
      const content = result?.data?.content || 'I could not get a reply. Try again.';
      const msg = { id: 'call-assistant-' + now, role: 'assistant', content, conversation_id: convoRef.current, fresh: true };
      spokenIdsRef.current.add(msg.id);
      appendTurn(msg);
      setReply(speechText(content));
      speak(content, () => { if (activeRef.current && !mutedRef.current) micRef.current?.restart(); });
    } catch {
      if (activeRef.current && gen === genRef.current) { setReply('That turn did not go through. Say it again or type below.'); if (!mutedRef.current) micRef.current?.restart(); }
    } finally {
      sendingRef.current = false; setSending(false);
      // Answer what was queued while thinking; the new reply's speech
      // replaces the one being talked over. Mic loop stays alive either way.
      const queued = queuedTurnRef.current; queuedTurnRef.current = '';
      if (queued && activeRef.current && gen === genRef.current) {
        stopSpeakingRef.current?.();
        setTimeout(() => submitTurnRef.current?.(queued), 50);
      } else if (activeRef.current && !mutedRef.current) {
        micRef.current?.restart();
      }
    }
  }, [appendTurn, speak]);
  const submitTurnRef = useRef(submitTurn); submitTurnRef.current = submitTurn;
  const stopSpeakingRef = useRef(stopSpeaking); stopSpeakingRef.current = stopSpeaking;

  const mic = useSpeechInput({
    continuous: true, // a call keeps listening turn after turn until hang-up/mute
    onTranscript: (t) => setTranscript(t),
    onAutoSubmit: (t) => submitTurn(t),
    onBargeIn: () => { stopSpeaking(); },
    getSpoken,
  });
  const micRef = useRef(mic); micRef.current = mic;
  useVoiceOnset({ active: active && !muted, speaking, onOnset: () => { micRef.current?.callerStarted(); stopSpeaking(); micRef.current?.restart(); } });
  useWakeLock(active);

  // Watchdog: whatever path a turn took (dropped callback, speech-service
  // hiccup, TTS that never reported done), an unmuted live call must end
  // up listening again. restart() is a no-op while a session is running
  // or after a terminal mic error (that one shows the retry/type box).
  useEffect(() => {
    if (!active || muted) return;
    const id = setInterval(() => { if (activeRef.current && !mutedRef.current) micRef.current?.restart(); }, 2000);
    return () => clearInterval(id);
  }, [active, muted]);

  // Auto-collapse (never end) on page switch.
  const firstPath = useRef(location.pathname);
  useEffect(() => { if (location.pathname !== firstPath.current && activeRef.current) setExpanded(false); firstPath.current = location.pathname; }, [location.pathname]);
  useEffect(() => {
    if (!active) return;
    const onKey = (e) => { if (e.key === 'Escape') setExpanded(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  const startCall = useCallback((convoId) => {
    unlock(); genRef.current++; queuedTurnRef.current = ''; convoRef.current = convoId || null;
    activeRef.current = true; mutedRef.current = false;
    setMuted(false); setReply(''); setTranscript(''); setExpanded(true); setActive(true);
    const gen = genRef.current;
    setTimeout(() => { if (activeRef.current && gen === genRef.current && !mutedRef.current) micRef.current?.start(); }, 100);
  }, [unlock]);
  const endCall = useCallback(() => {
    genRef.current++; queuedTurnRef.current = ''; activeRef.current = false; stopSpeaking(); micRef.current?.stop();
    sendingRef.current = false;
    setActive(false); setMuted(false); mutedRef.current = false;
    setTranscript(''); setReply(''); setTyped(''); setSending(false);
  }, [stopSpeaking]);
  const toggleMute = useCallback(() => {
    if (mutedRef.current) { mutedRef.current = false; setMuted(false); micRef.current?.start(); }
    else { mutedRef.current = true; setMuted(true); micRef.current?.stop(); }
  }, []);
  const registerBridge = useCallback((fn) => {
    bridgeRef.current = fn;
    if (fn && pendingRef.current.length) { const p = pendingRef.current; pendingRef.current = []; p.forEach(fn); }
    return () => { if (bridgeRef.current === fn) bridgeRef.current = null; };
  }, []);
  const rebind = useCallback((id) => { convoRef.current = id || null; }, []);
  const speakExternal = useCallback((msg) => {
    if (!activeRef.current || !msg?.id || spokenIdsRef.current.has(msg.id)) return;
    if (/^(Checking|Opening|Searching|Working on)\b.*…$/.test(String(msg.content || '').trim())) return; // placeholder, final replaces same id
    spokenIdsRef.current.add(msg.id);
    setReply(speechText(msg.content || ''));
    speak(msg.content || '', () => { if (activeRef.current && !mutedRef.current) micRef.current?.restart(); });
  }, [speak]);

  const status = muted ? 'Microphone muted' : speaking ? 'Speaking…' : sending ? 'Thinking…' : mic.listening ? 'Listening…' : mic.error ? 'Microphone unavailable' : 'On call';
  const btn = 'min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center border border-border bg-card text-foreground active:scale-95';
  return (
    <CallCtx.Provider value={{ active, expanded, setExpanded, muted, speaking, listening: mic.listening, startCall, endCall, toggleMute, registerBridge, rebind, speakExternal, convoId: () => convoRef.current }}>
      {children}
      {active && (expanded ? (
        <aside role="complementary" aria-label="LBC AI call" className="fixed right-0 top-0 z-[45] h-full w-[min(92vw,380px)] bg-background/95 backdrop-blur border-l border-border shadow-2xl flex flex-col items-center px-5 py-6 overflow-y-auto">
          <div className="self-end flex gap-2">
            {location.pathname !== '/' && <button type="button" className="min-h-[44px] px-3 rounded-full border border-border text-xs" onClick={() => navigate(convoRef.current ? `/?c=${convoRef.current}` : '/')}>Back to chat</button>}
            <button type="button" aria-expanded="true" aria-label="Collapse call" className={btn} onClick={() => setExpanded(false)}><ChevronDown className="w-5 h-5" /></button>
          </div>
          <LbcAvatar state={speaking ? 'speaking' : sending ? 'thinking' : mic.listening && !muted ? 'listening' : 'idle'} size={88} label="LBC AI" />
          <p className="font-serif text-2xl mt-3">LBC AI</p>
          <p className="text-sm text-muted-foreground mb-4" aria-live="polite">{status}</p>
          <CallCaption micError={mic.error} onRetryMic={() => mic.start()} transcript={mic.listening ? transcript : ''} reply={sending ? '' : reply} />
          {mic.error && <CallTypeBox value={typed} onChange={setTyped} disabled={sending} onSend={() => { const t = typed; setTyped(''); submitTurn(t); }} />}
          <div className="flex gap-6 mt-auto pt-6">
            <button type="button" aria-pressed={muted} aria-label={muted ? 'Unmute microphone' : 'Mute microphone'} className={btn + ' w-14 h-14'} onClick={toggleMute}>{muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}</button>
            <button type="button" aria-label="End call" className="w-14 h-14 rounded-full flex items-center justify-center bg-destructive text-destructive-foreground active:scale-95" onClick={endCall}><PhoneOff className="w-5 h-5" /></button>
          </div>
        </aside>
      ) : (
        <div role="complementary" aria-label="LBC AI call" className="fixed right-3 z-[45] flex items-center gap-2 rounded-full border border-border bg-background/95 backdrop-blur shadow-2xl pl-2 pr-1 py-1 max-w-[92vw]" style={{ bottom: 'calc(4.5rem + env(safe-area-inset-bottom))' }}>
          <LbcAvatar state={speaking ? 'speaking' : 'idle'} size={36} label="LBC AI" />
          <span className="text-xs text-muted-foreground truncate max-w-[140px]" aria-live="polite">{reply || status}</span>
          <button type="button" aria-pressed={muted} aria-label={muted ? 'Unmute microphone' : 'Mute microphone'} className={btn} onClick={toggleMute}>{muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}</button>
          <button type="button" aria-expanded="false" aria-label="Expand call" className={btn} onClick={() => setExpanded(true)}><ChevronUp className="w-4 h-4" /></button>
          <button type="button" aria-label="End call" className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center bg-destructive text-destructive-foreground" onClick={endCall}><PhoneOff className="w-4 h-4" /></button>
        </div>
      ))}
    </CallCtx.Provider>
  );
}
