import React from 'react';
import { Search, Mic, Globe, Hammer } from 'lucide-react';
import { Link } from 'react-router-dom';
import BrandLogo from '@/components/brand/BrandLogo';
import SuggestedPrompts from '@/components/chat/SuggestedPrompts';
import WelcomeMoment from '@/components/chat/WelcomeMoment';
import ExtensionStatus, { useExtensionStatus } from '@/components/chat/ExtensionStatus';

const chip = 'inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-border bg-card text-sm text-foreground/85 hover:bg-accent hover:text-accent-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

// Compact welcome with shortcuts to features that already exist.
export default function ChatEmptyState({ opener, hasContext, onDeepSearch, onImage, onPrompt, onHandsFree }) {
  const extState = useExtensionStatus();
  return (
    <div className="min-h-full w-full max-w-[1180px] mx-auto flex flex-col items-center justify-start px-5 py-6 md:py-10 motion-safe:animate-fade-up">
      <BrandLogo size={64} alt="LBC Ultra AI" className="mb-5" />
      <h1 className="font-serif text-2xl md:text-3xl tracking-tight text-center mb-2 max-w-lg">{opener}</h1>
      <p className="text-sm text-muted-foreground text-center max-w-sm">Converse, Build, And Grow With LBC Ultra AI.</p>
      <ExtensionStatus state={extState} className="mt-3 flex flex-col items-center" />
      <WelcomeMoment />
      <Link to="/twin" className="w-full max-w-3xl mt-3 rounded-2xl border border-border bg-card px-4 py-3 text-sm hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><span className="font-medium">Your twin is ready</span><span className="block text-muted-foreground mt-0.5">Open My Twin — profile, memory and voice.</span></Link>
      <div className="grid sm:grid-cols-2 gap-3 w-full max-w-3xl mt-6 text-left">
        <Link to="/build" className="rounded-2xl border border-primary/40 bg-primary/10 p-4 hover:bg-primary/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Hammer className="w-6 h-6 mb-2" aria-hidden="true" />
          <span className="block font-medium">Build Your Website</span>
          <span className="block text-sm text-muted-foreground mt-1">Say it or type it — publish at <strong>yourname.lbchub.site</strong>. One tap to start.</span>
          <span className="flex flex-wrap gap-1.5 mt-3 text-xs">
            {['Restaurant site','Shop / store','Portfolio'].map(x => <span key={x} className="rounded-full border border-border bg-card px-2 py-1">{x}</span>)}
          </span>
        </Link>
        <Link to="/browser" className="rounded-2xl border border-border bg-card p-4 hover:bg-accent/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Globe className="w-6 h-6 mb-2" aria-hidden="true" />
          <span className="block font-medium">Web Browser</span>
          <span className="block text-sm text-muted-foreground mt-1">Agent opens &amp; searches websites for you — approval before any submit, login, or purchase.</span>
        </Link>
      </div>
      {onPrompt && (
        <div className="w-full max-w-3xl mt-7">
          <p className="text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground/60 text-center mb-2.5">Start with</p>
          <SuggestedPrompts onPick={onPrompt} />
        </div>
      )}
      <div className="flex flex-wrap justify-center gap-2 mt-5 max-w-lg">
        {onHandsFree && (
          <button onClick={onHandsFree} className={chip}>
            <Mic className="w-4 h-4" aria-hidden="true" />Hands-Free
          </button>
        )}
        <button onClick={onDeepSearch} className={chip}><Search className="w-4 h-4" aria-hidden="true" />Deep Search</button>
        {/* Studio / Tasks / Knowledge are tabs + More — no duplicate chips here. */}
      </div>
    </div>
  );
}