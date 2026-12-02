import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, ShieldCheck, ArrowUpRight } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import { beginConnect } from '@/lib/connectorHandoff';
import StatusBadge from '@/components/connectors/StatusBadge';
import serviceIcon from '@/components/connectors/serviceIcons';

// The in-chat handoff for "connect Gmail". It shows the live state and the
// requested access, then opens the provider's own consent screen behind a
// button the user presses. It never holds or shows a token.
export default function ConnectServiceCta({ serviceId, conversationId }) {
  const [service, setService] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    base44.functions
      .invoke('connectors', { action: 'status', service: serviceId })
      .then((res) => {
        const data = res?.data || res;
        if (!cancelled) setService(data?.service || null);
      })
      .catch(() => {
        if (!cancelled) setError('The connection status could not be checked just now.');
      });
    return () => {
      cancelled = true;
    };
  }, [serviceId]);

  const Icon = serviceIcon(serviceId);
  const label = service?.state === 'needs_reconnect' ? 'Reconnect' : 'Connect';

  const handleConnect = async () => {
    setBusy(true);
    setError(null);
    try {
      await beginConnect(service, conversationId);
    } catch (_) {
      setError(`No authorization page came back for ${service?.name || 'this service'}, so nothing was connected.`);
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 max-w-[520px] rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-foreground/80">
          <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13.5px] font-medium leading-tight">{service?.name || 'Connected service'}</p>
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">
            {service ? service.detail : 'Checking your connection…'}
          </p>
        </div>
        {service && <StatusBadge state={service.state} label={service.state_label} />}
      </div>

      {service?.state === 'unavailable' ? (
        <p className="mt-3 text-[11.5px] leading-snug text-muted-foreground">
          Nothing can be connected here yet. See <Link to="/services" className="font-medium text-primary underline-offset-2 hover:underline">Connected services</Link>.
        </p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {service?.state === 'connected' ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-[11.5px] font-medium text-primary">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> Already connected
              </span>
            ) : (
              <button
                type="button"
                onClick={handleConnect}
                disabled={busy || !service}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full bg-primary px-4 text-[12.5px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {busy && <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                {label} {service?.name || ''}
              </button>
            )}
            <Link
              to="/services"
              className="inline-flex min-h-[34px] items-center gap-1 rounded-full border border-border px-3 text-[12px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              Manage <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <p className="mt-2 text-[10.5px] leading-snug text-muted-foreground/80">
            You approve this on the provider's own page, and you can revoke it any time. LBC AI never shows or stores your tokens.
          </p>
        </>
      )}

      {error && <p className="mt-2 text-[11.5px] leading-snug text-destructive">{error}</p>}
    </div>
  );
}