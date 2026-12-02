import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';

const LABEL = {
  queued: 'Queued',
  running: 'Running',
  awaiting_approval: 'Awaiting Approval',
  awaiting_input: 'Waiting For You',
  blocked: 'Blocked',
  paused: 'Paused',
};

// Read-only status of the owner's active agent work, so it stays out of the
// conversation while remaining visible. Full controls stay in Autopilot.
export default function ActiveAgentWork({ tasks, loading }) {
  if (loading) return <p className="text-xs text-muted-foreground">Loading…</p>;
  if (!tasks.length) {
    return <p className="text-xs text-muted-foreground">No agent work is running right now. Ask for something in chat and its progress shows here.</p>;
  }
  return (
    <div className="space-y-2">
      {tasks.map((t) => (
        <div key={t.id} className="rounded-xl border border-border bg-card px-3 py-2.5">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 flex-1 truncate text-[13px]">{t.goal}</p>
            <span className="shrink-0 text-[10.5px] uppercase tracking-[0.08em] text-muted-foreground">{LABEL[t.status] || t.status}</span>
          </div>
          {t.plan_summary && <p className="mt-1 line-clamp-2 text-[11.5px] text-muted-foreground">{t.plan_summary}</p>}
        </div>
      ))}
      <Link to="/autopilot" className="inline-flex items-center gap-1 text-[12px] text-primary hover:underline">
        Open Autopilot For Full Controls <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
      </Link>
    </div>
  );
}