import { Bot, MessageSquare, Database, FolderKanban, Terminal as TerminalIcon, Settings, SlidersHorizontal, Zap, LayoutTemplate, Sparkles, PhoneCall, Link2, Clapperboard, Globe, Hammer } from 'lucide-react';

// Clean navigation (Mister T, Dec 22): 5 tabs only — Chat, Studio, Agents,
// Tasks, More. One name each, no duplicates. Nothing is deleted: every old
// route still works by direct link. Build (/build) is reached from Agents,
// Autopilot Dashboard (/autopilot/dashboard) from Tasks. Operations is
// appended by the shell only for role === 'admin'; the route itself stays
// wrapped in AdminGate and server-side checks.
export const PRIMARY_NAV = [
  { to: '/', label: 'Chat', icon: MessageSquare, end: true },
  { to: '/studio', label: 'Studio', icon: Clapperboard, Globe, Hammer },
  { to: '/agents', label: 'Agents', icon: Bot, end: true },
  { to: '/autopilot', label: 'Tasks', icon: Zap, end: true },
];

// Everything else lives once, grouped, under More (drawer / sidebar).
export const NAV_GROUPS = [
  {
    label: 'More',
    items: [
      { to: '/build', label: 'Build Your Website', icon: Hammer },
      { to: '/browser', label: 'Web Browser', icon: Globe },
      { to: '/twin', label: 'My Twin', icon: Sparkles },
      { to: '/projects', label: 'Projects', icon: FolderKanban },
      { to: '/knowledge', label: 'Knowledge', icon: Database },
      { to: '/calls', label: 'Calls', icon: PhoneCall },
      { to: '/services', label: 'Connected services', icon: Link2 },
      { to: '/templates', label: 'Templates', icon: LayoutTemplate },
      { to: '/terminal', label: 'Terminal', icon: TerminalIcon },
    ],
  },
];

export const UTILITY_NAV = [{ to: '/settings', label: 'Settings', icon: SlidersHorizontal }];
export const ADMIN_NAV = { to: '/operations', label: 'Owner Operations', icon: Settings };

// Mobile bottom bar: the 4 primary tabs; More (drawer) is added by the shell.
export const MOBILE_BAR = PRIMARY_NAV;
