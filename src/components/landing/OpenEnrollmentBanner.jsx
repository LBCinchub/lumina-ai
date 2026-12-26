import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';

// Open-enrollment band on the public landing page.
// The window (and its cutoff) comes from the server clock through the
// freeEnrollment function, so the offer closes by itself at the cutoff and the
// browser can never extend it. No date is invented here: if the status cannot
// be read, the band simply does not render.
export default function OpenEnrollmentBanner() {
  const [status, setStatus] = useState(null);

  useEffect(() => {
    let live = true;
    base44.functions
      .invoke('freeEnrollment', { action: 'status' })
      .then((res) => {
        if (live) setStatus(res?.data || res || null);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!status?.open) return null;

  return (
    <section
      aria-label="Free plan open enrollment"
      className="border-y border-white/5 bg-gradient-to-r from-blue-500/10 via-purple-600/10 to-purple-500/10"
    >
      <div className="max-w-6xl mx-auto px-5 py-6 md:py-7 flex flex-col md:flex-row md:items-center gap-4 md:gap-8">
        <div className="flex-1">
          <p className="text-[11px] uppercase tracking-[0.18em] text-blue-300">Open Enrollment</p>
          <h2 className="mt-1.5 text-lg md:text-xl font-semibold tracking-tight">
            The Free Plan Is Open To Everyone
          </h2>
          <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
            New and existing accounts get the Free plan with no invitation and no payment card.
            Open enrollment ends {status.closes_label}.
          </p>
        </div>
        <button
          onClick={() => window.location.assign('/SignIn')}
          className="shrink-0 px-5 py-2.5 rounded-full text-sm font-medium text-zinc-950 font-semibold bg-gradient-to-r from-blue-400 to-purple-400 hover:opacity-90 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          Create Your Free Account
        </button>
      </div>
    </section>
  );
}