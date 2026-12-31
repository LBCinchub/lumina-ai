import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Mic, MicOff, PhoneOff, ChevronDown, ChevronUp } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { createLiveVoiceSession } from '@/lib/liveVoiceClient';
import { loadVoice } from '@/lib/lbcVoice';
import { twinInstructions } from '@/lib/lbcSystemPrompt';
import { useWakeLock } from '@/hooks/useWakeLock';
import { readAvatarUrl, subscribeAvatarUrl } from '@/lib/avatarStorage';
import LbcAvatar from '@/components/brand/LbcAvatar';

const CallCtx = createContext(null);
export const useCall = () => useContext(CallCtx);

// Live voice call dock (GPT-Live rebuild, Dec 29 2026).
//
// The old voice stack is gone from the roots: browser SpeechRecognition,
// the mic-restart watchdog, the one-shot TTS replies and the queued-turn
// loop were removed (see the PR body for the full list). The only voice
// path is the live session below: one open mic stream and one open speaker
// stream, server-side turn-taking and barge-in. When the model needs LBC
// data it delegates to the existing chat backend (chatWithLumina), so the
// twin's words in a call are the same words it would type. Text chat is
// the fallback when live voice fails — a plain status line says so, never
// a dead "Listening…".
//
// The dock lives above Routes/Suspense/AppShell, so switching pages never
// unmounts the call: it auto-collapses to the mini pill instead (the
// persistent mini call bar, with status, mute and end). End always ends
// the live session.
//
// Hide and background: the call keeps running while the app is visible
// (WakeLock keeps the screen on). When the app is hidden, locked or
// switched away from, iOS Safari suspends the page and its mic — the call
// cannot be relied on to continue indefinitely in the background, and
// this code does not claim otherwise. What it does: the remote audio
// plays through a real media element (see liveVoiceClient.js), the wake
// lock is re-taken on return, and if the connection died while away the
// call reconnects once automatically when the page is visible again.
//
// Cost controls: signed-in only (the Base44 liveVoiceSession function is
// the only mint path), audio-only, a 30-minute session cap and a
// 5-minute idle timeout (no speech either way ends the call).

const LIVE_SESSION_MAX_MS = 30 * 60 * 1000;
const LIVE_IDLE_MS = 5 * 60 * 1000;
const LIVE_RECONNECT_DELAY_MS = 1500;
const LIVE_SEARCH_HINT = /\b(weather|news|today|current|latest|price|market|search|score|stock)\b/i;

async function mintLiveSession({ sdp, voice, instructions }) {
  let res;
  try {
    res = await base44.functions.invoke('liveVoiceSession', {
      sdp, voice, instructions, surface: 'lumina',
    });
  } catch (err) {
    // On a non-2xx the SDK throws and its message is a bare
    // "Request failed with status code 502" — the function's real reason
    // ("Incorrect API key provided", "model not available", …) rides in
    // the response body. Surface that, like the rest of the app does.
    throw new Error(
      err?.response?.data?.error || err?.data?.error || err?.message || 'Live voice session failed',
    );
  }
  if (!res?.data?.sdpAnswer) throw new Error(res?.data?.error || 'Live voice session failed');
  return res.data; // { sessionId, expiresAt, sdpAnswer, model, voice }
}

