import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { PhoneCall, PhoneIncoming, Mic, ShieldAlert, ArrowRight, Download } from 'lucide-react';
import { downloadCsv } from '@/lib/csv';
import CallStage from '@/components/call/CallStage';
import CallHistoryList from '@/components/call/CallHistoryList';
import CallSettingsCard from '@/components/call/CallSettingsCard';
import { useVoiceCalls } from '@/hooks/useVoiceCalls';

// Voice calling. In-app voice chat works today; real telephone calls need a
// provider, so every call control here is honest about what it can do.
export default function CallCenter() {
  const {
    calls, provider, loading, error, starting, deletingId, start, remove,
    settings, savingSettings, settingsError, saveSettings,
  } = useVoiceCalls();
  const [activeCall, setActiveCall] = useState(null);
  const [notice, setNotice] = useState(null);

  const handleStart = async () => {
    const result = await start();
    if (!result) return;
    setActiveCall(result.call);
    setNotice(result.ok ? null : result.message || 'The call did not go out.');
  };

  const exportHistory = () => {
    const rows = [
      ['When', 'Direction', 'Status', 'Duration (s)', 'Detail'],
      ...calls.map((call) => [
        call.started_at || '',
        call.direction,
        call.status,
        call.duration_seconds || 0,
        call.error_message || '',
      ]),
    ];
    downloadCsv(`lbc-calls-${new Date().toISOString().slice(0, 10)}.csv`, rows);
  };

  return (
    <div className="px-4 md:px-8 py-6 md:py-10 max-w-3xl mx-auto space-y-6">
      <header>
        <h1 className="font-serif text-2xl md:text-3xl tracking-tight">Calls</h1>
        <p className="text-[13.5px] text-muted-foreground mt-1.5 leading-relaxed">
          Voice chat with LBC AI runs inside the app. Phone calls need a telephone provider and a verified number.
        </p>
      </header>

      <div className="rounded-2xl border border-amber-500/35 bg-amber-500/5 px-4 py-3.5 flex items-start gap-3">
        <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-[13px] font-medium">{provider?.label || 'No telephone provider connected'}</p>
          <p className="text-[12.5px] text-muted-foreground mt-1 leading-relaxed">
            {provider?.detail || 'Calls cannot connect until a provider, a verified number and an approved call flow are set up.'}
          </p>
        </div>
      </div>

      {notice && (
        <p role="status" className="text-[12.5px] text-muted-foreground">{notice}</p>
      )}

      <CallSettingsCard
        settings={settings}
        saving={savingSettings}
        error={settingsError}
        onSave={saveSettings}
      />

      <CallStage
        call={activeCall}
        provider={provider}
        busy={starting}
        onEnd={() => setActiveCall(null)}
        onDismiss={() => { setActiveCall(null); setNotice(null); }}
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-2xl border border-border/70 bg-card/70 px-4 py-4">
          <div className="flex items-center gap-2 mb-1.5">
            <Mic className="w-4 h-4 text-primary" aria-hidden="true" />
            <h2 className="text-[14px] font-medium tracking-tight">Voice chat in the app</h2>
          </div>
          <p className="text-[12.5px] text-muted-foreground leading-relaxed">
            Talk to LBC AI hands-free in your conversation. Your browser asks for microphone permission the first time.
          </p>
          <Link
            to="/"
            className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] text-primary hover:underline"
          >
            Go to chat <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </section>

        <section className="rounded-2xl border border-border/70 bg-card/70 px-4 py-4">
          <div className="flex items-center gap-2 mb-1.5">
            <PhoneCall className="w-4 h-4 text-primary" aria-hidden="true" />
            <h2 className="text-[14px] font-medium tracking-tight">Outgoing phone call</h2>
          </div>
          <p className="text-[12.5px] text-muted-foreground leading-relaxed mb-3">
            Tries to place a call. With no provider connected it is recorded honestly as not placed.
          </p>
          {!settings?.consent_to_ai_disclosure && (
            <p className="text-[11.5px] text-muted-foreground/85 leading-relaxed mb-3">
              Turn on call consent above to enable calling.
            </p>
          )}
          <button
            type="button"
            onClick={handleStart}
            disabled={starting || !settings?.consent_to_ai_disclosure}
            className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-full bg-primary text-primary-foreground text-[13px] font-medium disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <PhoneCall className="w-4 h-4" aria-hidden="true" />
            {starting ? 'Trying…' : 'Start call'}
          </button>
        </section>

        <section className="rounded-2xl border border-border/70 bg-card/70 px-4 py-4">
          <div className="flex items-center gap-2 mb-1.5">
            <PhoneIncoming className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
            <h2 className="text-[14px] font-medium tracking-tight">Incoming calls</h2>
          </div>
          <p className="text-[12.5px] text-muted-foreground leading-relaxed">
            Incoming calls can only arrive from a connected provider. Until then this stays off, so nothing rings that isn't real.
          </p>
          <p className="mt-3 inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground/80">
            <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" /> Not available yet
          </p>
        </section>
      </div>

      <section className="rounded-2xl border border-border/70 bg-card/70 px-4 py-4">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-[14px] font-medium tracking-tight">Call history</h2>
          <button
            type="button"
            onClick={exportHistory}
            disabled={!calls.length}
            className="inline-flex items-center gap-1.5 min-h-[32px] px-3 rounded-full border border-border text-[12px] text-muted-foreground hover:text-foreground hover:bg-accent disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" /> Export CSV
          </button>
          <Link to="/" className="inline-flex items-center gap-1 text-[12px] text-primary hover:underline">
            Back to chat <ArrowRight className="w-3 h-3" aria-hidden="true" />
          </Link>
        </div>
        <CallHistoryList calls={calls} loading={loading} error={error} onDelete={remove} deletingId={deletingId} />
      </section>

      <section className="rounded-2xl border border-border/70 bg-muted/30 px-4 py-4">
        <h2 className="text-[13.5px] font-medium tracking-tight mb-2">What has to be in place</h2>
        <ul className="space-y-1.5 text-[12.5px] text-muted-foreground list-disc pl-5 leading-relaxed">
          <li>A telephony provider account with outbound and inbound calling enabled.</li>
          <li>A verified phone number owned by the workspace.</li>
          <li>An approved call flow, including an AI disclosure at the start of each call.</li>
          <li>Microphone permission for the in-app voice chat that already works today.</li>
        </ul>
      </section>
    </div>
  );
}