import React from 'react';
import { Square } from 'lucide-react';
import BrandLogo from '@/components/brand/BrandLogo';

// Shown only while a reply request is genuinely in flight. Stop ends the wait
// here; the server may still finish and save the reply to this thread.
export default function ThinkingIndicator({ onStop }) {
  return (
    <div className="flex gap-3 md:gap-4 items-center" role="status" aria-live="polite">
      <span className="relative shrink-0">
        <span className="absolute -inset-1 rounded-xl bg-primary/20 animate-pulse-soft motion-reduce:animate-none" aria-hidden="true" />
        <BrandLogo size={26} alt="" className="relative" />
      </span>
      <span className="text-[13px] text-muted-foreground">LBC AI Is Working On A Reply…</span>
      {onStop && (
        <button
          type="button"
          onClick={onStop}
          className="ml-auto inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg border border-border text-[12px] text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Square className="w-3 h-3" aria-hidden="true" /> Stop
        </button>
      )}
    </div>
  );
}