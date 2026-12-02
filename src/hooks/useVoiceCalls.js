import { useCallback, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';

// Owner-scoped call history and the honest attempt path. Every read and write
// goes through the voiceCalls function; nothing here invents a connected call.
export function useVoiceCalls() {
  const [calls, setCalls] = useState([]);
  const [provider, setProvider] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [starting, setStarting] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [settings, setSettings] = useState({ consent_to_ai_disclosure: false, callback_number: '' });
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsError, setSettingsError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await base44.functions.invoke('voiceCalls', { action: 'list' });
      setCalls(Array.isArray(res?.data?.calls) ? res.data.calls : []);
      setProvider(res?.data?.provider || null);
      if (res?.data?.settings) setSettings(res.data.settings);
    } catch {
      setError('Call history could not be loaded. Try again in a moment.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const start = useCallback(async (conversationId) => {
    if (starting) return null;
    setStarting(true);
    setError(null);
    try {
      const res = await base44.functions.invoke('voiceCalls', { action: 'start', direction: 'outgoing', conversation_id: conversationId });
      const call = res?.data?.call || null;
      if (call) setCalls((prev) => [call, ...prev]);
      return { ok: res?.data?.ok === true, call, message: res?.data?.message || '' };
    } catch {
      setError('The call attempt could not be recorded.');
      return null;
    } finally {
      setStarting(false);
    }
  }, [starting]);

  const remove = useCallback(async (callId) => {
    setDeletingId(callId);
    try {
      await base44.functions.invoke('voiceCalls', { action: 'delete', call_id: callId });
      setCalls((prev) => prev.filter((c) => c.id !== callId));
    } catch {
      setError('That call could not be removed.');
    } finally {
      setDeletingId(null);
    }
  }, []);

  const saveSettings = useCallback(async (patch) => {
    setSavingSettings(true);
    setSettingsError(null);
    try {
      const res = await base44.functions.invoke('voiceCalls', { action: 'update_settings', settings: patch });
      const next = res?.data?.settings;
      if (!next) throw new Error('no settings');
      setSettings(next);
      return next;
    } catch (e) {
      const message = e?.response?.data?.error || 'Your call settings could not be saved. Try again.';
      setSettingsError(message);
      return null;
    } finally {
      setSavingSettings(false);
    }
  }, []);

  return {
    calls, provider, loading, error, starting, deletingId, start, remove, reload: load,
    settings, savingSettings, settingsError, saveSettings,
  };
}