import React, { useEffect, useState } from 'react';
import { Check, ChevronDown, Sparkles } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { base44 } from '@/api/base44Client';
import { cn } from '@/lib/utils';

const FALLBACK_MODES = [
  { id: 'companion', label: 'Companion', blurb: 'Warm, personal, context-aware.' },
  { id: 'strategist', label: 'Strategist', blurb: 'Decisions, trade-offs, next move.' },
  { id: 'builder', label: 'Builder', blurb: 'Specs, systems, working code.' },
  { id: 'researcher', label: 'Researcher', blurb: 'Evidence, sources, briefings.' },
  { id: 'coach', label: 'Coach', blurb: 'Focus, habits, accountability.' },
];

// Assistant mode selector. The saved preference is the server's record; the
// picker only ever displays what that record says.
export default function AssistantModePicker({ className }) {
  const [modes, setModes] = useState(FALLBACK_MODES);
  const [modeId, setModeId] = useState('companion');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    base44.functions.invoke('chatPreferences', { action: 'get' })
      .then((res) => {
        if (!alive) return;
        const data = res?.data || {};
        if (Array.isArray(data.modes) && data.modes.length) setModes(data.modes);
        if (data.preferences?.mode_id) setModeId(data.preferences.mode_id);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  const choose = async (id) => {
    if (id === modeId || saving) return;
    const previous = modeId;
    setModeId(id);
    setOpen(false);
    setSaving(true);
    setError(null);
    try {
      const res = await base44.functions.invoke('chatPreferences', { action: 'update', preferences: { mode_id: id } });
      setModeId(res?.data?.preferences?.mode_id || id);
    } catch {
      setModeId(previous);
      setError('Mode could not be saved');
    } finally {
      setSaving(false);
    }
  };

  const current = modes.find((m) => m.id === modeId) || modes[0];

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 min-h-[34px] px-2.5 rounded-full border border-border/70 bg-card/60 text-[12px] text-foreground/85 hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Assistant mode: ${current?.label || 'Companion'}`}
          >
            <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
            <span>{current?.label || 'Companion'}</span>
            <ChevronDown className="w-3 h-3 opacity-60" aria-hidden="true" />
          </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-1.5">
          <p className="px-2 py-1.5 text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground/70">Assistant mode</p>
          {modes.map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => choose(mode.id)}
              className={cn(
                'w-full text-left flex items-start gap-2 rounded-lg px-2 py-2 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                mode.id === modeId && 'bg-accent/60'
              )}
            >
              <span className="flex-1 min-w-0">
                <span className="block text-[13px] font-medium">{mode.label}</span>
                <span className="block text-[11.5px] text-muted-foreground leading-snug">{mode.blurb}</span>
              </span>
              {mode.id === modeId && <Check className="w-3.5 h-3.5 mt-0.5 text-primary shrink-0" aria-hidden="true" />}
            </button>
          ))}
        </PopoverContent>
      </Popover>
      {saving && <span className="text-[11px] text-muted-foreground">Saving…</span>}
      {error && <span className="text-[11px] text-destructive">{error}</span>}
    </div>
  );
}