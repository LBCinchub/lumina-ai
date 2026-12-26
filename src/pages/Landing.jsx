import React, { useState } from 'react';
import LandingNavbar from '@/components/landing/LandingNavbar';
import LandingHero from '@/components/landing/LandingHero';
import OpenEnrollmentBanner from '@/components/landing/OpenEnrollmentBanner';
import LandingFeatures from '@/components/landing/LandingFeatures';
import LandingHowItWorks from '@/components/landing/LandingHowItWorks';
import LandingMarket from '@/components/landing/LandingMarket';
import LandingPricing from '@/components/landing/LandingPricing';
import LandingFooter from '@/components/landing/LandingFooter';
import EarlyAccessDialog from '@/components/landing/EarlyAccessDialog';

// Public landing page for signed-out visitors at the app root.
// Premium living space — deep-space backdrop, logo blue/purple nebula glow.
// Only the LBC brand appears here; the $LBC token on Solana is the single
// external mention. Every claim is true today — no fabricated metrics.
export default function Landing() {
  const [earlyAccessPlan, setEarlyAccessPlan] = useState(null);

  return (
    <div className="lbc-dark-surface lbc-space-surface min-h-screen bg-zinc-950 text-zinc-100 font-sans antialiased selection:bg-blue-400/30">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-blue-400 focus:px-4 focus:py-2 focus:text-zinc-950">Skip to content</a>
      <LandingNavbar />
      <main id="main">
        <LandingHero />
        <OpenEnrollmentBanner />
        <LandingFeatures />
        <LandingHowItWorks />
        <LandingMarket />
        <LandingPricing onChoosePlan={setEarlyAccessPlan} />
      </main>
      <LandingFooter />
      {earlyAccessPlan && (
        <EarlyAccessDialog plan={earlyAccessPlan} onClose={() => setEarlyAccessPlan(null)} />
      )}
    </div>
  );
}