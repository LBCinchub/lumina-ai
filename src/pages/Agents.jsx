import React from 'react';
import { Link } from 'react-router-dom';
import AgentWorkspace from '@/components/agents/AgentWorkspace';

// Agents tab — Build and Templates live here now (one door, no duplicate
// menu entries). Routes /build and /templates are unchanged.
export default function Agents() {
  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="flex items-center gap-2 px-4 pt-3">
        <Link to="/build" className="inline-flex items-center min-h-[44px] px-4 rounded-full bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Build Agent</Link>
        <Link to="/templates" className="inline-flex items-center min-h-[44px] px-4 rounded-full border border-border text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Templates</Link>
      </div>
      <AgentWorkspace />
    </div>
  );
}
