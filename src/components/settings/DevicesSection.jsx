import React, { useState, useEffect, useCallback } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import FaceIdConfirmDialog from '@/components/biometric/FaceIdConfirmDialog';

import { Loader2, MonitorSmartphone, RefreshCw, CheckCircle2, XCircle } from 'lucide-react';

// Devices section of Settings — lists this user's enrolled devices and lets
// them revoke one through the server function. Reads are RLS-scoped to this
// account only; the client never writes device records.
export default function DevicesSection() {
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [revokingId, setRevokingId] = useState(null); // device row being revoked
  const [pendingRevoke, setPendingRevoke] = useState(null); // device awaiting Face ID confirmation
  const [showAll, setShowAll] = useState(false); // long device lists start collapsed

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await base44.entities.DeviceKey.list('-created_date', 50);
      setDevices(data);
    } catch (_) {
      setError('Could Not Load Your Devices — Please Try Again.');
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  // Runs after Face ID confirmation. The server verifies the assertion again
  // — the client "verified" state is never trusted on its own.
  const confirmRevoke = async (assertion) => {
    if (!pendingRevoke || revokingId) return false;
    setRevokingId(pendingRevoke.id);
    setError(null);
    let ok = false;
    try {
      const res = await base44.functions.invoke('registerOrVerifyDevice', {
        action: 'revoke',
        device_id: pendingRevoke.id,
        assertion,
        rp_id: window.location.hostname,
      });
      const data = res?.data || res || {};
      if (data.error) {
        setError(data.error);
      } else {
        ok = true;
        await load();
      }
    } catch (err) {
      const serverError = err?.response?.data?.error || err?.data?.error || err?.error;
      setError(serverError || 'Revocation Failed — Please Try Again.');
    }
    setRevokingId(null);
    return ok;
  };

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      <div className="px-4 md:px-5 py-4 border-b border-border flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <MonitorSmartphone className="w-4 h-4 text-pink-400" strokeWidth={1.75} />
          <h2 className="text-sm font-medium">Trusted Devices{devices.length > 0 ? ` (${devices.length})` : ''}</h2>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent/50 transition-colors disabled:opacity-40"
          title="Refresh"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
        </button>
      </div>

      <div className="divide-y divide-border">
        {error && (
          <div className="px-4 md:px-5 py-3 text-[12px] text-destructive">{error}</div>
        )}
        {loading ? (
          <div className="px-4 md:px-5 py-8 flex justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-muted-foreground/50" strokeWidth={1.75} />
          </div>
        ) : devices.length === 0 ? (
          <div className="px-4 md:px-5 py-8 text-center text-[12px] text-muted-foreground">
            No Devices Enrolled Yet — Your Browser Enrolls Automatically When You Sign In.
          </div>
        ) : (
          (showAll ? devices : devices.slice(0, 5)).map(d => (
            <div key={d.id} className="px-4 md:px-5 py-3.5 flex items-center justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-medium truncate">{d.device_name}</span>
                  {d.status === 'Active' ? (
                    <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
                      <CheckCircle2 className="w-3 h-3" strokeWidth={2} /> Active
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full border border-border bg-muted/30 text-muted-foreground">
                      <XCircle className="w-3 h-3" strokeWidth={2} /> Revoked
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-muted-foreground mt-1">
                  First Seen {d.first_seen || '—'} · Last Seen {d.last_seen || '—'}
                </div>
              </div>
              {d.status === 'Active' && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPendingRevoke(d)}
                  disabled={revokingId === d.id}
                  className="text-[12px]"
                >
                  {revokingId === d.id && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Revoke
                </Button>
              )}
            </div>
          ))
        )}
        {!loading && devices.length > 5 && (
          <button onClick={() => setShowAll(v => !v)} aria-expanded={showAll}
            className="w-full px-4 md:px-5 py-3 text-[12px] font-medium text-primary hover:bg-accent/40 transition-colors">
            {showAll ? 'Show fewer devices' : `Show all ${devices.length} devices`}
          </button>
        )}
      </div>

      <FaceIdConfirmDialog
        open={!!pendingRevoke}
        onOpenChange={(o) => { if (!o) setPendingRevoke(null); }}
        action={pendingRevoke ? `Revoke Device ${pendingRevoke.id}` : ''}
        title="Revoke Device"
        description={
          pendingRevoke
            ? `Revoke The Device "${pendingRevoke.device_name}"? It Will No Longer Be Able To Verify.`
            : ''
        }
        confirmLabel="Revoke Device"
        onVerified={confirmRevoke}
      />
    </div>
  );
}