// Persistent call dock: lives above Routes/Suspense/AppShell so switching
// pages never unmounts the call. Expanded = a simple square call card
// (avatar, status, mute, end) floating bottom-right; hidden = the mini
// pill above mobile bottom nav. Hiding never ends the call, and mute +
// end stay reachable in both states. The face is the user's own chosen
// avatar when one is set (avatarStorage), else the LBC AI character;
// on error the card grows past the square so the full server reason
// stays readable instead of clipping.
export function CallProvider({ children }) {
  const [active, setActive] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [status, setStatus] = useState('idle'); // 'requesting-mic' | 'connecting' | 'live' | 'reconnecting' | 'ended' | 'error'
  const [callError, setCallError] = useState('');
  const [lastReply, setLastReply] = useState('');
  const activeRef = useRef(false); const mutedRef = useRef(false);
  const convoRef = useRef(null); const bridgeRef = useRef(null); const pendingRef = useRef([]);
  const liveRef = useRef(null); const genRef = useRef(0);
  const lastActivityRef = useRef(0);
  const capTimerRef = useRef(null); const idleTimerRef = useRef(null); const reconnectTimerRef = useRef(null);
  const reconnectsRef = useRef(0);
  const handleConnectionDropRef = useRef(null);
  const location = useLocation(); const navigate = useNavigate();

  // Keeps the screen on while a call is active (re-taken when the page
  // returns). It is not background audio — see the visibility handling below.
  useWakeLock(active);

  // The face in the call card: the user's own chosen avatar (Studio ->
  // Avatar -> Use as My Avatar, stored via avatarStorage) when one is
  // set — the same source the AppShell header reads — with the LBC AI
  // character as the fallback (also on image load failure).
  const [avatarUrl, setAvatarUrl] = useState(() => readAvatarUrl());
  const [avatarFailed, setAvatarFailed] = useState(false);
  useEffect(() => {
    setAvatarUrl(readAvatarUrl());
    return subscribeAvatarUrl((url) => { setAvatarUrl(url); setAvatarFailed(false); });
  }, []);
  const showCustomAvatar = Boolean(avatarUrl) && !avatarFailed;

  const appendTurn = useCallback((msg) => {
    if (bridgeRef.current) bridgeRef.current(msg);
    else pendingRef.current.push(msg);
  }, []);
  const bridgeTurn = useCallback((role, text) => {
    const clean = String(text || '').trim();
    if (!clean) return;
    appendTurn({ id: 'live-' + Date.now() + '-' + Math.random().toString(36).slice(2), role, content: clean, conversation_id: convoRef.current });
  }, [appendTurn]);

  const clearTimers = useCallback(() => {
    for (const r of [capTimerRef, idleTimerRef, reconnectTimerRef]) {
      if (r.current) { clearTimeout(r.current); r.current = null; }
    }
  }, []);

  const endCall = useCallback((message) => {
    genRef.current += 1;
    clearTimers();
    try { liveRef.current?.end(); } catch { /* already ended */ }
    liveRef.current = null;
    activeRef.current = false; mutedRef.current = false;
    setActive(false); setMuted(false); setSpeaking(false);
    setStatus('ended'); setCallError(message || ''); setLastReply('');
  }, [clearTimers]);
  const endCallRef = useRef(endCall); endCallRef.current = endCall;

  const noteActivity = useCallback(() => {
    lastActivityRef.current = Date.now();
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(() => {
      if (activeRef.current && Date.now() - lastActivityRef.current >= LIVE_IDLE_MS) {
        endCallRef.current('Call ended after 5 minutes with no speech. Start a new call any time.');
      }
    }, LIVE_IDLE_MS);
  }, []);

  const armCap = useCallback(() => {
    if (capTimerRef.current) clearTimeout(capTimerRef.current);
    capTimerRef.current = setTimeout(() => {
      endCallRef.current('Call ended after 30 minutes — the live session cap. Start a new call any time.');
    }, LIVE_SESSION_MAX_MS);
  }, []);

  // The delegation answer: the surface's existing chat backend, exactly as
  // Converse calls it. The model speaks the reply via commentary.append;
  // if the channel is gone, the text lands in the chat thread instead.
  // A delegation never throws: a failed chat turns into a short spoken
  // retry line, not a dead call.
  const delegateTurn = useCallback(async (userText) => {
    try {
      if (!convoRef.current) {
        const res = await base44.functions.invoke('createConversation', { title: String(userText || '').slice(0, 40) });
        convoRef.current = (res?.data || res || {}).id || null;
      }
      const result = await base44.functions.invoke('chatWithLumina', {
        conversation_id: convoRef.current, message: userText, file_urls: [], attachments: [],
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        live_search: LIVE_SEARCH_HINT.test(userText),
        explicit_context: { document_ids: [], conversation_ids: [] },
      });
      return result?.data?.content || '';
    } catch {
      return '';
    }
  }, []);

  const openSession = useCallback((gen) => {
    const session = createLiveVoiceSession({
      mintSession: mintLiveSession,
      voice: loadVoice(), // 'lbc_voice' key; nova -> marin via the server map
      instructions: twinInstructions(), // the same twin prompt the text chat uses
      onStatus: (s) => { if (gen === genRef.current) setStatus(s); },
      onAssistantSpeakingChange: (on) => { if (gen === genRef.current) setSpeaking(on); },
      onConnectionStateChange: (cs) => {
        if (gen !== genRef.current) return;
        if (cs === 'failed' || cs === 'disconnected') handleConnectionDropRef.current?.();
      },
      onUserTranscript: (text) => { if (gen !== genRef.current) return; noteActivity(); bridgeTurn('user', text); },
      onAssistantTranscript: (text) => { if (gen !== genRef.current) return; noteActivity(); setLastReply(text); bridgeTurn('assistant', text); },
      onDelegation: async ({ delegationId, userText }) => {
        if (gen !== genRef.current) return;
        noteActivity();
        const reply = (await delegateTurn(userText)) || "Sorry — I didn't catch that. Could you say it again?";
        if (gen !== genRef.current) return;
        const ok = liveRef.current?.appendDelegationResult(delegationId, reply, { speak: true });
        if (!ok) bridgeTurn('assistant', reply);
      },
      onError: ({ message }) => {
        if (gen !== genRef.current) return;
        liveRef.current = null;
        clearTimers();
        setCallError(message || 'Live voice unavailable — type below instead.');
        setStatus('error');
        // The call panel stays open on the plain status line; the text
        // chat is the fallback. End (below) closes the panel.
      },
    });
    liveRef.current = session;
  }, [bridgeTurn, delegateTurn, noteActivity, clearTimers]);

  // One automatic reconnect when the connection drops (for example after
  // the app was hidden or the phone locked). A second drop ends in the
  // plain error line above, not an endless retry loop.
  const handleConnectionDrop = useCallback(() => {
    if (!activeRef.current || reconnectsRef.current >= 1) return;
    reconnectsRef.current += 1;
    setStatus('reconnecting');
    if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
    reconnectTimerRef.current = setTimeout(() => {
      if (!activeRef.current) return;
      const gen = genRef.current;
      try { liveRef.current?.end(); } catch { /* already ended */ }
      liveRef.current = null;
      openSession(gen);
      noteActivity();
    }, LIVE_RECONNECT_DELAY_MS);
  }, [openSession, noteActivity]);
  handleConnectionDropRef.current = handleConnectionDrop;

  const startLiveCall = useCallback((convoId) => {
    if (activeRef.current) return;
    const gen = genRef.current + 1; genRef.current = gen;
    convoRef.current = convoId || null;
    activeRef.current = true; mutedRef.current = false;
    reconnectsRef.current = 0;
    setMuted(false); setCallError(''); setLastReply(''); setSpeaking(false);
    setExpanded(true); setActive(true); setStatus('connecting');
    lastActivityRef.current = Date.now();
    openSession(gen);
    armCap();
    noteActivity();
  }, [openSession, armCap, noteActivity]);

  // Background / return handling. iOS Safari suspends the page (and its
  // mic) when the app is backgrounded or the phone locks, so a call cannot
  // be relied on to continue while away — but while the call is visible
  // the audio keeps playing, and on return we resume playback and
  // reconnect once if the connection died.
  useEffect(() => {
    const onReturn = () => {
      if (!activeRef.current || document.visibilityState !== 'visible') return;
      liveRef.current?.resumeAudio?.();
      const cs = liveRef.current?.getConnectionState?.();
      if (cs === 'disconnected' || cs === 'failed' || cs === 'closed') handleConnectionDropRef.current?.();
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('pageshow', onReturn);
    return () => { document.removeEventListener('visibilitychange', onReturn); window.removeEventListener('pageshow', onReturn); };
  }, []);

  // Auto-collapse (never end) on page switch.
  const firstPath = useRef(location.pathname);
  useEffect(() => { if (location.pathname !== firstPath.current && activeRef.current) setExpanded(false); firstPath.current = location.pathname; }, [location.pathname]);
  useEffect(() => {
    if (!active) return;
    const onKey = (e) => { if (e.key === 'Escape') setExpanded(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  const toggleMute = useCallback(() => {
    if (!activeRef.current) return;
    const next = !mutedRef.current; mutedRef.current = next; setMuted(next);
    liveRef.current?.mute(next);
  }, []);
  const registerBridge = useCallback((fn) => {
    bridgeRef.current = fn;
    if (fn && pendingRef.current.length) { const p = pendingRef.current; pendingRef.current = []; p.forEach(fn); }
    return () => { if (bridgeRef.current === fn) bridgeRef.current = null; };
  }, []);
  const rebind = useCallback((id) => { convoRef.current = id || null; }, []);

  // On error the status line stays a short label — the full server
  // reason renders once, in the alert block below (it used to render in
  // both places at once and overflow the square card).
  const statusText = callError ? 'Live voice unavailable' : muted ? 'Microphone muted' : status === 'requesting-mic' ? 'Allow the microphone…' : status === 'connecting' ? 'Connecting live voice…' : status === 'reconnecting' ? 'Connection dropped — reconnecting…' : status === 'live' ? (speaking ? 'Speaking…' : 'Live — speak freely') : status === 'ended' ? 'Call ended' : 'On call';
  const avatarState = speaking ? 'speaking' : status === 'connecting' || status === 'reconnecting' ? 'thinking' : status === 'live' && !muted ? 'listening' : 'idle';
  // The card/pill face at a given size. The photo avatar stays alive
  // with the call: a speaking pulse + glow ring while the assistant
  // talks, a gentle breathe while listening; muted dimming is applied
  // by the expanded card's wrapper.
  const renderFace = (size) => {
    if (!showCustomAvatar) {
      return <LbcAvatar state={avatarState} size={size} label="LBC AI" className="relative" />;
    }
    return (
      <span
        className={`relative block rounded-full motion-reduce:animate-none ${speaking ? 'animate-lbc-speak' : avatarState === 'listening' ? 'animate-lbc-breathe' : ''}`}
        style={{ width: size, height: size }}
      >
        {speaking && <span className="absolute -inset-1 rounded-full bg-primary/25 animate-lbc-glow motion-reduce:animate-none" aria-hidden="true" />}
        <img
          src={avatarUrl}
          alt="Your avatar"
          width={size}
          height={size}
          onError={() => setAvatarFailed(true)}
          className={`relative rounded-full object-cover ${speaking ? 'ring-2 ring-primary/60' : 'ring-1 ring-border'}`}
          style={{ width: size, height: size }}
        />
      </span>
    );
  };
  const btn = 'min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center border border-border bg-card text-foreground active:scale-95';
  return (
    <CallCtx.Provider value={{ active, expanded, setExpanded, muted, speaking, listening: active && !muted && status === 'live', startLiveCall, endCall, toggleMute, registerBridge, rebind, convoId: () => convoRef.current }}>
      {children}
      {active && (expanded ? (
        <aside role="complementary" aria-label="LBC AI call" className={`fixed right-3 sm:right-5 z-[45] w-[min(92vw,340px)] rounded-3xl border border-border bg-background/95 backdrop-blur shadow-2xl flex flex-col items-center px-5 py-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:bottom-6 ${callError ? 'max-h-[85vh] overflow-y-auto scrollbar-minimal' : 'aspect-square overflow-hidden'}`}>
          <div className="self-stretch flex items-center gap-2">
            <span className="text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground/70 mr-auto">Voice call</span>
            {location.pathname !== '/' && <button type="button" className="min-h-[44px] px-3 rounded-full border border-border text-xs" onClick={() => navigate(convoRef.current ? `/?c=${convoRef.current}` : '/')}>Back to chat</button>}
            <button type="button" aria-expanded="true" aria-label="Hide call" className={btn} onClick={() => setExpanded(false)}><ChevronDown className="w-5 h-5" /></button>
          </div>
          <div className={`relative mt-1 shrink-0 rounded-full ${muted ? 'opacity-40 grayscale' : ''}`}>
            {speaking && <span className="absolute inset-0 rounded-full bg-primary/20 animate-pulse-soft motion-reduce:animate-none" aria-hidden="true" />}
            {renderFace(112)}
          </div>
          <p className="font-serif text-xl mt-2">LBC AI</p>
          <p className="text-sm text-muted-foreground" aria-live="polite">{statusText}</p>
          {callError && (
            <div role="alert" className="px-2 text-center mt-2 shrink-0">
              <p className="text-sm text-destructive break-words whitespace-pre-wrap">{callError}</p>
              <p className="text-xs text-muted-foreground mt-2">Type below instead — the chat is still here.</p>
            </div>
          )}
          {!callError && lastReply && (
            <p className="flex-1 min-h-0 overflow-y-auto scrollbar-minimal px-2 mt-2 text-center text-sm leading-relaxed text-muted-foreground">{lastReply}</p>
          )}
          <div className="flex gap-6 mt-auto pt-3">
            <button type="button" aria-pressed={muted} aria-label={muted ? 'Unmute microphone' : 'Mute microphone'} className={btn + ' w-14 h-14'} onClick={toggleMute}>{muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-4 h-4" />}</button>
            <button type="button" aria-label="End call" className="w-14 h-14 rounded-full flex items-center justify-center bg-destructive text-destructive-foreground active:scale-95" onClick={() => endCall()}><PhoneOff className="w-5 h-5" /></button>
          </div>
        </aside>
      ) : (
        <div role="complementary" aria-label="LBC AI call" className="fixed right-3 z-[45] flex items-center gap-2 rounded-full border border-border bg-background/95 backdrop-blur shadow-2xl pl-2 pr-1 py-1 max-w-[92vw]" style={{ bottom: 'calc(4.5rem + env(safe-area-inset-bottom))' }}>
          {renderFace(36)}
          <span className="text-xs text-muted-foreground truncate max-w-[140px]" aria-live="polite">{callError || lastReply || statusText}</span>
          <button type="button" aria-pressed={muted} aria-label={muted ? 'Unmute microphone' : 'Mute microphone'} className={btn} onClick={toggleMute}>{muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}</button>
          <button type="button" aria-expanded="false" aria-label="Expand call" className={btn} onClick={() => setExpanded(true)}><ChevronUp className="w-4 h-4" /></button>
          <button type="button" aria-label="End call" className="min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center bg-destructive text-destructive-foreground" onClick={() => endCall()}><PhoneOff className="w-4 h-4" /></button>
        </div>
      ))}
    </CallCtx.Provider>
  );
}
