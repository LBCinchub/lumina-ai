import React from 'react';
import ChatPreview from './ChatPreview';
import BrandLogo from '@/components/brand/BrandLogo';

// Hero — headline, subheadline, both CTAs, and the product preview mock.
// Soft blue/purple glows behind restrained dark content.
export default function LandingHero() {
  return (
    <section id="top" className="relative overflow-hidden pt-32 pb-20 md:pt-40 md:pb-28">
      {/* Ambient brand glows */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 -left-40 w-[480px] h-[480px] rounded-full bg-blue-500/20 blur-[120px]" />
        <div className="absolute top-20 -right-40 w-[480px] h-[480px] rounded-full bg-purple-500/20 blur-[120px]" />
      </div>

      <div className="relative max-w-6xl mx-auto px-5 grid gap-12 lg:grid-cols-2 lg:items-center lg:gap-10">
        <div className="text-center lg:text-left">
          <div className="mb-6 flex flex-col items-center lg:items-start gap-3"><BrandLogo size={128} /><span className="text-2xl font-semibold tracking-wide">LBC Ultra AI</span></div>
          <h1 className="text-4xl sm:text-5xl md:text-6xl font-semibold tracking-tight leading-[1.08]">
            Meet Your Digital Twin{' '}
            <span className="bg-gradient-to-r from-blue-300 to-purple-300 bg-clip-text text-transparent">
              Partner.
            </span>
          </h1>
          <p className="mt-6 text-base md:text-lg text-zinc-400 leading-relaxed max-w-xl mx-auto lg:mx-0">
            Your calm, organized digital twin partner — with the same warm human voice, able to do tasks for you — Chat With It Anywhere, Even On Your Phone Through Telegram.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-3">
            <button
              onClick={() => window.location.assign('/SignIn')}
              className="w-full sm:w-auto px-6 py-3 rounded-full text-sm font-medium text-zinc-950 font-semibold bg-gradient-to-r from-blue-300 to-purple-300 hover:opacity-90 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              Get Started Free
            </button>
            <a
              href="#pricing"
              className="w-full sm:w-auto px-6 py-3 rounded-full text-sm font-medium text-zinc-200 border border-white/15 hover:border-white/30 hover:text-white transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              View Plans
            </a>
          </div>
          <nav aria-label="LBC entry points" className="mt-6 flex flex-wrap items-center justify-center lg:justify-start gap-2 text-sm">
            <a className="lbc-entry-chip" href="/SignIn">LBC Ultra Chat</a>
            <a className="lbc-entry-chip" href="/browser">Browser Agent</a>
            <a className="lbc-entry-chip" href="/github">GitHub</a>
            <a className="lbc-entry-chip" href="#market">Market</a>
          </nav>
        </div>

        <ChatPreview />
      </div>
    </section>
  );
}
