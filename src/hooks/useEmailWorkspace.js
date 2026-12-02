import { useCallback, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { asList } from '@/lib/emailWorkspace';

const ACTIVE_STATUSES = ['queued', 'running', 'awaiting_approval', 'awaiting_input', 'blocked', 'paused'];

// Email items and active agent work for the chat's side panel. Reads are
// RLS-scoped to the signed-in owner; sends go through the existing autopilot
// approval action (hash-bound, expiring, single-use).
export default function useEmailWorkspace(open) {
  const [items, setItems] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [emailRows, activeRows] = await Promise.all([
        base44.entities.AutopilotRun.filter({ kind: 'email' }, '-created_date', 30),
        base44.entities.AutopilotRun.filter({ status: { $in: ACTIVE_STATUSES } }, '-created_date', 20),
      ]);
      setItems(asList(emailRows));
      setTasks(asList(activeRows).filter((r) => r.kind !== 'email'));
      setError('');
    } catch (_) {
      setError('Your email items could not be loaded just now. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    refresh();
    const unsubscribe = base44.entities.AutopilotRun.subscribe(() => refresh());
    return unsubscribe;
  }, [open, refresh]);

  const saveDraft = async (run, fields) =>
    (await base44.functions.invoke('autopilot', { action: 'edit_draft', run_id: run.id, fields })).data;

  const sendDraft = async (run) =>
    (await base44.functions.invoke('autopilot', { action: 'approve', run_id: run.id })).data;

  return { items, tasks, loading, error, refresh, saveDraft, sendDraft };
}