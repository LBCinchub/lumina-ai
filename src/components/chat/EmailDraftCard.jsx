import React, { useEffect, useState } from 'react';
import { ArrowRight, Mail } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import StatusChip from '@/components/email/StatusChip';
import { emailFields, emailStatus } from '@/lib/emailWorkspace';

// The only trace an email leaves in the conversation: a compact pointer into
// the Agent Workspace, where the draft is reviewed and confirmed.
export default function EmailDraftCard({ runId, onOpen }) {
  const [run, setRun] = useState(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    base44.entities.AutopilotRun.get(runId)
      .then((r) => { if (!cancelled) setRun(r); })
      .catch(() => { if (!cancelled) setMissing(true); });
    return () => { cancelled = true; };
  }, [runId]);

  const fields = emailFields(run);
  const status = run ? emailStatus(run) : { key: 'draft', label: 'Draft', tone: 'draft' };
  const sent = status.key === 'sent';

  return (
    <div className="mt-3 rounded-2xl border border-border bg-card p-3.5">
      <div className="flex items-center gap-2">
        <Mail className="h-4 w-4 text-primary" aria-hidden="true" />
        <span className="text-[12.5px] font-medium">{sent ? 'Email sent' : 'Email draft'}</span>
        <StatusChip status={status} />
      </div>
      {!missing && (
        <p className="mt-1.5 truncate text-[12px] text-muted-foreground">
          To {fields.to || '(No Recipient)'}{fields.subject ? ` · ${fields.subject}` : ''}
        </p>
      )}
      <button
        type="button"
        onClick={() => onOpen?.(runId)}
        className="mt-2.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-primary px-3.5 text-[12.5px] font-medium text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {sent ? 'View In Email Workspace' : 'Review In Email Workspace'}
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}