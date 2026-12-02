import React, { useEffect, useState } from 'react';
import { Mail, ListChecks } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import useEmailWorkspace from '@/hooks/useEmailWorkspace';
import EmailItemRow from './EmailItemRow';
import EmailDraftEditor from './EmailDraftEditor';
import SentEmailView from './SentEmailView';
import ActiveAgentWork from './ActiveAgentWork';
import { cn } from '@/lib/utils';
import { isSent } from '@/lib/emailWorkspace';

const serverError = (err, fallback) =>
  err?.response?.data?.error || err?.data?.error || err?.error || err?.message || fallback;

const SCOPES = [
  { id: 'drafts', label: 'Drafts' },
  { id: 'sent', label: 'Sent' },
  { id: 'all', label: 'All' },
];

// The chat's Agent Workspace: email drafts, review, approval and sent history,
// plus active agent work. Kept in its own panel so it never mixes into the
// conversation transcript.
export default function EmailWorkspace({ open, onOpenChange, focusRunId }) {
  const { items, tasks, loading, error, refresh, saveDraft, sendDraft } = useEmailWorkspace(open);
  const [tab, setTab] = useState('email');
  const [scope, setScope] = useState('drafts');
  const [selectedId, setSelectedId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!open) return;
    setActionError('');
    setNotice('');
    if (focusRunId) {
      setTab('email');
      setScope('all');
      setSelectedId(focusRunId);
    }
  }, [open, focusRunId]);

  const drafts = items.filter((r) => !isSent(r) && r.status !== 'cancelled');
  const sent = items.filter(isSent);
  const shown = scope === 'drafts' ? drafts : scope === 'sent' ? sent : items;
  const selected = items.find((r) => r.id === selectedId) || null;

  const handleSave = async (fields) => {
    if (!selected) return;
    setBusy(true);
    setActionError('');
    setNotice('');
    try {
      const res = await saveDraft(selected, fields);
      if (res?.error) setActionError(res.error);
      else setNotice('Saved. The 10-minute review window restarts from now.');
      await refresh();
    } catch (err) {
      setActionError(serverError(err, 'The draft could not be saved. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSend = async () => {
    if (!selected) return;
    setBusy(true);
    setActionError('');
    setNotice('');
    try {
      const res = await sendDraft(selected);
      if (res?.error) setActionError(res.error);
      else setNotice('Sent from your connected Gmail.');
      await refresh();
    } catch (err) {
      setActionError(serverError(err, 'The email was not sent. Review the draft and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto scrollbar-minimal">
        <SheetHeader>
          <SheetTitle>Agent Workspace</SheetTitle>
          <SheetDescription>Email drafts, approvals and active agent work, kept apart from the conversation.</SheetDescription>
        </SheetHeader>

        <Tabs value={tab} onValueChange={setTab} className="mt-4">
          <TabsList className="w-full">
            <TabsTrigger value="email" className="flex-1 gap-1.5">
              <Mail className="h-3.5 w-3.5" aria-hidden="true" /> Email{drafts.length ? ` (${drafts.length})` : ''}
            </TabsTrigger>
            <TabsTrigger value="tasks" className="flex-1 gap-1.5">
              <ListChecks className="h-3.5 w-3.5" aria-hidden="true" /> Tasks{tasks.length ? ` (${tasks.length})` : ''}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="email" className="mt-4">
            {selected ? (
              <div className="space-y-3">
                {isSent(selected) ? (
                  <SentEmailView run={selected} onBack={() => setSelectedId(null)} />
                ) : (
                  <EmailDraftEditor
                    run={selected}
                    onSave={handleSave}
                    onSend={handleSend}
                    onBack={() => setSelectedId(null)}
                    busy={busy}
                    error={actionError}
                    notice={notice}
                  />
                )}
                {isSent(selected) && notice && <p role="status" className="text-[12px] text-muted-foreground">{notice}</p>}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center gap-1 rounded-lg border border-border p-1" role="group" aria-label="Filter Email Items">
                  {SCOPES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={scope === s.id}
                      onClick={() => setScope(s.id)}
                      className={cn(
                        'flex-1 rounded-md px-2 py-1.5 text-[11.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        scope === s.id ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
                {loading && !items.length && <p className="text-xs text-muted-foreground">Loading…</p>}
                {!loading && !shown.length && (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {scope === 'sent'
                      ? 'Nothing sent yet. Sent email stays here with its receipt.'
                      : 'No drafts yet. Ask me in chat to draft an email and it lands here for your review.'}
                  </p>
                )}
                <div className="space-y-2">
                  {shown.map((run) => <EmailItemRow key={run.id} run={run} onSelect={setSelectedId} />)}
                </div>
              </div>
            )}
          </TabsContent>

          <TabsContent value="tasks" className="mt-4">
            <ActiveAgentWork tasks={tasks} loading={loading} />
          </TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}