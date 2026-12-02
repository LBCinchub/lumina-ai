import React from 'react';
import { MoreHorizontal } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

// Phone-only overflow menu for the chat header's secondary actions, so the
// header never runs wider than the screen.
export default function ChatHeaderMore({ actions }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="More Chat Tools"
        className="shrink-0 w-11 h-11 flex items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <MoreHorizontal className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {actions.map(a => (
          <DropdownMenuItem key={a.label} onSelect={a.onClick} className="gap-2.5 min-h-[40px]">
            <a.icon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            {a.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}