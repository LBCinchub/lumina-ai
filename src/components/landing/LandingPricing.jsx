import React from 'react';
import { cn } from '@/lib/utils';


// Limited-time promo: full access free for signed-in/email users until the
// end of Jan 2, 2027 (America/Toronto); paid plans return after. Keep in
// sync with PROMO_FREE_UNTIL in base44/shared/tiers.ts.
const PROMO_FREE_UNTIL = '2027-01-03T04:59:59.999Z';
const PROMO_ACTIVE = Date.now() <= Date.parse(PROMO_FREE_UNTIL);

const PLANS = [
  {
    name: 'Free',
    price: '$0',
    period: '',
    features: ['Up To 10 LBC AI Agents', 'Unlimited Daily Messages', 'Up To 10 Autopilot Tasks Per Agent', 'Google, Gmail And Calendar Connect'],
    cta: 'Get Started Free',
    highlight: false,
    badge: null,
  },
  {
    name: 'LBC AI Superagent',
    price: '$40',
    regularPrice: '$40',
    period: '',
    features: [
      'Up To 10 Agents',
      'Phone Connect Through Telegram',
      'Expanded Autopilot',
      'Expanded Memory',
    ],
    cta: 'Get Started Free',
    highlight: true,
    badge: 'Most Popular',
  },
  {
    name: 'LBC AI Ultra',
    price: '$100',
    regularPrice: '$100',
    period: '',
    features: [
      'Everything In Superagent',
      'All Workspaces — Chat, Build, Knowledge, Projects',
      'The Highest Limits',
      'Priority AI',
    ],
    cta: 'Get Started Free',
    highlight: false,
    badge: 'Full Access',
  },
];

// Pricing — three plan cards. The Free CTA goes to real signup; paid CTAs open
// the honest early-access dialog — payments are NOT connected yet, so nothing
// ever simulates a checkout.
export default function LandingPricing({ onChoosePlan }) {
  return (
    <section id="pricing" className="py-20 md:py-28 border-t border-white/5">
      <div className="max-w-6xl mx-auto px-5">
        <h2 className="text-3xl md:text-4xl font-semibold tracking-tight text-center">
          {PROMO_ACTIVE ? 'Free Everything Until Jan 2, 2027' : 'Pricing'}
        </h2>
        <p className="mt-4 text-zinc-400 text-center max-w-xl mx-auto leading-relaxed">
          {PROMO_ACTIVE
            ? 'Sign In With Email And Enjoy Full Access Free Until Jan 2, 2027. Paid Plans Return After That — Superagent $40/Month, Ultra $100/Month.'
            : 'Superagent $40/Month · Ultra $100/Month.'}
        </p>

        <div className="mt-12 grid gap-4 md:grid-cols-3 md:gap-6 items-stretch">
          {PLANS.map(plan => (
            <article
              key={plan.name}
              className={cn(
                'relative flex flex-col rounded-2xl p-6',
                plan.highlight
                  ? 'border border-blue-500/40 bg-gradient-to-b from-blue-500/10 to-purple-600/10 shadow-[0_0_32px_rgba(19,96,231,0.12)]'
                  : 'border border-white/5 bg-white/[0.02]'
              )}
            >
              {plan.badge && (
                <span
                  className={cn(
                    'absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-[10px] font-semibold uppercase tracking-wider whitespace-nowrap',
                    plan.highlight
                      ? 'bg-gradient-to-r from-blue-500 to-purple-600 text-white'
                      : 'border border-purple-500/40 bg-zinc-950 text-purple-300'
                  )}
                >
                  {plan.badge}
                </span>
              )}
              <h3 className="font-medium text-zinc-200">{plan.name}</h3>
              <p className="mt-3">
                <span className="text-3xl font-semibold">{PROMO_ACTIVE ? '$0' : plan.price}</span>
                {PROMO_ACTIVE
                  ? <span className="ml-1 text-sm text-zinc-500">until Jan 2, 2027{plan.regularPrice ? ` · then ${plan.regularPrice}/mo` : ''}</span>
                  : plan.period && <span className="ml-1 text-sm text-zinc-500">{plan.period}</span>}
              </p>
              <ul className="mt-5 flex-1 space-y-2.5">
                {plan.features.map(f => (
                  <li key={f} className="flex items-start gap-2.5 text-sm text-zinc-300 leading-relaxed">
                    <svg className="w-4 h-4 mt-0.5 shrink-0 text-blue-400" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path d="M3 8.5l3.2 3.2L13 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    {f}
                  </li>
                ))}
              </ul>
              <button
                onClick={() => window.location.assign('/SignIn')}
                className={cn(
                  'mt-6 w-full py-2.5 rounded-full text-sm font-medium transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400',
                  plan.highlight
                    ? 'text-zinc-950 font-semibold bg-gradient-to-r from-blue-400 to-purple-400 hover:opacity-90'
                    : 'text-zinc-100 border border-white/15 hover:border-white/30'
                )}
              >
                {plan.cta}
              </button>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}