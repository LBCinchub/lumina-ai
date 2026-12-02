import React from 'react';
import { PhoneOff, PhoneOutgoing, PhoneIncoming, AlertTriangle, Loader2, CheckCircle2, MicOff } from 'lucide-react';
import { cn } from '@/lib/utils';

const STAGES = {
  permission_required: { label: 'Permission needed', copy: 'Your browser has not allowed the microphone yet.', icon: MicOff, tone: 'warn' },
  dialing: { label: 'Dialing', copy: 'The call is being placed.', icon: PhoneOutgoing, tone: 'live' },
  ringing: { label: 'Ringing', copy: 'Waiting for an answer.', icon: PhoneIncoming, tone: 'live' },
  connecting: { label: 'Connecting', copy: 'Setting up the call.', icon: Loader2, tone: 'live' },
  active: { label: 'In call', copy: 'The call is connected.', icon: CheckCircle2, tone: 'live' },
  ended: { label: 'Call ended', copy: 'This call is over.', icon: PhoneOff, tone: 'done' },
  declined: { label: 'Declined', copy: 'The call was not answered.', icon: PhoneOff, tone: 'warn' },
  failed: { label: 'Call not placed', copy: 'This call did not connect.', icon: AlertTriangle, tone: 'bad' },
};

const TONES = {
  live: 'border-primary/40 bg-primary/5',
  done: 'border-border bg-card',
  warn: 'border-amber-500/40 bg-amber-500/5',
  bad: 'border-destructive/40 bg-destructive/5',
};

const LIVE = ['dialing', 'ringing', 'connecting', 'active'];

// The call screen for whatever state a call record is actually in. States that
// need a provider (dialing, ringing, active) are only reachable from a real
// provider event, never fabricated here.
export default function CallStage({ call, provider, busy, onEnd, onDismiss }) {
  if (!call) return null;
  const stage = STAGES[call.status] || STAGES.failed;
  const Icon = stage.icon;
  const live = ['dialing', 'ringing', 'connecting', 'active'].includes(call.status);
  // Only a call that is genuinely in progress can be ended from here.
  const canEnd = live && typeof onEnd === 'function';

  const iconTone = stage.tone === 'bad'
    ? 'text-destructive'
    : stage.tone === 'warn'
      ? 'text-amber-600'
      : 'text-primary';

  return (
    <section aria-live="polite" className={cn('rounded-3xl border px-5 py-6 md:px-7 md:py-7', TONES[stage.tone])}>
      <div className="flex items-start gap-4">
        <span className="relative shrink-0 w-12 h-12 rounded-2xl border border-border/70 bg-background/70 flex items-center justify-center">
          {live && <span className="absolute inset-0 rounded-2xl bg-primary/20 animate-pulse-soft motion-reduce:animate-none" aria-hidden="true" />}
          <Icon
            className={cn(
              'w-5 h-5 relative',
              stage.tone === 'bad' ? 'text-destructive' : stage.tone === 'warn' ? 'text-amber-600' : 'text-primary',
              call.status === 'connecting' && 'animate-spin'
            )}
            aria-hidden="true"
          />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground/70">
            {call.direction === 'incoming' ? 'Incoming' : 'Outgoing'}
          </p>
          <h2 className="font-serif text-xl tracking-tight mt-0.5">{stage.label}</h2>
          <p className="text-[12.5px] text-muted-foreground leading-relaxed mt-1.5">
            {call.error_message || stage.copy}
          </p>
          <div className="flex flex-wrap gap-2 mt-3">
            {canEnd && (
              <button
                type="button"
                onClick={onEnd}
                disabled={busy}
                className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-full bg-destructive text-destructive-foreground text-[13px] font-medium disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <PhoneOff className="w-4 h-4" aria-hidden="true" /> End call
              </button>
            )}
            <button
              type="button"
              onClick={onDismiss}
              className="inline-flex items-center min-h-[40px] px-4 rounded-full border border-border text-[13px] hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Dismiss
            </button>
          </div>
          {provider && !provider.configured && (
            <p className="mt-3 text-[11.5px] text-muted-foreground/80 leading-relaxed">{provider.detail}</p>
          )}
        </div>
      </div>
    </section>
  );
}