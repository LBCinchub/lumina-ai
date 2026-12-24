import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { probeExtension, extensionStatusLabel, EXT_INSTALL_STEPS } from '@/lib/chromeExtension';

// Shared, never-empty extension status. Verifies with a ping, not just
// the content-script flag, so "connected" means the extension answers.
// Fixed min-height + reserved space so the pill never shifts layout.
export function useExtensionStatus() {
  const [state, setState] = useState({ status: 'checking', version: null });
  useEffect(() => {
    let live = true;
    probeExtension().then((s) => { if (live) setState(s); });
    return () => { live = false; };
  }, []);
  return state;
}

export default function ExtensionStatus({ state, showSteps = true, className = '' }) {
  const status = state?.status || 'checking';
  const connected = status === 'connected';
  const checking = status === 'checking';
  return (
    <div className={className}>
      <span
        role="status"
        aria-live="polite"
        className={`inline-flex items-center gap-2 min-h-[36px] px-3.5 py-1.5 rounded-full border text-xs font-medium ${
          connected
            ? 'border-teal-500/50 bg-teal-500/10 text-teal-800 dark:text-teal-200'
            : checking
              ? 'border-border bg-card text-muted-foreground'
              : 'border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-200'
        }`}
      >
        {connected
          ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          : checking
            ? <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden="true" />
            : <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
        {extensionStatusLabel(state || { status: 'checking' })}
      </span>
      {!connected && !checking && showSteps && (
        <details className="text-xs text-muted-foreground mt-2 text-left">
          <summary className="cursor-pointer underline">Install / open LBC Ultra extension — Add to Chrome coming soon</summary>
          <ol className="list-decimal ml-4 mt-1 space-y-1">
            {EXT_INSTALL_STEPS.map((s, i) => <li key={i}>{s}</li>)}
          </ol>
        </details>
      )}
    </div>
  );
}
