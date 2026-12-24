import React, { useEffect, useState } from 'react';
import { probeExtension, extensionStatusLabel, EXT_INSTALL_STEPS } from '@/lib/chromeExtension';

// Shared, never-empty extension status. Verifies with a ping, not just
// the content-script flag, so "connected" means the extension answers.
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
  const connected = state?.status === 'connected';
  return (
    <div className={className}>
      <span
        role="status"
        className={`inline-flex items-center gap-2 min-h-[36px] px-3.5 py-1.5 rounded-full border text-xs font-medium ${
          connected
            ? 'border-teal-500/50 bg-teal-500/10 text-teal-700 dark:text-teal-300'
            : 'border-border bg-card text-muted-foreground'
        }`}
      >
        <span aria-hidden="true" className={`w-2 h-2 rounded-full ${connected ? 'bg-teal-500' : 'bg-muted-foreground/50'}`} />
        {extensionStatusLabel(state || { status: 'checking' })}
      </span>
      {!connected && state?.status !== 'checking' && showSteps && (
        <details className="text-xs text-muted-foreground mt-2 text-left">
          <summary className="cursor-pointer underline">Install / open LBC Ultra extension</summary>
          <ol className="list-decimal ml-4 mt-1 space-y-1">
            {EXT_INSTALL_STEPS.map((s, i) => <li key={i}>{s}</li>)}
          </ol>
        </details>
      )}
    </div>
  );
}
