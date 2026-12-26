import React, { useEffect, useState } from 'react';
import { VOICE_SPEAKING_EVENT } from '@/lib/lbcVoice';

// Shared LBC Ultra AI brand mark — the LBC Hub connected-node logo (dark blue core, purple side nodes) on black.
// Single reusable reference for all product identity surfaces. The black
// container is intentional (the source logo's own background), and
// object-contain keeps the original geometry, nodes and glow intact at every
// size. Never used for user avatars, agent avatars, or other products' logos.
//
// Living logo: prominent sizes gently float/drift with a slow shimmer and
// breathing glow, circle-wave rings keep expanding outward and fading
// continuously (sonar/ripple, back and back again), and the waves grow
// stronger/faster while the twin voice is speaking (signalled from
// lbcVoice.speakLbcVoice). Small icons stay calm with only the gentle
// breathe. prefers-reduced-motion turns it all off.
//
// Reusable across the LBC ecosystem (Mister T wants this treatment for all
// ecosystem logos after seeing this one): copy this component + the
// .brand-logo-* block in src/index.css + the VOICE_SPEAKING_EVENT signal in
// src/lib/lbcVoice.js, swap BRAND_LOGO_URL/alt, and pick a theme.
// Themes: 'new-year' (default now — elegant gold/blue sparkle + firework
// glow, tasteful and calm) or 'classic' (logo blue/purple). Theme colours live in
// CSS variables (--logo-glow, --logo-spark) so a new theme is one CSS class.
export const BRAND_LOGO_URL = '/brand/lbc-builder-teal.v1.512.png';

export default function BrandLogo({ size = 40, className = '', alt = 'LBC Ultra AI', rounded = true, theme = 'new-year' }) {
  const living = size >= 52;
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (!living || typeof window === 'undefined') return undefined;
    setSpeaking(document.documentElement.dataset.lbcVoiceSpeaking === 'true');
    const onSpeaking = (e) => setSpeaking(Boolean(e.detail?.speaking));
    window.addEventListener(VOICE_SPEAKING_EVENT, onSpeaking);
    return () => window.removeEventListener(VOICE_SPEAKING_EVENT, onSpeaking);
  }, [living]);

  return (
    <span
      className={`brand-logo-live brand-logo-theme-${theme} ${living ? 'brand-logo-living' : ''} ${speaking ? 'brand-logo-speaking' : ''} relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
      data-speaking={speaking || undefined}
    >
      <span className={`brand-logo-frame inline-flex items-center justify-center w-full h-full overflow-hidden bg-black ${rounded ? 'rounded-lg' : ''}`}>
        <img
          src={BRAND_LOGO_URL}
          alt={alt}
          width={size}
          height={size}
          className="brand-logo-img w-full h-full object-contain"
          decoding="async"
        />
        {living && <span className="brand-logo-shimmer" aria-hidden="true" />}
      </span>
      {living && (
        <span className="brand-logo-waves" aria-hidden="true">
          <i /><i /><i />
        </span>
      )}
      {living && theme === 'new-year' && (
        <span className="brand-logo-sparkles" aria-hidden="true">
          <i /><i /><i /><i /><i />
        </span>
      )}
    </span>
  );
}
