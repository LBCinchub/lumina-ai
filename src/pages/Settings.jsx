import React from 'react';
import { Link } from 'react-router-dom';
import DevicesSection from '@/components/settings/DevicesSection';
import FaceIdSection from '@/components/biometric/FaceIdSection';
import GmailSection from '@/components/settings/GmailSection';
import MemorySection from '@/components/settings/MemorySection';
import CalendarSection from '@/components/settings/CalendarSection';
import AiModeSection from '@/components/settings/AiModeSection';
import VoiceSection from '@/components/settings/VoiceSection';

// Settings — grouped with a sticky section nav (phase 2 clean), so it is
// not one giant scroll. Connected status lives once in Connected services;
// the Gmail/Calendar cards below are live working checks that link there.
const SECTIONS = [
  { id: 'ai', label: 'AI' },
  { id: 'voice', label: 'Voice' },
  { id: 'security', label: 'Security' },
  { id: 'connected', label: 'Connected' },
  { id: 'memory', label: 'Memory' },
];

function Group({ id, title, children }) {
  return (
    <section id={id} aria-label={title} className="scroll-mt-32 space-y-4">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

export default function Settings() {
  return (
    <div className="flex-1 overflow-y-auto scrollbar-minimal">
      <div className="max-w-2xl mx-auto px-4 md:px-6 py-6 space-y-8 animate-fade-up">
        <div>
          <h1 className="font-serif text-2xl tracking-tight">Settings</h1>
          <p className="text-[12px] text-muted-foreground mt-1">
            Manage How LBC AI Works, Your Account And Your Devices.
          </p>
        </div>

        <nav aria-label="Settings sections" className="sticky top-0 z-10 -mx-4 px-4 md:-mx-6 md:px-6 py-2 bg-background/90 backdrop-blur border-b border-border/60">
          <div className="flex gap-1.5 overflow-x-auto scrollbar-minimal">
            {SECTIONS.map(s => (
              <a key={s.id} href={`#${s.id}`}
                className="shrink-0 min-h-[36px] inline-flex items-center px-3.5 rounded-full border border-border text-[12.5px] text-muted-foreground hover:bg-accent hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                {s.label}
              </a>
            ))}
          </div>
        </nav>

        <Group id="ai" title="AI">
          <AiModeSection />
        </Group>

        <Group id="voice" title="Voice">
          <VoiceSection />
        </Group>

        <Group id="security" title="Security">
          <FaceIdSection />
          <DevicesSection />
        </Group>

        <Group id="connected" title="Connected accounts">
          <p className="text-[12px] text-muted-foreground leading-relaxed">
            Connection status lives in one place:{' '}
            <Link to="/services" className="font-medium text-primary underline-offset-2 hover:underline">Connected services</Link>.
            The Gmail and Calendar cards below check live that each one actually works.
          </p>
          <GmailSection />
          <CalendarSection />
          <Link to="/github" className="block rounded-xl border border-border bg-card px-5 py-4 text-sm hover:bg-accent/40 transition-colors">
            <span className="font-medium">GitHub Connection</span>
            <span className="block text-[12px] text-muted-foreground mt-0.5">Connect Or Check Your Own GitHub Account.</span>
          </Link>
        </Group>

        <Group id="memory" title="Memory">
          <MemorySection />
        </Group>
      </div>
    </div>
  );
}
