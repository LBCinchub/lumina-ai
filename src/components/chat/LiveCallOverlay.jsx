import React, { useEffect, useRef } from 'react';
import { Mic, MicOff, PhoneOff } from 'lucide-react';
import LbcAvatar from '@/components/brand/LbcAvatar';
import CallCaption from '@/components/chat/CallCaption';
import CallTypeBox from '@/components/chat/CallTypeBox';
import { useWakeLock } from '@/hooks/useWakeLock';
import { cn } from '@/lib/utils';

export default function LiveCallOverlay({ speaking, listening, isSending, micError, muted, onToggleMute, onRetryMic, transcript, reply, typed, onTypedChange, onSendTyped, onEnd }) {
  const endRef = useRef(null);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;
  // Escape ends the call; focus moves into the overlay and returns on close.
  useEffect(() => {
    const prev = document.activeElement;
    endRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onEndRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (prev && typeof prev.focus === 'function') prev.focus();
    };
  }, []);
  // Keeps the screen on, so a phone does not lock and drop the call while
  // she thinks.
  useWakeLock();
  // Typed turns (mic unavailable) still show Thinking and Speaking. While she
  // thinks the mic keeps listening, so the caller can add to what they said.
  const status = muted
    ? (speaking ? 'Speaking… · Microphone Muted' : 'Microphone Muted')
    : speaking
      ? 'Speaking…'
      : isSending
        ? (micError ? 'Thinking…' : 'Thinking… Still Listening')
        : listening
          ? 'Listening…'
          : micError
            ? 'Microphone Unavailable'
            : 'On call';
  // The orb stays live through the whole turn, thinking pause included.
  const live = speaking || listening || isSending;
  // Her face carries the same state the call is in.
  const avatarState = speaking ? 'speaking' : isSending ? 'thinking' : (listening && !muted) ? 'listening' : 'idle';

  // The screen scrolls when its content is taller than the viewport (small
  // phones, or the keyboard open while typing), so nothing gets cut off.
  return (
    <div className="fixed inset-0 z-50 flex overflow-y-auto overflow-x-hidden bg-background">
      {/* Soft ambient glow */}
      <div className={cn(
        "absolute inset-0 transition-opacity duration-700 pointer-events-none",
        speaking
          ? "opacity-100"
          : "opacity-0"
      )}>
        <div className="absolute inset-0 bg-radial-gradient pointer-events-none" style={{
          background: 'radial-gradient(ellipse 60% 50% at 50% 50%, hsl(var(--accent) / 0.35) 0%, transparent 70%)'
        }} />
      </div>

      <div className="m-auto flex w-full flex-col items-center py-8">
        {/* Lumina orb */}
        <div className="relative flex items-center justify-center mb-10">
          {/* Outer pulse ring */}
          <div className={cn(
            "absolute rounded-full border border-foreground/10 transition-all duration-500 pointer-events-none",
            live ? "w-48 h-48 opacity-100 animate-ping motion-reduce:animate-none" : "w-36 h-36 opacity-0"
          )} style={{ animationDuration: '2s' }} />
          <div className={cn(
            "absolute rounded-full border border-foreground/15 transition-all duration-700 pointer-events-none",
            live ? "w-40 h-40 opacity-100" : "w-28 h-28 opacity-0"
          )} />
          {/* Core */}
          <div className={cn(
            "relative w-28 h-28 rounded-full flex items-center justify-center transition-all duration-500",
            "bg-accent/40 border border-border",
            speaking && "scale-110",
            listening && "scale-105"
          )}>
            <LbcAvatar state={avatarState} size={88} label="LBC AI" />
          </div>
        </div>

        {/* Name */}
        <p className="font-serif text-2xl tracking-tight text-foreground mb-1">LBC AI</p>
        <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground/70 mb-2">In-App Voice Chat · Not A Phone Call</p>

        {/* Status */}
        <div className="flex items-center gap-2 mb-6">
          {live && (
            <span className="flex gap-1">
              {[0, 1, 2].map(i => (
                <span
                  key={i}
                  className="w-1.5 h-1.5 rounded-full bg-foreground/50 animate-pulse-soft"
                  style={{ animationDelay: `${i * 0.2}s` }}
                />
              ))}
            </span>
          )}
          <span className="text-sm text-muted-foreground">{status}</span>
        </div>

        {/* Live captions; when the mic is unavailable, what to do and a box to type instead */}
        <div className="w-full min-h-[5rem] mb-8 flex flex-col items-center gap-4">
          <CallCaption micError={micError} onRetryMic={onRetryMic} transcript={transcript} reply={reply} />
          {micError && (
            <CallTypeBox value={typed} onChange={onTypedChange} onSend={onSendTyped} disabled={isSending} />
          )}
        </div>

        {/* Call controls: mute the mic, or end the call */}
        <div className="flex items-start gap-8">
          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={onToggleMute}
              aria-pressed={!!muted}
              className={cn(
                "w-14 h-14 rounded-full flex items-center justify-center border transition-all duration-150 active:scale-95",
                muted
                  ? "bg-foreground text-background border-foreground"
                  : "bg-card text-foreground border-border hover:bg-accent"
              )}
              aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
            >
              {muted ? <MicOff className="w-5 h-5" strokeWidth={1.75} /> : <Mic className="w-5 h-5" strokeWidth={1.75} />}
            </button>
            <p className="mt-2 text-[10.5px] text-muted-foreground/60 uppercase tracking-[0.14em]">{muted ? 'Muted' : 'Mute'}</p>
          </div>

          <div className="flex flex-col items-center">
            <button
              ref={endRef}
              onClick={onEnd}
              className={cn(
                "w-14 h-14 rounded-full flex items-center justify-center",
                "bg-destructive text-destructive-foreground",
                "hover:bg-destructive/80 active:scale-95 transition-all duration-150",
                "shadow-lg"
              )}
              aria-label="End call"
            >
              <PhoneOff className="w-5 h-5" strokeWidth={1.75} />
            </button>
            <p className="mt-2 text-[10.5px] text-muted-foreground/60 uppercase tracking-[0.14em]">End call</p>
          </div>
        </div>
      </div>
    </div>
  );
}