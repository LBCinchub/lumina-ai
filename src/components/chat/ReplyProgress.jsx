import React, { useEffect, useState } from 'react';
import { Square } from 'lucide-react';
import BrandLogo from '@/components/brand/BrandLogo';

const STAGES = [
  'Reading your context',
  'Thinking it through',
  'Writing the reply',
];

// Honest in-flight state: the reply arrives as one message, so this shows the
// work happening rather than pretending to stream tokens.
export default function ReplyProgress({ onStop }) {
  const [stage, setStage] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setStage((s) => Math.min(s + 1, STAGES.length - 1)), 2600);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="flex items-center gap-3" role="status" aria-live="polite">
      <span className="relative shrink-0">
        <span className="absolute -inset-1.5 rounded-2xl bg-primary/15 animate-pulse-soft motion-reduce:animate-none" aria-hidden="true" />
        <BrandLogo size={26} alt="" className="relative" />
      </span>
      <div className="min-w-0">
        <p className="text-[13px] text-foreground/85">{STAGES[stage]}…</p>
        <div className="flex items-center gap-1 mt-1.5" aria-hidden="true">
          {STAGES.map((label, i) => (
            <span
              key={label}
              className={`h-1 rounded-full transition-all duration-500 ${i <= stage ? 'w-6 bg-primary/70' : 'w-3 bg-border'}`}
            />
          ))}
        </div>
      </div>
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