import React, { Suspense } from 'react';
import { lazyRetry, withTimeout } from '@/lib/lazyRetry';
import ErrorBoundary from '@/components/ErrorBoundary';
import { Toaster } from "@/components/ui/toaster";
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClientInstance } from '@/lib/query-client';
import { BrowserRouter as Router, Route, Routes, Navigate } from 'react-router-dom';
import PageNotFound from '@/lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import AppShell from '@/components/layout/AppShell';
import { base44 } from '@/api/base44Client';
import RootGate from '@/components/RootGate';
import { CallProvider } from '@/components/call/CallProvider';
import BrandLogo from '@/components/brand/BrandLogo';
import Landing from '@/pages/Landing';
import OAuthConsent from '@/pages/OAuthConsent';
import PrivacyPolicy from '@/pages/PrivacyPolicy';
import Login from '@/pages/Login';

// Lazy-loaded pages (code-split per workspace).
const Agents = lazyRetry(() => import('@/pages/Agents'));
const Build = lazyRetry(() => import('@/pages/Build'));
const KnowledgeSources = lazyRetry(() => import('@/pages/KnowledgeSources'));
const Dashboard = lazyRetry(() => import('@/pages/Dashboard'));
const LBCCommandCenter = lazyRetry(() => import('@/pages/LBCCommandCenter'));
const Pricing = lazyRetry(() => import('@/pages/Pricing'));
const Terminal = lazyRetry(() => import('@/pages/Terminal'));
const Settings = lazyRetry(() => import('@/pages/Settings'));
const Templates = lazyRetry(() => import('@/pages/Templates'));
const Autopilot = lazyRetry(() => import('@/pages/Autopilot'));
const GitHub = lazyRetry(() => import('@/pages/GitHub'));
const AutopilotDashboard = lazyRetry(() => import('@/pages/AutopilotDashboard'));
const Twin = lazyRetry(() => import('@/pages/Twin'));
const CallCenter = lazyRetry(() => import('@/pages/CallCenter'));
const ConnectedServices = lazyRetry(() => import('@/pages/ConnectedServices'));
const Studio = lazyRetry(() => import('@/pages/Studio'));
const WebBrowser = lazyRetry(() => import('@/pages/WebBrowser'));

const Loading = () => (
  <div className="fixed inset-0 flex flex-col items-center justify-center gap-4">
    <BrandLogo size={80} />
    <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
  </div>
);

// Server-verified admin gate for the Operations workspace. Founder-only gating
// remains enforced inside the backend functions; the client only checks the
// user role (no founder PII in client source).
function AdminGate({ children }) {
  const [state, setState] = React.useState('loading');
  React.useEffect(() => {
    withTimeout(base44.auth.me())
      .then(u => setState(u?.role === 'admin' ? 'allowed' : 'denied'))
      .catch(() => setState('denied'));
  }, []);
  if (state === 'loading') return <Loading />;
  if (state === 'denied') return <Navigate to="/" replace />;
  return children;
}

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } = useAuth();

  if (isLoadingPublicSettings || isLoadingAuth) {
    return <Loading />;
  }

  if (authError?.type === 'unknown') {
    return (<div className="fixed inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
      <p className="text-lg font-semibold">LBC AI didn’t finish loading</p>
      <button className="px-4 py-2 rounded-full bg-foreground text-background" onClick={() => window.location.reload()}>Reload</button>
    </div>);
  }
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Signed-out visitors see the public landing at the app root; every
      // other path keeps the login redirect.
      if (window.location.pathname === '/') return <Landing />;
      if (window.location.pathname === '/privacy') return <PrivacyPolicy />;
      if (window.location.pathname === '/SignIn') return <Login />;
      navigateToLogin();
      return null;
    }
  }

  return (
    <ErrorBoundary key={window.location.pathname}>
    <Suspense fallback={<Loading />}>
      <Routes>
        {/* Root gate: signed-out → public landing, signed-in → Chat in the shell. */}
        <Route path="/" element={<RootGate />} />
        <Route path="/oauth/consent" element={<OAuthConsent />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/SignIn" element={<Login />} />
        <Route element={<AppShell />}>
          <Route path="/agents" element={<Agents />} />
          <Route path="/build" element={<Build />} />
          <Route path="/knowledge" element={<KnowledgeSources />} />
          <Route path="/projects" element={<Dashboard />} />
          <Route path="/operations" element={<AdminGate><LBCCommandCenter /></AdminGate>} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/terminal" element={<Terminal />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/templates" element={<Templates />} />
          <Route path="/autopilot" element={<Autopilot />} />
          <Route path="/autopilot/dashboard" element={<AutopilotDashboard />} />
          <Route path="/twin" element={<Twin />} />
          <Route path="/calls" element={<CallCenter />} />
          <Route path="/services" element={<ConnectedServices />} />
          <Route path="/studio" element={<Studio />} />
          <Route path="/browser" element={<WebBrowser />} />

          {/* Legacy route consolidation redirects */}
          <Route path="/context" element={<Navigate to="/knowledge" replace />} />
          <Route path="/YourTwinDigital" element={<Navigate to="/twin" replace />} />
          <Route path="/insights" element={<Navigate to="/knowledge" replace />} />
          <Route path="/resources" element={<Navigate to="/knowledge" replace />} />
          <Route path="/dashboard" element={<Navigate to="/projects" replace />} />
          <Route path="/github" element={<GitHub />} />
          <Route path="/vps" element={<Navigate to="/operations" replace />} />
          <Route path="/deploy" element={<Navigate to="/operations" replace />} />
          <Route path="/lbc-command-center" element={<Navigate to="/operations" replace />} />
          <Route path="/lbc-deployment" element={<Navigate to="/operations" replace />} />
          <Route path="/pulse" element={<Navigate to="/knowledge" replace />} />
        </Route>
        <Route path="*" element={<PageNotFound />} />
      </Routes>
    </Suspense>
    </ErrorBoundary>
  );
};

function App() {
  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <CallProvider>
            <AuthenticatedApp />
          </CallProvider>
        </Router>
        <Toaster />
      </QueryClientProvider>
    </AuthProvider>
  );
}

export default App;