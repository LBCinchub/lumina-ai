import React from 'react';
import { Bot, MessageSquare, Smartphone, Image, Zap, LayoutGrid } from 'lucide-react';

const FEATURES = [
  {
    icon: Bot,
    title: 'Agents That Do Tasks',
    description: 'Your digital twin partner does the work — plans the steps, uses its tools, and reports back. It Is Yours Alone, Private And Secure.',
  },
  {
    icon: MessageSquare,
    title: 'Twin Chat',
    description: 'Talk with your twin in the app, With Full Conversation Memory — It Remembers Your Whole Thread.',
  },
  {
    icon: Smartphone,
    title: 'Same Warm Human Voice',
    description: 'Feminine, American, mid-range, warm and smooth — the same sister voice everywhere you talk.',
  },
  {
    icon: Image,
    title: 'LBC Studio With Sound',
    description: 'Create images and videos with rich, audible sound in LBC Studio — Rendered As Real Pictures, Never Code.',
  },
  {
    icon: Zap,
    title: 'Autopilot + Socials',
    description: 'Recurring tasks around the clock, plus your connected social accounts in one place.',
  },
  {
    icon: LayoutGrid,
    title: 'Calm & Organized',
    description: 'Home and Create & Connect — everything in its place, nothing moving around on you.',
  },
];

// Features grid — six cards, one inline SVG icon each.
export default function LandingFeatures() {
  return (
    <section id="features" className="py-20 md:py-28 border-t border-white/5">
      <div className="max-w-6xl mx-auto px-5">
        <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-center">
          Everything Your Agent Needs
        </h2>
        <p className="mt-4 text-zinc-400 text-center max-w-xl mx-auto leading-relaxed">
          One Private Agent. Every Tool It Needs To Think, Create, And Work For You.
        </p>

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(f => (
            <article
              key={f.title}
              className="rounded-2xl border border-white/5 bg-white/[0.02] p-6 lbc-glass-card hover:border-blue-400/40 hover:-translate-y-0.5 transition"
            >
              <span className="inline-flex w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500/15 to-purple-600/15 border border-blue-500/20 items-center justify-center" aria-hidden="true">
                <f.icon className="w-5 h-5 text-blue-400" strokeWidth={1.75} />
              </span>
              <h3 className="mt-4 font-medium">{f.title}</h3>
              <p className="mt-2 text-sm text-zinc-400 leading-relaxed">{f.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
