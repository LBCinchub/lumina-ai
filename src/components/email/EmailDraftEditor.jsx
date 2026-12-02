import React, { useEffect, useState } from 'react';
import { ArrowLeft, Save, Send } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import StatusChip from './StatusChip';
import { approvalState, canSend, emailFields, emailStatus } from '@/lib/emailWorkspace';

// Review and approval for one draft. Every field is the exact content the
// server approval is bound to; nothing is sent without the confirmation step.
export default function EmailDraftEditor({ run, onSave, onSend, onBack, busy, error, notice }) {
  const server = emailFields(run);
  const [form, setForm] = useState(server);
  const [confirmOpen, setConfirmOpen] = useState(false);
  useEffect(() => { setForm(emailFields(run)); }, [run?.id, run?.approval?.content_hash]);

  const status = emailStatus(run);
  const state = approvalState(run);
  const sendable = canSend(run);
  const dirty = ['to', 'cc', 'subject', 'body'].some((k) => (form[k] || '') !== (server[k] || ''));
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md px-1 py-0.5"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> All Email
      </button>

      <div className="flex items-center gap-2">
        <StatusChip status={status} />
        <span className="text-[11.5px] text-muted-foreground">
          {state === 'open' ? 'Not sent yet. Review and confirm within 10 minutes of the last edit.' : null}
          {state === 'expired' ? 'Review window expired. Save your changes to renew it.' : null}
          {state === 'used' ? 'This approval was already used.' : null}
        </span>
      </div>

      {run.blocked_reason && (
        <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[11.5px] leading-snug text-destructive">
          {run.blocked_reason}
        </p>
      )}

      <div className="space-y-1.5">
        <label htmlFor="email-to" className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">To</label>
        <Input id="email-to" value={form.to} onChange={set('to')} disabled={busy} inputMode="email" autoComplete="off" />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="email-cc" className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Cc</label>
        <Input id="email-cc" value={form.cc} onChange={set('cc')} disabled={busy} placeholder="Optional" autoComplete="off" />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="email-subject" className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Subject</label>
        <Input id="email-subject" value={form.subject} onChange={set('subject')} disabled={busy} autoComplete="off" />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="email-body" className="text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Message</label>
        <Textarea id="email-body" value={form.body} onChange={set('body')} disabled={busy} rows={10} className="resize-y text-[13.5px] leading-relaxed" />
      </div>

      {error && <p role="alert" className="text-[12px] leading-snug text-destructive">{error}</p>}
      {notice && !error && <p role="status" className="text-[12px] leading-snug text-muted-foreground">{notice}</p>}

      <div className="flex flex-wrap items-center gap-2 pb-2">
        <Button size="sm" variant="outline" disabled={busy || !dirty} onClick={() => onSave(form)}>
          <Save className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" /> Save Changes
        </Button>
        <Button size="sm" disabled={busy || !sendable || dirty} onClick={() => setConfirmOpen(true)}>
          <Send className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" /> Approve And Send
        </Button>
        {dirty && <span className="text-[11px] text-muted-foreground">Save your edits before sending.</span>}
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send this email?</AlertDialogTitle>
            <AlertDialogDescription>
              It goes from your connected Gmail to {form.to || 'the recipient'} with the subject “{form.subject || '(No Subject)'}”.
              Sending cannot be undone from LBC AI.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onSend}>Send Email</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}