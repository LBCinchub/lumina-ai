import React, { useState } from 'react';
import { Outlet, NavLink, Link } from 'react-router-dom';
import { Menu } from 'lucide-react';
import DeviceVerification from '@/components/device/DeviceVerification';
import { cn } from '@/lib/utils';
import { base44 } from '@/api/base44Client';
import BrandLogo from '@/components/brand/BrandLogo';
import { readAvatarUrl, subscribeAvatarUrl } from '@/lib/avatarStorage';
import NotificationCenter from '@/components/notifications/NotificationCenter';
import { useSessionAutopilotDriver } from '@/hooks/useSessionAutopilotDriver';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import NavSections from './NavSections';
import AccountFooter from './AccountFooter';
import { MOBILE_BAR } from './navConfig';

// Owner Operations is listed only for role === 'admin'; the route stays
// behind AdminGate and founder checks stay server-side.
function Brand({ size = 52 }) {
  // User's chosen avatar (Studio -> Avatar -> Use as My Avatar) shows
  // top-middle on every layout, like LBC AI; BrandLogo until one is set.
  const [avatarUrl, setAvatarUrlState] = useState(() => readAvatarUrl());
  const [avatarFailed, setAvatarFailed] = useState(false);

  React.useEffect(() => {
    setAvatarUrlState(readAvatarUrl());
    return subscribeAvatarUrl((url) => {
      setAvatarUrlState(url);
      setAvatarFailed(false);
    });
  }, []);

  const showAvatar = Boolean(avatarUrl) && !avatarFailed;
  return (
    <Link to="/" aria-label="LBC Ultra AI home" className="flex items-center gap-2.5 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {showAvatar ? (
        <img
          src={avatarUrl}
          alt="My avatar"
          width={size}
          height={size}
          onError={() => setAvatarFailed(true)}
          className="rounded-full object-cover shrink-0 ring-2 ring-[#39FF14]/80 shadow-[0_0_14px_rgba(57,255,20,0.55)]"
          style={{ width: size, height: size }}
        />
      ) : (
        <BrandLogo size={size} />
      )}
      <span className="font-serif text-lg sm:text-2xl tracking-tight whitespace-nowrap">LBC Ultra AI</span>
    </Link>
  );
}

export default function AppShell({ children }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [user, setUser] = useState(null);
  useSessionAutopilotDriver();

  React.useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {});
  }, []);

  const isAdmin = user?.role === 'admin';

  return (
    <div className="lbc-space-shell h-[100dvh] w-full min-w-0 overflow-hidden bg-background text-foreground flex">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-[#39FF14] focus:px-4 focus:py-2 focus:text-zinc-950">Skip to content</a>
      <DeviceVerification />

      <aside className="hidden md:flex w-52 lg:w-56 xl:w-60 shrink-0 border-r border-sidebar-border bg-sidebar flex-col h-[100dvh] sticky top-0">
        <div className="px-5 h-16 flex items-center"><Brand /></div>
        <NavSections isAdmin={isAdmin} />
        <AccountFooter user={user} />
      </aside>

      {/* Mobile header */}
      <header className="md:hidden fixed top-0 inset-x-0 z-40 bg-background/95 border-b border-border pt-[env(safe-area-inset-top)]">
        <div className="relative flex items-center justify-between px-3 h-14">
          <button
            onClick={() => setDrawerOpen(true)}
            className="w-11 h-11 -ml-1 flex items-center justify-center rounded-lg text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Open Navigation"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="absolute left-1/2 -translate-x-1/2"><Brand size={36} /></div>
          <NotificationCenter />
        </div>
      </header>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="left" className="w-[86vw] max-w-[320px] h-[100dvh] max-h-[100dvh] overflow-hidden p-0 bg-sidebar flex flex-col">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">LBC Ultra AI Workspaces And Tools</SheetDescription>
          <div className="px-5 h-16 shrink-0 flex items-center"><Brand /></div>
          <NavSections isAdmin={isAdmin} onNavigate={() => setDrawerOpen(false)} />
          <AccountFooter user={user} showNotifications={false} />
        </SheetContent>
      </Sheet>

      {/* Persistent centered LBC avatar/logo on top middle, every page (Mister T) */}
      <div className="hidden md:flex fixed top-0 left-1/2 -translate-x-1/2 z-40 h-16 items-center pointer-events-none">
        <div className="pointer-events-auto rounded-full bg-transparent px-3 py-1"><Brand size={40} /></div>
      </div>
      <main id="main-content" tabIndex={-1} className="relative z-10 flex-1 w-full flex flex-col min-w-0 min-h-0 overflow-x-hidden overflow-y-auto pt-[calc(3.5rem+env(safe-area-inset-top))] md:pt-16 pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
        {children ?? <Outlet />}
      </main>

      <nav aria-label="Primary" className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-background/95 border-t border-border flex pb-[env(safe-area-inset-bottom)]">
        {MOBILE_BAR.map(item => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => cn(
              'flex-1 min-h-[56px] flex flex-col items-center justify-center gap-1 text-[11px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
              isActive ? 'text-primary font-medium' : 'text-muted-foreground'
            )}
          >
            <item.icon className="w-5 h-5" strokeWidth={1.6} aria-hidden="true" />
            {item.label}
          </NavLink>
        ))}
        <button
          onClick={() => setDrawerOpen(true)}
          className="flex-1 min-h-[56px] flex flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        >
          <Menu className="w-5 h-5" strokeWidth={1.6} aria-hidden="true" />
          More
        </button>
      </nav>
    </div>
  );
}
