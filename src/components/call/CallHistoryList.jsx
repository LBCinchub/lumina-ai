import React from 'react';
import { PhoneIncoming, PhoneOutgoing, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';

const STATUS_STYLES = {
  ended: 'text-muted-foreground border-border',
  failed: 'text-destructive border-destructive/40',
  declined: 'text-amber-600 border-amber-500/40',
  active: 'text-primary border-primary/40',
  ringing: 'text-primary border-primary/40',
  dialing: 'text-primary border-primary/40',
  connecting: 'text-primary border-primary/40',
  permission_required: 'text-amber-600 border-amber-500/40',
};

const STATUS_LABELS = {
  ended: 'Ended',
  failed: 'Not placed',
  declined: 'Declined',
  active: 'In call',
  ringing: 'Ringing',
  dialing: 'Dialing',
  connecting: 'Connecting',
  permission_required: 'Permission needed',
};

function when(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export default function CallHistoryList({ calls = [], loading, error, onDelete, deletingId }) {
  if (loading) {
    return <p className="text-[13px] text-muted-foreground">Loading call history…</p>;
  }
  if (error) {
    return <p className="text-[13px] text-destructive">{error}</p>;
  }
  if (!calls.length) {
    return (
      <p className="text-[13px] text-muted-foreground leading-relaxed">
        No calls yet. Once a telephone provider is connected, every call will be listed here with its outcome.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-border/60">
      {calls.map((call) => {
        const Icon = call.direction === 'incoming' ? PhoneIncoming : PhoneOutgoing;
        return (
          <li key={call.id} className="flex items-center gap-3 py-3">
            <Icon className="w-4 h-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden="true" />
            <div className="flex-1 min-w-0">
              <p className="text-[13px] text-foreground/90">
                {call.direction === 'incoming' ? 'Incoming call' : 'Outgoing call'}
                <span className="text-muted-foreground"> · {when(call.started_at || call.created_date)}</span>
              </p>
              {call.error_message && (
                <p className="text-[11.5px] text-muted-foreground truncate">{call.error_message}</p>
              )}
            </div>
            <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] uppercase tracking-[0.08em]', STATUS_STYLES[call.status] || 'text-muted-foreground border-border')}>
              {STATUS_LABELS[call.status] || call.status}
            </span>
            <button
              type="button"
              onClick={() => onDelete(call.id)}
              disabled={deletingId === call.id}
              aria-label="Delete this call record"
              className="shrink-0 w-8 h-8 flex items-center justify-center rounded-lg text-muted-foreground hover:text-destructive hover:bg-accent disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}