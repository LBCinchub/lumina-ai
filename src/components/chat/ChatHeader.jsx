import React from 'react';
import { History, Plus, SlidersHorizontal, Search, FileText, Download, AudioLines, ListChecks, Puzzle, Mail } from 'lucide-react';
import { cn } from '@/lib/utils';
import ChatHeaderMore from './ChatHeaderMore';

function Btn({ icon: Icon, label, onClick, showLabel = true, active }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cn(
        'flex items-center gap-1.5 min-w-[44px] h-11 md:h-9 md:min-w-0 px-2.5 justify-center rounded-lg text-xs text-muted-foreground hover:text-foreground hover:bg-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        active && 'text-primary bg-accent'
      )}
    >
      <Icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
      {showLabel && <span className="hidden lg:inline">{label}</span>}
    </button>
  );
}

// Chat tools only: actions on this chat. Studio/Agents/Tasks/Knowledge live
// once in the 5-tab nav + More — not duplicated here (phase 2 clean).
export default function ChatHeader({ title, hasThread, voiceMode, onHistory, onNew, onContext, onDeepSearch, onDraft, onExport, onVoice, onToTasks, onPlugins, onEmail }) {
  const tools = [
    { icon: Search, label: 'Deep Search', onClick: onDeepSearch },
    hasThread && { icon: ListChecks, label: 'Make Tasks', onClick: onToTasks },
    hasThread && { icon: FileText, label: 'Draft', onClick: onDraft },
    hasThread && { icon: Download, label: 'Export Chat', onClick: onExport },
    onPlugins && { icon: Puzzle, label: 'Plugins', onClick: onPlugins },
    { icon: Mail, label: 'Email', onClick: onEmail },
    { icon: SlidersHorizontal, label: 'Memory', onClick: onContext },
  ].filter(Boolean);
  return (
    <div className="absolute top-0 inset-x-0 z-10 bg-background/90 border-b border-border/70">
      <div className="flex items-center gap-1 px-2 md:px-4 h-14">
        <Btn icon={History} label="History" onClick={onHistory} />
        <Btn icon={Plus} label="New Chat" onClick={onNew} showLabel={false} />
        {/* Thread title is user/AI content — shown as-is. */}
        <div className="flex-1 min-w-0 px-2 text-sm font-medium text-foreground/85 truncate">{title}</div>
        <div className="hidden md:flex items-center gap-0.5">
          {tools.slice(0, -1).map(t => <Btn key={t.label} {...t} />)}
          <Btn icon={AudioLines} label={voiceMode ? 'End Voice Chat' : 'Voice Chat'} onClick={onVoice} active={voiceMode} />
          <Btn {...tools[tools.length - 1]} />
        </div>
        <div className="flex md:hidden items-center shrink-0">
          <Btn icon={AudioLines} label={voiceMode ? 'End Voice Chat' : 'Voice Chat'} onClick={onVoice} active={voiceMode} />
          <ChatHeaderMore actions={tools} />
        </div>
      </div>
    </div>
  );
}