import React from 'react';
import { cn } from '@/lib/utils';
import { STATUS_TONE } from '@/lib/emailWorkspace';

// Small status pill shared by the email rows, the draft editor and the in-chat
// card, so "Draft" and "Sent" are always visually distinct.
export default function StatusChip({ status }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10.5px] font-medium uppercase tracking-[0.08em]',
        STATUS_TONE[status?.tone] || STATUS_TONE.muted
      )}
    >
      {status?.label || 'Draft'}
    </span>
  );
}