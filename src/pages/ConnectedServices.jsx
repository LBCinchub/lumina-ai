import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, ShieldCheck, RefreshCw, ArrowRight } from 'lucide-react';
import useConnectorDirectory from '@/hooks/useConnectorDirectory';
import ServiceCard from '@/components/connectors/ServiceCard';
import { cn } from '@/lib/utils';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'connected', label: 'Connected' },
  { id: 'attention', label: 'Needs attention' },
  { id: 'not_connected', label: 'Not connected' },
  { id: 'unavailable', label: 'Unavailable' },
];

const matchesFilter = (service, filter) => {
  if (filter === 'all') return true;
  if (filter === 'attention') return service.state === 'needs_reconnect' || service.state === 'unknown';
  return service.state === filter;
};

export default function ConnectedServices() {
  const { services, loading, error, reload, connect, disconnect } = useConnectorDirectory();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');

  const counts = useMemo(() => {
    const base = { all: services.length, connected: 0, attention: 0, not_connected: 0, unavailable: 0 };
    for (const service of services) {
      if (service.state === 'connected') base.connected += 1;
      else if (service.state === 'unavailable') base.unavailable += 1;
      else if (service.state === 'needs_reconnect' || service.state === 'unknown') base.attention += 1;
      else base.not_connected += 1;
    }
    return base;
  }, [services]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return services.filter((service) => {
      if (!matchesFilter(service, filter)) return false;
      if (!q) return true;
      return (
        service.name.toLowerCase().includes(q) ||
        service.category.toLowerCase().includes(q) ||
        service.summary.toLowerCase().includes(q) ||
        service.capabilities.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [services, filter, query]);

  const handleConnect = (service) => connect(service);
  const handleDisconnect = (service) => disconnect(service);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-minimal">
      <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6 md:px-8 md:pt-10">
        <header className="mb-6">
          <p className="text-[10.5px] uppercase tracking-[0.16em] text-muted-foreground/70">Workspace</p>
          <h1 className="mt-1 font-serif text-3xl tracking-tight md:text-[34px]">Connected services</h1>
          <p className="mt-2 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">
            Connect an account so LBC AI can work with it on your behalf. Each service shows exactly what it would be
            allowed to do before you connect, and anything that sends or writes still waits for your approval.
            This is the one directory for connection status — Settings links here instead of showing a second status.
          </p>
        </header>

        <div className="mb-6 flex items-start gap-2.5 rounded-2xl border border-border bg-muted/40 px-4 py-3">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          <p className="text-[12.5px] leading-relaxed text-muted-foreground">
            A service can only be connected once an owner or workspace admin has registered its OAuth app for this
            workspace. LBC AI never sees your password and never displays or stores provider tokens, so a service marked
            Unavailable needs an owner-level connection, not a personal one.
          </p>
        </div>

        <div className="mb-5 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full md:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/70" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search services"
              aria-label="Search services"
              className="h-10 w-full rounded-full border border-border bg-background pl-9 pr-3 text-[13px] outline-none transition-colors placeholder:text-muted-foreground/70 focus-visible:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring/30"
            />
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                aria-pressed={filter === item.id}
                className={cn(
                  'inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-3 text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  filter === item.id
                    ? 'border-primary/35 bg-primary/10 text-primary'
                    : 'border-border text-muted-foreground hover:bg-accent hover:text-foreground'
                )}
              >
                {item.label}
                <span className="text-[10.5px] tabular-nums opacity-70">{loading || (error && services.length === 0) ? '—' : counts[item.id]}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={reload}
              disabled={loading}
              aria-label="Refresh connection status"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} aria-hidden="true" />
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3">
            <p className="text-[12.5px] text-destructive">{error} Nothing was changed.</p>
            <button
              type="button"
              onClick={reload}
              className="text-[12.5px] font-medium text-primary underline-offset-2 hover:underline"
            >
              Try again
            </button>
          </div>
        )}

        {loading && services.length === 0 ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-[260px] animate-pulse rounded-2xl border border-border bg-muted/40" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-2xl border border-border bg-card px-6 py-12 text-center">
            <p className="text-[13.5px] text-muted-foreground">{error ? 'Connection status is unavailable right now — this does not mean your accounts are disconnected.' : 'No service matches that search.'}</p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setFilter('all');
              }}
              className="mt-2 text-[12.5px] font-medium text-primary underline-offset-2 hover:underline"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visible.map((service) => (
              <ServiceCard
                key={service.id}
                service={service}
                onConnect={handleConnect}
                onDisconnect={handleDisconnect}
                onRecheck={reload}
              />
            ))}
          </div>
        )}

        <div className="mt-8 flex flex-wrap items-center gap-2 text-[12.5px] text-muted-foreground">
          <span>You can also connect a service by asking in chat, for example “connect Gmail”.</span>
          <Link to="/" className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline">
            Open chat <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}