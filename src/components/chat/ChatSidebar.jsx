import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, MessageSquare, PhoneCall, SlidersHorizontal } from 'lucide-react';
import BrandLogo from '@/components/brand/BrandLogo';
import { cn } from '@/lib/utils';

function stamp(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  if (now - d < 7 * 86400000) return d.toLocaleDateString([], { weekday: 'short' });
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function groupOf(iso) {
  const d = new Date(iso || 0);
  if (Number.isNaN(d.getTime())) return 'Earlier';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  if (now - d < 7 * 86400000) return 'Last 7 days';
  return 'Earlier';
}

// Persistent conversation rail for wide screens. The mobile drawer keeps its
// own list, so nothing here is required on small screens.
export default function ChatSidebar({ conversations = [], activeId, onSelect, onNew, isLoading }) {
  const [query, setQuery] = useState('');

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = q
      ? conversations.filter((c) => String(c.title || '').toLowerCase().includes(q))
      : conversations;
    const out = [];
    for (const convo of rows) {
      const label = groupOf(convo.last_message_at || convo.created_date);
      let group = out.find((g) => g.label === label);
      if (!group) {
        group = { label, items: [] };
        out.push(group);
      }
      group.items.push(convo);
    }
    return out;
  }, [conversations, query]);

  return (
    <aside className="hidden 2xl:flex w-[248px] shrink-0 min-h-0 flex-col border-r border-border/60 bg-sidebar">
      <div className="px-4 pt-5 pb-3 flex items-center gap-2.5">
        <BrandLogo size={40} alt="LBC Ultra AI" />
        <div className="min-w-0">
          <p className="text-[13px] font-medium tracking-tight leading-none">LBC Ultra AI</p>
          <p className="text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground/70 mt-1">Your companion</p>
        </div>
      </div>

      <div className="px-3">
        <button
          type="button"
          onClick={onNew}
          className="w-full flex items-center gap-2 h-10 px-3 rounded-xl bg-foreground text-background text-[13px] font-medium hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> New chat
        </button>
      </div>

      <div className="px-3 mt-3">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search chats"
            aria-label="Search conversations"
            className="w-full h-9 pl-8 pr-3 rounded-lg bg-background/60 border border-border/70 text-[13px] placeholder:text-muted-foreground/60 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
      </div>

      <nav aria-label="Conversation history" className="flex-1 min-h-0 overflow-y-auto scrollbar-minimal px-2 py-3 space-y-4">
        {isLoading && (
          <p className="px-2 text-[12px] text-muted-foreground">Loading chats…</p>
        )}
        {!isLoading && groups.length === 0 && (
          <p className="px-2 text-[12px] text-muted-foreground leading-relaxed">
            {query ? 'No chats match that search.' : 'Your conversations will appear here.'}
          </p>
        )}
        {groups.map((group) => (
          <div key={group.label}>
            <p className="px-2 pb-1.5 text-[10.5px] uppercase tracking-[0.14em] text-muted-foreground/60">{group.label}</p>
            <ul className="space-y-0.5">
              {group.items.map((convo) => {
                const active = convo.id === activeId;
                return (
                  <li key={convo.id}>
                    <button
                      onClick={() => onSelect(convo.id)}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'w-full text-left flex items-center gap-2 px-2 py-2 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                        active ? 'bg-accent text-accent-foreground' : 'text-foreground/80 hover:bg-accent/60'
                      )}
                    >
                      <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-60" aria-hidden="true" />
                      <span className="flex-1 min-w-0 truncate text-[13px]">{convo.title || 'Untitled chat'}</span>
                      <span className="shrink-0 text-[10.5px] text-muted-foreground/70">{stamp(convo.last_message_at || convo.created_date)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-border/60 px-2 py-2 space-y-0.5">
        <Link
          to="/calls"
          className="flex items-center gap-2 px-2 py-2 rounded-lg text-[13px] text-foreground/80 hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PhoneCall className="w-3.5 h-3.5 opacity-70" aria-hidden="true" /> Calls
        </Link>
        <Link
          to="/settings"
          className="flex items-center gap-2 px-2 py-2 rounded-lg text-[13px] text-foreground/80 hover:bg-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 opacity-70" aria-hidden="true" /> Settings
        </Link>
      </div>
    </aside>
  );
}