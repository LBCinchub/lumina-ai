import React from 'react';
import BrandLogo from '@/components/brand/BrandLogo';

// Landing navbar — LBC Ultra AI wordmark, anchor links, and the primary
// signup CTA. Fixed with a translucent dark backdrop.
export default function LandingNavbar() {
  return (
    <header className="fixed top-0 inset-x-0 z-40 border-b border-white/5 bg-zinc-950/80 backdrop-blur-xl">
      <nav className="max-w-6xl mx-auto flex items-center justify-between px-5 h-20" aria-label="Main">
        <a href="#top" className="flex items-center gap-2.5" aria-label="LBC Ultra AI — Home">
          <BrandLogo size={56} />
          <span className="font-semibold tracking-wide text-base md:text-lg whitespace-nowrap">LBC ULTRA AI</span>
        </a>
        <div className="flex items-center gap-1 md:gap-6">
          <a href="#features" className="hidden sm:inline-block px-2 py-2 text-sm text-zinc-400 hover:text-white transition-colors">
            Features
          </a>
          <a href="#pricing" className="hidden sm:inline-block px-2 py-2 text-sm text-zinc-400 hover:text-white transition-colors">
            Pricing
          </a>
          <button
            onClick={() => window.location.assign('/SignIn')}
            className="ml-1 md:ml-2 px-4 py-2 rounded-full text-sm font-medium text-white bg-gradient-to-r from-pink-500 to-purple-600 hover:opacity-90 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-pink-400"
          >
            Get Started Free
          </button>
        </div>
      </nav>
    </header>
  );
}
