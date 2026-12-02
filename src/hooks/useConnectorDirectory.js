import { useCallback, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { beginConnect, disconnectService } from '@/lib/connectorHandoff';

// Loads the server directory (names, permission wording and each service's
// live state for this person) and exposes connect / disconnect.
export default function useConnectorDirectory() {
  const [services, setServices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await base44.functions.invoke('connectors', { action: 'directory' });
      const data = res?.data || res;
      setServices(Array.isArray(data?.services) ? data.services : []);
    } catch (err) {
      setError(err?.response?.data?.error || 'The connection directory could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const connect = useCallback((service, conversationId) => beginConnect(service, conversationId), []);

  const disconnect = useCallback(
    async (service) => {
      await disconnectService(service);
      await load();
    },
    [load]
  );

  return { services, loading, error, reload: load, connect, disconnect };
}