import React from 'react';
import { ArrowLeft, CheckCheck } from 'lucide-react';
import StatusChip from './StatusChip';
import { emailFields, emailStatus } from '@/lib/emailWorkspace';

// A sent item is read-only: the receipt is the only proof of what left the
// account, so nothing here is editable.
export default function SentEmailView({ run, onBack }) {
  const fields = emailFields(run);
  const status = emailStatus(run);
  const receipt = run.receipt || {};
  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-[12px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> All Email
      </button>

      <div className="flex items-center gap-2">
        <StatusChip status={status} />
        <span className="text-[11.5px] text-muted-foreground">Read-only. This email has already left your account.</span>
      </div>

      <div className="rounded-xl border border-border bg-muted/40 p-3 text-[12px] text-muted-foreground">
        <div className="flex items-start gap-1.5">
          <CheckCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
          <div className="space-y-0.5">
            <p>{run.final_summary || 'Sent from your connected Gmail.'}</p>
            {receipt.external_id && <p>Message {receipt.external_id}</p>}
            {receipt.at && <p>{new Date(receipt.at).toLocaleString()}</p>}
          </div>
        </div>
      </div>

      <div className="space-y-1">
        <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">To</p>
        <p className="text-[13px] break-words">{fields.to || '(No Recipient)'}</p>
      </div>
      {fields.cc && (
        <div className="space-y-1">
          <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Cc</p>
          <p className="text-[13px] break-words">{fields.cc}</p>
        </div>
      )}
      <div className="space-y-1">
        <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Subject</p>
        <p className="text-[13px] break-words">{fields.subject || '(No Subject)'}</p>
      </div>
      <div className="space-y-1">
        <p className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Message</p>
        <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-foreground/90">{fields.body}</p>
      </div>
    </div>
  );
}