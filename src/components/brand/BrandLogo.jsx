import React, { useEffect, useState } from 'react';
import { VOICE_SPEAKING_EVENT } from '@/lib/lbcVoice';

// LBC Ultra AI brand mark — Ultra's OWN connected-node logo, laser-green themed (Mister T approved preview 2026-12-26).
// NOT the LBC Hub logo: Hub (lbc-hub.com) is dark blue core / purple side
// nodes and is a separate product/logo. Never apply Hub colours to Ultra,
// or Ultra colours to Hub — each variant keeps its exact sampled colours
// and must be paired with its own source image (see LOGO_VARIANTS).
// Single reusable reference for all product identity surfaces. No black box:
// the frame is transparent and the image uses mix-blend-mode: screen (see
// .brand-logo-img in src/index.css), so the source logo's black background
// merges into Ultra's dark laser-green star space around it (wrapper must
// stay un-isolated — no transform/filter/will-change — or screen blend
// cannot reach the backdrop and the black box returns in sidebar/header;
// ancestor stacking contexts can trap the blend too, so the frame is
// overflow-hidden rounded-full + radial mask and the img is circle-clipped
// — corners transparent regardless of ancestors; see the LED blend block
// in src/index.css) while the shape,
// nodes and glow stay exactly as-is. object-contain keeps the original
// geometry intact at every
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
// Themes: 'laser' (default — laser-green #39FF14 glow/sparkles in dark
// stars, approved preview), 'new-year' (gold) or 'classic'. Theme colours live in
// CSS variables (--logo-glow, --logo-spark) so a new theme is one CSS class.
export const BRAND_LOGO_URL = '/brand/lbc-builder-teal.v1.512.png';

// Every LBC ecosystem logo is the same connected-node shape on black, in its
// own colours (sampled 2026-12-26, see docs/lbc-logo-inventory.md). Each
// variant blends the black box into matching dark space + stars via
// .brand-logo-variant-* / .lbc-logo-space-* in src/index.css — same shape,
// no black wallpaper, colours matched per logo.
export const LOGO_VARIANTS = {
  hub: { label: 'LBC Hub', core: '#11f6ff', branch: '#1036d6', side: '#300274', source: 'LBCinchub/lbc-hub-app public/brand/lbc-hub-logo-v2.png' },
  ultra: { label: 'LBC Ultra', core: '#39FF14', branch: '#16c93c', side: '#0a5c1e', source: 'LBCinchub/lumina-ai public/brand/lbc-builder-teal.v1.1200.png' },
  auto: { label: 'LBC Auto', core: '#ff9d00', branch: '#f95f01', side: '#fe3600', source: 'LBCinchub/lbc-auto public/brand/lbc-auto-logo-v1.png' },
  protocol: { label: 'LBC Protocol', core: '#510fda', branch: '#9a60f0', side: '#cca4fe', source: 'LBCinchub/lbc-protocol public/lbc-protocol.png' },
};

export default function BrandLogo({ size = 40, className = '', alt = 'LBC Ultra AI', rounded = true, theme = 'laser', variant = 'ultra', src = BRAND_LOGO_URL }) {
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
      className={`brand-logo-live brand-logo-variant-${variant} brand-logo-theme-${theme} ${living ? 'brand-logo-living' : ''} ${speaking ? 'brand-logo-speaking' : ''} relative inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
      data-speaking={speaking || undefined}
    >
      <span className={`brand-logo-frame inline-flex items-center justify-center w-full h-full overflow-hidden bg-transparent ${rounded ? 'rounded-full' : ''}`}>
        <img
          src={src}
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
      {(theme === 'laser' || theme === 'new-year') && (
        <span className="brand-logo-sparkles" aria-hidden="true">
          <i /><i /><i /><i /><i />
        </span>
      )}
    </span>
  );
}
