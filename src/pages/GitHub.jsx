import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Github, Loader2 } from 'lucide-react';
import { GITHUB_CONNECTOR_ID as CONNECTOR_ID, formatGitHubSummary, githubStateMessage, invokeGitHubOverview, functionData } from '@/lib/githubIntent';
import { startConnect, waitForConnectWindow, connectErrorMessage, notConnectedMessage } from '@/lib/appUserConnect';

// GitHub connection screen: signed-in user's own connection only.
// Uses the one shared connect handoff (appUserConnect) — no duplicate
// popup logic. Connected means GitHub confirmed the account; a
// public-data-only grant shows Reconnect, never a fake "Connected".
export default function GitHub() {
  const [state, setState] = useState({ loading: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [overview, setOverview] = useState(null);

  const check = useCallback(async () => {
    let data = null;
    try { data = functionData(await base44.functions.invoke('githubConnectionStatus', {})); }
    catch (err) { data = functionData(null, err); }
    setState(data ? { ...data, loading: false } : { loading: false, failed: true });
    // Overview is the richer truth (scopes/repos/PRs) — always fetch it so
    // needs_reconnect reasons (e.g. missing repo scope) are visible here.
    const ov = await invokeGitHubOverview((n, p) => base44.functions.invoke(n, p));
    setOverview(ov);
    if (ov?.connected) setState({ connected: true, verified: true, state: 'connected', login: ov.login, loading: false });
    return ov;
  }, []);
  useEffect(() => { check(); }, [check]);

  const connect = async (reconnect = false) => {
    setBusy(true); setError(null);
    try {
      // Scope upgrade needs a fresh grant: drop the old connection first so
      // the new authorize actually replaces it. If the drop fails, STOP —
      // connecting on top of the old grant is how a "Success!" callback
      // left the stale public-data token in place.
      if (reconnect) {
        try { await base44.connectors.disconnectAppUser(CONNECTOR_ID); }
        catch (e) {
          setError(`Could not drop the old GitHub grant (${connectErrorMessage(e, 'GitHub')}), so nothing was reconnected. Try Reconnect again; if it keeps failing, disconnect in Base44 workspace connector settings first.`);
          return;
        }
      }
      const popup = await startConnect({
        connectorId: CONNECTOR_ID,
        connectAppUser: (id) => base44.connectors.connectAppUser(id),
        openWindow: (url) => window.open(url, '_blank', 'width=500,height=600'),
      });
      await waitForConnectWindow(popup);
      // The callback stores the new grant server-side; that can lag the
      // popup closing. Poll briefly instead of one instant check that
      // reads the pre-reconnect state and reports failure.
      let ov = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        ov = await check();
        if (ov?.connected) break;
        if (attempt < 5) await new Promise(r => setTimeout(r, 2500));
      }
      if (!ov?.connected) setError(githubStateMessage(ov) || notConnectedMessage('GitHub'));
    } catch (e) { setError(connectErrorMessage(e, 'GitHub')); }
    finally { setBusy(false); }
  };

  const disconnect = async () => {
    setBusy(true); setError(null);
    try { await base44.connectors.disconnectAppUser(CONNECTOR_ID); }
    catch (e) { setError(`Disconnect failed (${connectErrorMessage(e, 'GitHub')}); the saved grant may still be there.`); }
    setBusy(false); check();
  };

  const needsReconnect = state.state === 'needs_reconnect' || overview?.state === 'needs_reconnect';
  const diag = overview?.diagnostics || state.diagnostics;
  return (
    <div className="max-w-2xl mx-auto px-5 py-10 space-y-6">
      <div className="flex items-center gap-3"><Github className="w-6 h-6" /><h1 className="font-serif text-2xl font-medium">GitHub Connection</h1></div>
      <p className="text-sm text-muted-foreground">Connect your own GitHub account so LBC Ultra can check your repos and pull requests, and — only with your approval — push a fix branch and open a pull request. Nothing is pushed from this screen.</p>
      <div className="bg-card border border-border rounded-xl p-6 space-y-4">
        {state.loading ? <Loader2 className="w-5 h-5 animate-spin" /> : state.failed ? (
          <p className="text-sm text-destructive">Could not check your GitHub connection. Refresh to try again.</p>
        ) : (
          <p className="text-sm">{state.connected
            ? `Connected${state.login ? ` as ${state.login}` : ''} — confirmed by GitHub.`
            : needsReconnect ? 'GitHub needs reconnecting — the saved grant was not confirmed or has no repo access.'
            : state.state === 'signed_out' ? 'Sign in first, then connect GitHub.'
            : 'Not connected.'}</p>
        )}
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        {overview && !overview.connected && githubStateMessage(overview) && (
          <p className="text-sm text-muted-foreground">{githubStateMessage(overview)}</p>
        )}
        {!state.connected && diag?.github_message && (
          <p className="text-xs text-muted-foreground">GitHub said: {diag.github_message} (HTTP {diag.github_status})</p>
        )}
        {overview?.connected && (
          <div className="text-sm space-y-2">
            <p>{formatGitHubSummary(overview)}</p>
            {(overview.repos || []).slice(0, 10).map(r => (
              <p key={r.full_name}><a className="text-primary underline" href={r.html_url} target="_blank" rel="noreferrer">{r.full_name}</a>{r.private ? ' (private)' : ''}</p>
            ))}
            {(overview.prs || []).slice(0, 10).map(pr => (
              <p key={pr.url}><a className="text-primary underline" href={pr.url} target="_blank" rel="noreferrer">{pr.repo} #{pr.number} — {pr.title}</a></p>
            ))}
          </div>
        )}
        {!state.loading && (
          <div className="flex flex-wrap gap-2">
            {state.connected
              ? <Button variant="outline" onClick={disconnect} disabled={busy}>Disconnect</Button>
              : <Button onClick={() => connect(needsReconnect)} disabled={busy}>{busy ? 'Connecting…' : needsReconnect ? 'Reconnect GitHub' : 'Connect GitHub'}</Button>}
            <Button variant="ghost" onClick={check} disabled={busy}>Re-check</Button>
          </div>
        )}
      </div>
      <div className="flex gap-4 text-sm">
        <Link to="/browser" className="text-primary underline">Open Browser agent</Link>
        <Link to="/build" className="text-primary underline">Open Build</Link>
        <Link to="/settings" className="text-primary underline">Open Settings</Link>
      </div>
    </div>
  );
}
