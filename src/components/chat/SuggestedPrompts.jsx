import React from 'react';
import { Sparkles, Target, Code2, Compass } from 'lucide-react';

const PROMPTS = [
  {
    icon: Sparkles,
    title: 'Think it through with me',
    prompt: 'Help me think through the decision in front of me right now.',
  },
  {
    icon: Target,
    title: 'Find the real priority',
    prompt: 'Given everything I have going on, what deserves my attention this week?',
  },
  {
    icon: Compass,
    title: 'Pressure-test a plan',
    prompt: 'Pressure-test this plan and tell me where it breaks: ',
  },
  {
    icon: Code2,
    title: 'Build something',
    prompt: 'Help me scope and build the next piece of my product.',
  },
];

// Suggested starting points. Picking one sends it as the first message.
export default function SuggestedPrompts({ onPick }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 w-full max-w-xl">
      {PROMPTS.map((item) => (
        <button
          key={item.title}
          type="button"
          onClick={() => onPick(item.prompt)}
          className="group text-left rounded-2xl border border-border/70 bg-card/70 px-4 py-3.5 hover:border-foreground/25 hover:bg-accent/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <item.icon className="w-4 h-4 text-primary mb-2" strokeWidth={1.75} aria-hidden="true" />
          <p className="text-[13.5px] font-medium tracking-tight text-foreground/90">{item.title}</p>
          <p className="text-[12px] text-muted-foreground mt-1 leading-relaxed line-clamp-2">{item.prompt}</p>
        </button>
      ))}
    </div>
  );
}