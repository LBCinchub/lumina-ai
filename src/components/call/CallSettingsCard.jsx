import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';

// Consent and number for phone calls. Calling stays unavailable until consent
// is saved, and nothing here pretends a provider exists.
export default function CallSettingsCard({ settings, saving, error, onSave }) {
  const [consent, setConsent] = useState(!!settings?.consent_to_ai_disclosure);
  const [number, setNumber] = useState(settings?.callback_number || '');

  useEffect(() => {
    setConsent(!!settings?.consent_to_ai_disclosure);
    setNumber(settings?.callback_number || '');
  }, [settings?.changed_at, settings?.consent_to_ai_disclosure, settings?.callback_number]);

  const dirty = consent !== !!settings?.consent_to_ai_disclosure || number !== (settings?.callback_number || '');

  return (
    <section aria-labelledby="call-settings-heading" className="rounded-2xl border border-border/70 bg-card/70 px-4 py-4 space-y-4">
      <div className="flex items-start gap-3">
        <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0">
          <h2 id="call-settings-heading" className="text-[14px] font-medium tracking-tight">Call consent</h2>
          <p className="text-[12.5px] text-muted-foreground leading-relaxed mt-1">
            Every call starts by telling the person on the other end that they are speaking with LBC AI. Calls cannot be placed from your account until you allow that.
          </p>
        </div>
      </div>

      <div className="flex items-start justify-between gap-4">
        <label htmlFor="call-consent" className="text-[13px] leading-relaxed">
          Allow calls with an AI disclosure at the start
          <span className="block text-[11.5px] text-muted-foreground mt-0.5">You can turn this off at any time; it stops new calls immediately.</span>
        </label>
        <Switch id="call-consent" checked={consent} onCheckedChange={setConsent} />
      </div>

      <div>
        <label htmlFor="call-number" className="block text-[12px] font-medium mb-1.5">Callback number <span className="text-muted-foreground font-normal">(optional)</span></label>
        <Input
          id="call-number"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          inputMode="tel"
          placeholder="+14155550123"
          className="min-h-[44px]"
        />
        <p className="text-[11.5px] text-muted-foreground mt-1.5 leading-relaxed">
          International format. Kept with your account and never shown to other users.
        </p>
      </div>

      {error && <p role="alert" className="text-[12px] text-destructive">{error}</p>}

      <button
        type="button"
        onClick={() => onSave({ consent_to_ai_disclosure: consent, callback_number: number })}
        disabled={saving || !dirty}
        className="inline-flex items-center min-h-[44px] px-5 rounded-full bg-primary text-primary-foreground text-[13px] font-medium disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {saving ? 'Saving…' : 'Save call settings'}
      </button>
    </section>
  );
}