import React from 'react';

// Market / token entry point. Honest by design: no live price is shown
// here, so nothing stale or invented is presented as market data.
export default function LandingMarket() {
  return (
    <section id="market" className="py-20 md:py-28 border-t border-white/5" aria-labelledby="market-heading">
      <div className="max-w-6xl mx-auto px-5">
        <div className="lbc-glass-card rounded-3xl border border-blue-400/20 p-6 sm:p-10 grid gap-8 md:grid-cols-[1.4fr_1fr] md:items-center">
          <div>
            <p className="text-[11px] uppercase tracking-[0.18em] text-blue-300">Market</p>
            <h2 id="market-heading" className="mt-3 text-3xl md:text-4xl font-semibold tracking-tight">The $LBC token lives on Solana</h2>
            <p className="mt-4 text-zinc-400 leading-relaxed max-w-xl">
              LBC is the brand across the Hub, Ultra, browser agent and services.
              Lumina is only the token name. Check the official links inside LBC
              before buying or connecting a wallet — never trust a copied address.
            </p>
          </div>
          <div className="flex flex-col gap-3">
            <a href="/SignIn" className="rounded-full bg-gradient-to-r from-blue-400 to-purple-400 px-6 py-3 text-center text-sm font-semibold text-zinc-950 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300">Open LBC Hub</a>
            <a href="#pricing" className="rounded-full border border-blue-400/30 px-6 py-3 text-center text-sm text-blue-200 hover:border-blue-300/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-300">View plans</a>
            <p className="text-xs text-zinc-500 text-center">No live price shown here — verify market data at the source.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
