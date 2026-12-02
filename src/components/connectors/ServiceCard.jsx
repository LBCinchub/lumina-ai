import React, { useState } from 'react';
import { Check, RefreshCw, ShieldCheck, Lock } from 'lucide-react';
import StatusBadge from './StatusBadge';
import serviceIcon from './serviceIcons';
import { cn } from '@/lib/utils';
import { describeConnectError } from '@/lib/connectorHandoff';
import { notConnectedMessage } from '@/lib/appUserConnect';

const ACTION_LABEL = {
  connected: 'Disconnect',
  needs_reconnect: 'Reconnect',
  not_connected: 'Connect',
  unknown: 'Reconnect',
};

export default function ServiceCard({ service, onConnect, onDisconnect, onRecheck }) {
  const Icon = serviceIcon(service.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const connectable = service.connectable && service.connector_id;

  const run = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(
        service.state === 'connected'
          ? `The connection could not be removed. ${service.name} is unchanged.`
          : describeConnectError(err, service.name)
      );
    } finally {
      setBusy(false);
    }
  };

  // The consent window closes without telling us the outcome, so the fresh
  // server state decides: connected, or a plain explanation that nothing changed.
  const handleConnect = () =>
    run(async () => {
      const fresh = await onConnect(service);
      if (fresh && fresh.state !== 'connected') setError(notConnectedMessage(service.name));
    });

  return (
    <article className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-foreground/80">
          <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="font-serif text-[17px] leading-tight tracking-tight">{service.name}</h3>
            <span className="text-[10.5px] uppercase tracking-[0.12em] text-muted-foreground/70">{service.category}</span>
          </div>
          {service.account && service.state === 'connected' && (
            <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">{service.account}</p>
          )}
        </div>
        <StatusBadge state={service.state} label={service.state_label} />
      </div>

      <p className="text-[13px] leading-relaxed text-muted-foreground">{service.summary}</p>

      <div>
        <p className="mb-1.5 flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-[0.12em] text-muted-foreground/80">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" /> What LBC AI can access
        </p>
        <ul className="space-y-1">
          {service.permissions.map((permission) => (
            <li key={permission} className="flex items-start gap-1.5 text-[12.5px] leading-snug text-foreground/80">
              <Check className="mt-[3px] h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
              <span>{permission}</span>
            </li>
          ))}
        </ul>
      </div>

      {service.state === 'unavailable' && (
        <p className="flex items-start gap-1.5 rounded-lg border border-border bg-muted/50 px-3 py-2 text-[11.5px] leading-snug text-muted-foreground">
          <Lock className="mt-[2px] h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{service.detail}</span>
        </p>
      )}

      {service.state === 'needs_reconnect' && (
        <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11.5px] leading-snug text-amber-800 dark:text-amber-300">
          {service.detail}
        </p>
      )}

      {error && <p className="text-[11.5px] leading-snug text-destructive">{error}</p>}

      <div className="mt-auto flex items-center gap-2 pt-1">
        {connectable && service.state !== 'connected' && (
          <button
            type="button"
            disabled={busy}
            onClick={handleConnect}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-primary px-4 text-[12.5px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {busy && <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            {busy ? 'Connecting…' : (ACTION_LABEL[service.state] || 'Connect')}
          </button>
        )}
        {connectable && service.state === 'connected' && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onDisconnect(service)}
            className={cn(
              'inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-border px-4 text-[12.5px] text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
            )}
          >
            {busy && <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            Disconnect
          </button>
        )}
        {connectable && service.state === 'unknown' && (
          <button
            type="button"
            onClick={() => onRecheck(service)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-border px-3 text-[12.5px] text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Recheck
          </button>
        )}
        {!connectable && (
          <span className="inline-flex min-h-[36px] items-center rounded-full border border-border px-3 text-[12px] text-muted-foreground">
            Owner connection required
          </span>
        )}
      </div>
    </article>
  );
}