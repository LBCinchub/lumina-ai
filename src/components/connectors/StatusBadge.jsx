import React from 'react';
import { cn } from '@/lib/utils';

const STYLES = {
  connected: 'border-primary/30 bg-primary/10 text-primary',
  needs_reconnect: 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  unknown: 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  not_connected: 'border-border bg-muted text-muted-foreground',
  unavailable: 'border-border bg-transparent text-muted-foreground/80',
};

const DOT = {
  connected: 'bg-primary',
  needs_reconnect: 'bg-amber-500',
  unknown: 'bg-amber-500',
  not_connected: 'bg-muted-foreground/50',
  unavailable: 'bg-muted-foreground/30',
};

export default function StatusBadge({ state, label }) {
  const style = STYLES[state] || STYLES.unknown;
  const dot = DOT[state] || DOT.unknown;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-tight',
        style
      )}
    >
      <span className={cn('w-1.5 h-1.5 rounded-full', dot)} aria-hidden="true" />
      {label}
    </span>
  );
}