import React from 'react';
import { ChevronRight } from 'lucide-react';
import StatusChip from './StatusChip';
import { emailFields, emailStatus } from '@/lib/emailWorkspace';

export default function EmailItemRow({ run, onSelect }) {
  const fields = emailFields(run);
  const status = emailStatus(run);
  return (
    <button
      type="button"
      onClick={() => onSelect(run.id)}
      className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-left transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <StatusChip status={status} />
            <span className="truncate text-[13px] font-medium">{fields.subject || '(No Subject)'}</span>
          </div>
          <p className="mt-1 truncate text-[11.5px] text-muted-foreground">To {fields.to || '(No Recipient)'}</p>
        </div>
        <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </div>
    </button>
  );
}