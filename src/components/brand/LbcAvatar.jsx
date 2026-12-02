import React, { useId } from 'react';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { cn } from '@/lib/utils';

// LBC AI's own character: a friendly, rounded presence in the brand's teal,
// with the logo's connected-node motif as a small constellation. Original
// artwork (no third-party character is referenced or reproduced).
//
// States:
//   idle      — breathing, slow blinks, a gentle smile
//   listening — attentive: head tilt, eyes a touch wider, soft glow
//   thinking  — quiet glances left and right, slow tilt
//   speaking  — warm, light conversational mouth movement with a small nod
//   laughing  — happy eyes and an open smile (used only for humorous replies)
//   static    — still frame: the fallback for reduced motion and for
//               everything that is not the current turn
//
// Motion is pure CSS on transform/opacity, so a thread with many messages
// costs nothing: only the live avatar animates.

const MOTION = {
  idle: {
    head: 'animate-lbc-breathe',
    eyes: 'animate-lbc-blink',
    mouth: 'animate-lbc-smile',
    glow: 'opacity-0',
  },
  listening: {
    head: 'animate-lbc-tilt',
    eyes: 'animate-lbc-listen',
    mouth: 'animate-lbc-smile',
    glow: 'animate-lbc-glow',
  },
  thinking: {
    head: 'animate-lbc-tilt',
    eyes: 'animate-lbc-glance',
    mouth: '',
    glow: 'animate-lbc-glow',
  },
  speaking: {
    head: 'animate-lbc-nod',
    eyes: 'animate-lbc-blink',
    mouth: 'animate-lbc-talk',
    glow: '',
  },
  laughing: {
    head: 'animate-lbc-breathe',
    eyes: '',
    mouth: 'animate-lbc-laugh',
    glow: '',
  },
  static: {
    head: '',
    eyes: '',
    mouth: '',
    glow: 'opacity-0',
  },
};

export default function LbcAvatar({ state = 'idle', size = 32, className, label = 'LBC AI', decorative = false }) {
  const reduced = useReducedMotion();
  const uid = useId().replace(/[:]/g, '');
  const active = reduced ? 'static' : (MOTION[state] ? state : 'idle');
  const motion = MOTION[active];
  const laughing = active === 'laughing';
  const still = active === 'static';

  return (
    <span
      className={cn('relative inline-flex items-center justify-center shrink-0', className)}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 64 64"
        width={size}
        height={size}
        role={decorative ? 'presentation' : 'img'}
        aria-label={decorative ? undefined : label}
        aria-hidden={decorative || undefined}
        className="overflow-visible"
      >
        <defs>
          <radialGradient id={`lbcFace-${uid}`} cx="34%" cy="26%" r="80%">
            <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity="0.95" />
            <stop offset="58%" stopColor="hsl(var(--primary))" />
            <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity="0.86" />
          </radialGradient>
          <linearGradient id={`lbcSheen-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="hsl(var(--primary-foreground))" stopOpacity="0.26" />
            <stop offset="62%" stopColor="hsl(var(--primary-foreground))" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Presence halo */}
        <circle
          cx="32"
          cy="32"
          r="29"
          fill="none"
          stroke="hsl(var(--primary))"
          strokeWidth="1.2"
          className={cn('avatar-part', motion.glow)}
        />

        <g className={cn('avatar-part', motion.head)}>
          {/* Head */}
          <rect x="6" y="7" width="52" height="50" rx="19" fill={`url(#lbcFace-${uid})`} />
          <rect x="6" y="7" width="52" height="50" rx="19" fill={`url(#lbcSheen-${uid})`} />

          {/* Brand constellation: the logo's connected nodes, small and calm */}
          <g
            stroke="hsl(var(--primary-foreground))"
            strokeWidth="0.7"
            fill="hsl(var(--primary-foreground))"
            className={cn(!still && 'animate-lbc-nodes')}
            style={{ transformBox: 'fill-box' }}
          >
            <line x1="41.5" y1="15.5" x2="47" y2="19.5" strokeOpacity="0.4" />
            <line x1="47" y1="19.5" x2="44" y2="25" strokeOpacity="0.4" />
            <circle cx="41.5" cy="15.5" r="1.5" fillOpacity="0.75" />
            <circle cx="47" cy="19.5" r="1.9" fillOpacity="0.9" />
            <circle cx="44" cy="25" r="1.3" fillOpacity="0.65" />
          </g>

          {/* Eyes */}
          <g className={cn('avatar-part', motion.eyes)}>
            {laughing ? (
              <>
                <path d="M21.4 30.6q3.6-4.2 7.2 0" fill="none" stroke="hsl(var(--primary-foreground))" strokeWidth="2.2" strokeLinecap="round" />
                <path d="M35.4 30.6q3.6-4.2 7.2 0" fill="none" stroke="hsl(var(--primary-foreground))" strokeWidth="2.2" strokeLinecap="round" />
              </>
            ) : (
              <>
                <rect x="21.6" y="26.6" width="5.4" height="7.2" rx="2.7" fill="hsl(var(--primary-foreground))" />
                <rect x="37" y="26.6" width="5.4" height="7.2" rx="2.7" fill="hsl(var(--primary-foreground))" />
                <circle cx="24.9" cy="29.2" r="0.85" fill="hsl(var(--primary))" fillOpacity="0.35" />
                <circle cx="40.3" cy="29.2" r="0.85" fill="hsl(var(--primary))" fillOpacity="0.35" />
              </>
            )}
          </g>

          {/* Warm cheeks */}
          <circle cx="17.6" cy="38.4" r="3.4" fill="hsl(var(--primary-foreground))" fillOpacity="0.14" />
          <circle cx="46.4" cy="38.4" r="3.4" fill="hsl(var(--primary-foreground))" fillOpacity="0.14" />

          {/* Mouth */}
          <g className={cn('avatar-part', motion.mouth)}>
            {laughing ? (
              <path
                d="M24.4 38.6q7.6 9.4 15.2 0q-7.6 3.6-15.2 0Z"
                fill="hsl(var(--primary-foreground))"
                fillOpacity="0.92"
              />
            ) : (
              <path
                d="M25.6 39.6q6.4 5.6 12.8 0"
                fill="none"
                stroke="hsl(var(--primary-foreground))"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeOpacity="0.92"
              />
            )}
          </g>
        </g>
      </svg>
    </span>
  );
}