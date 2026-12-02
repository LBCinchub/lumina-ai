import { useCallback, useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { disconnectService } from '@/lib/connectorHandoff';
import { startConnect, waitForConnectWindow } from '@/lib/appUserConnect';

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
      const list = Array.isArray(data?.services) ? data.services : [];
      setServices(list);
      return list;
    } catch (err) {
      setError(err?.response?.data?.error || 'The connection directory could not be loaded.');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Connect runs the same consent window Autopilot uses for Gmail: the page
  // stays put, and the directory is re-checked when that window closes.
  // Resolves to the service's freshly verified state.
  const connect = useCallback(
    async (service) => {
      const popup = await startConnect({
        connectorId: service?.connector_id,
        connectAppUser: (id) => base44.connectors.connectAppUser(id),
      });
      await waitForConnectWindow(popup);
      const fresh = await load();
      return (fresh || []).find((item) => item.id === service.id) || null;
    },
    [load]
  );

  const disconnect = useCallback(
    async (service) => {
      await disconnectService(service);
      await load();
    },
    [load]
  );

  return { services, loading, error, reload: load, connect, disconnect };
}