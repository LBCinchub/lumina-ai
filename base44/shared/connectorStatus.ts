// Per-service connection state for the signed-in person. A saved connection is
// only "connected" when the provider's own identity endpoint accepts it.
// Tokens never leave this module: only state, the provider-reported account
// label and a plain-language detail are returned.
import { SERVICES, serviceById, unavailableReason, publicService } from './connectorCatalog.ts';
import type { Service } from './connectorCatalog.ts';
import { probeConnection } from './connectionProbe.ts';

export type ServiceState = 'connected' | 'not_connected' | 'needs_reconnect' | 'unknown' | 'unavailable';

export const STATE_LABEL: Record<ServiceState, string> = {
  connected: 'Connected',
  not_connected: 'Not connected',
  needs_reconnect: 'Needs reconnect',
  unknown: 'Could not verify',
  unavailable: 'Unavailable',
};

function mapProbe(state: string): ServiceState {
  if (state === 'connected') return 'connected';
  if (state === 'needs_reconnect') return 'needs_reconnect';
  if (state === 'missing') return 'not_connected';
  return 'unknown';
}

export async function serviceStatus(base44: any, service: Service) {
  if (service.mode !== 'app_user' || !service.connector_id || !service.probe) {
    return publicService(service, {
      state: 'unavailable' as ServiceState,
      state_label: STATE_LABEL.unavailable,
      account: null,
      detail: unavailableReason(service),
      connectable: false,
    });
  }
  const probe: any = await probeConnection(base44, service.probe).catch(() => ({ state: 'unknown', reason: 'lookup_failed' }));
  // No readable connection means none is usable: the platform rejects the
  // lookup when the person has not connected yet, so it is not "connected".
  const state = probe.reason === 'lookup_failed' ? 'not_connected' : mapProbe(probe.state);
  const detail =
    state === 'connected'
      ? 'Verified with the provider just now.'
      : state === 'needs_reconnect'
        ? 'The provider rejected the saved connection (it expired or was revoked). Reconnect to use it again.'
        : state === 'not_connected'
          ? 'No usable connection for your account yet.'
          : 'The provider could not be reached just now, so this is not treated as connected.';
  return publicService(service, {
    state,
    state_label: STATE_LABEL[state],
    account: (probe as any).login || null,
    detail,
    connectable: true,
  });
}

export async function directory(base44: any) {
  return Promise.all(SERVICES.map((service) => serviceStatus(base44, service)));
}

export function resolveService(idOrName: string): Service | null {
  return serviceById(String(idOrName || '').trim().toLowerCase());
}