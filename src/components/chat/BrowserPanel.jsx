import React, { useState, useEffect } from 'react';
import { Globe, Search, ShieldCheck, ExternalLink, X } from 'lucide-react';
import { toBrowserUrl, needsApproval, isFrameBlockedUrl } from '@/lib/webBrowser';
import { extensionRequest, EXT_INSTALL_STEPS, extensionStatusLabel, summarizeExtensionResult, dispatchBrowserInput } from '@/lib/chromeExtension';
import { useExtensionStatus } from '@/components/chat/ExtensionStatus';
import { parseGitHubIntent, formatGitHubSummary, invokeGitHubOverview } from '@/lib/githubIntent';
import { parseBrowserIntent, parseSearchIntent } from '@/lib/webBrowser';
import { base44 } from '@/api/base44Client';
import { agentComputerStatus, agentComputerRun, agentComputerTask, agentComputerApprove, planSteps, AGENT_COMPUTER_SETUP } from '@/lib/agentComputer';

// Embedded agent browser inside chat: preview, URL/search, status,
// sources, approval gate before submit/login/purchase. Some sites block
// preview — New tab is the fallback, never "I can't open a browser".
export default function BrowserPanel({ initialUrl, onClose }) {
  const [input, setInput] = useState(initialUrl || '');
  const [url, setUrl] = useState(initialUrl || null);
  const [status, setStatus] = useState('Loading preview…');
  const [sources, setSources] = useState(initialUrl ? [initialUrl] : []);
  const [approved, setApproved] = useState(false);
  const risky = needsApproval(input);
  const extState = useExtensionStatus();
  const ext = extState.status === 'connected';
  const [task, setTask] = useState('');
  const [taskLog, setTaskLog] = useState([]);
  const [pageText, setPageText] = useState('');
  const [ac, setAc] = useState(null); const [acTask, setAcTask] = useState(null);
  useEffect(() => { agentComputerStatus().then(setAc).catch(() => setAc({ connected: false })); }, []);
  const acRun = async () => {
    const text = task || input; if (!text) return;
    setStatus('Agent computer: working…');
    const r = await agentComputerRun(planSteps(text), acTask?.sessionId).catch(e => ({ error: e.message }));
    setAcTask(r); setStatus('Agent computer: ' + (r.status || r.error || 'started'));
    if (r.id) { const poll = async () => { const t = await agentComputerTask(r.id).catch(() => null);
      if (!t) return; setAcTask({ ...t, sessionId: r.sessionId }); setStatus('Agent computer: ' + t.status);
      const read = [...(t.results || [])].reverse().find(x => x.text);
      if (read) setPageText((read.title || '') + '\n' + read.text.slice(0, 1500));
      if (['queued','running'].includes(t.status)) setTimeout(poll, 1500); };
      setTimeout(poll, 1200); }
  };
  const [extBusy, setExtBusy] = useState(false);
  const extDo = async (action, payload) => {
    setExtBusy(true);
    setStatus(action === 'stopTask' ? 'Sending Stop to your Chrome…' : 'Working in your Chrome…');
    try {
      const r = await extensionRequest(action, payload);
      const sum = summarizeExtensionResult(r, { action });
      if (r?.log) setTaskLog(r.log);
      if (sum.page) setPageText((sum.page.title || '') + (sum.page.url ? '\n' + sum.page.url : '') + '\n\n' + sum.page.text.slice(0, 1500));
      if (sum.opened.length) setSources(prev => [...sum.opened, ...prev.filter(x => !sum.opened.includes(x))].slice(0, 8));
      // Status derives from the actual result/log — never the typed input.
      setStatus(sum.text);
      return r;
    } finally { setExtBusy(false); }
  };
  const serverRead = async (target = url) => {
    if (!target) return;
    setStatus('Reading page server-side…');
    try {
      const r = await base44.functions.invoke('browserRead', { url: target });
      const d = r?.data || r;
      if (d?.text) { setPageText((d.title || d.url || target) + '\n' + (d.url || target) + '\n\n' + d.text.slice(0, 3000)); setStatus('Read page (server) — ' + (d.url || target)); }
      else setStatus(d?.error || 'Could not read that page server-side. Try New tab or the extension.');
    } catch { setStatus('Could not read that page server-side. Try New tab or the extension.'); }
  };
  const runChromeTask = async (text) => {
    const bi = parseBrowserIntent(text) || parseSearchIntent(text);
    if (bi) { if (needsApproval(text) && !approved) { setStatus('Approval needed first. Tick approve, then run.'); return; } open(bi.url); if (bi.kind === 'browser') serverRead(bi.url); return; }
    const gh = parseGitHubIntent(text);
    if (gh && gh.action !== 'open') {
      setStatus('Checking your GitHub…');
      const data = gh.action === 'connect'
        ? { connected: false, state: 'missing' }
        : await invokeGitHubOverview((n, p) => base44.functions.invoke(n, p));
      const summary = formatGitHubSummary(data);
      setStatus(summary);
      setTaskLog(prev => [...prev, { status: data.connected ? 'done' : 'blocked', message: summary }].slice(-30));
      if (data.connected) setSources(prev => ['https://github.com', ...prev].slice(0, 8));
      return;
    }
    const route = dispatchBrowserInput(text, { connected: ext, url: toBrowserUrl(text) });
    if (route.kind === 'chat') { setStatus('Hey! Tell me what to do in Chrome — e.g. “open GitHub” or “check my GitHub”.'); return; }
    if (route.kind === 'extension') extDo(route.action, route.payload);
    else setStatus('Extension not detected — install/open LBC Ultra, then refresh. Preview above can only show pages.');
  };
  const frameBlocked = !!url && isFrameBlockedUrl(url);
  useEffect(() => {
    if (!frameBlocked) return;
    setStatus('This site blocks embedded previews — reading its results here instead…');
    serverRead(url);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);
  const open = (value = input) => {
    const next = toBrowserUrl(value);
    if (!next) return;
    if (needsApproval(value) && !approved) { setStatus('Approval needed first: this looks like submit / login / purchase. Tick approve, then open.'); return; }
    setUrl(next); setInput(next); setStatus('Loading preview…');
    setSources(s => [next, ...s.filter(x => x !== next)].slice(0, 8));
  };
  return (
    <section aria-label="Agent web browser" className="relative z-10 shrink min-h-0 max-h-[36dvh] md:max-h-[52dvh] overflow-y-auto overscroll-contain border-t border-border/60 bg-background">
      <div className="w-full max-w-[1180px] 2xl:max-w-[1280px] mx-auto px-3 sm:px-6 lg:px-10 py-3 space-y-2">
        <div className="flex items-center gap-2">
          <Globe className="w-4 h-4 shrink-0" />
          <span className="text-sm font-medium">Browser</span>
          <span className="text-xs text-muted-foreground truncate" role="status" aria-live="polite">{status}</span>
          <span className="flex-1" />
          {url && <a className="text-xs underline inline-flex items-center gap-1" href={url} target="_blank" rel="noreferrer"><ExternalLink className="w-3 h-3" /> New tab</a>}
          <button type="button" aria-label="Close browser" onClick={onClose} className="p-1"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex gap-2">
          <input className="flex-1 min-w-0 min-h-[44px] rounded-lg border border-border bg-transparent px-3 text-sm"
            value={input} onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && open()}
            placeholder="Website or search — e.g. hajwheels.com" aria-label="Website or search" />
          <button type="button" onClick={() => open()} className="min-h-[44px] px-4 rounded-lg bg-foreground text-background text-sm inline-flex items-center gap-1">
            <Search className="w-4 h-4" /> Open
          </button>
        </div>
        {url && <div className="flex gap-2"><button type="button" onClick={() => serverRead()} className="min-h-[40px] px-3 rounded-lg border border-border text-sm">Read page</button><span className="text-xs text-muted-foreground self-center">Works even if preview is blank.</span></div>}
        {pageText && <div className="text-xs whitespace-pre-wrap max-h-40 overflow-auto rounded-lg bg-background/60 p-2">{pageText}</div>}
        {risky && (
          <label className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
            <input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)} />
            <ShieldCheck className="w-4 h-4" /> I approve this submit / login / purchase step.
          </label>
        )}
        {url && frameBlocked && (
          <div className="rounded-xl border border-border bg-muted/20 px-3 py-3 text-sm">
            <p className="font-medium">Preview blocked by this site — results are read above.</p>
            <p className="text-xs text-muted-foreground mt-1">Search engines refuse to load inside other apps, so the embedded frame would be blank. Use Read page for the text, or <a className="underline" href={url} target="_blank" rel="noreferrer">open it in a new tab</a>.</p>
          </div>
        )}
        {url && !frameBlocked && (
          <iframe key={url} title="Web page preview" src={url} sandbox="allow-scripts" referrerPolicy="no-referrer"
            className="w-full h-[18dvh] min-h-[140px] md:h-[30dvh] md:min-h-[200px] max-h-[380px] rounded-xl border border-border bg-white"
            onLoad={() => setStatus('Preview loaded. If it looks blank, that site blocks previews — use New tab.')} />
        )}
        <details className="rounded-xl border border-teal-500/40 bg-teal-500/5 px-3 py-2 space-y-2"><summary className="text-sm font-medium cursor-pointer">Control in your Chrome</summary>
          <div className="text-sm font-medium" role="status">{extensionStatusLabel(extState)}</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={!url || !ext || extBusy} onClick={() => extDo('openTab', { url })} className="min-h-[40px] px-3 rounded-lg bg-teal-600 text-white text-sm disabled:opacity-40">Open in Chrome</button>
            <button type="button" disabled={!url || extBusy} onClick={() => ext ? extDo('readPage', {}) : serverRead()} className="min-h-[40px] px-3 rounded-lg border border-border text-sm disabled:opacity-40">Read page</button>
            <button type="button" onClick={() => extDo('stopTask', {})} className="min-h-[40px] px-3 rounded-lg bg-red-600 text-white text-sm">■ Stop task</button>
          </div>
          <div className="flex gap-2">
            <input className="flex-1 min-w-0 min-h-[44px] rounded-lg border border-border bg-transparent px-3 text-sm" value={task}
              onChange={e => setTask(e.target.value)} onKeyDown={e => e.key === 'Enter' && task && runChromeTask(task)}
              placeholder="Tell AI what to do in Chrome… e.g. open GitHub, check my GitHub, scroll down" aria-label="Chrome task" />
            <button type="button" disabled={extBusy || !task.trim()} onClick={() => task && runChromeTask(task)} className="min-h-[44px] px-4 rounded-lg bg-foreground text-background text-sm disabled:opacity-40">{extBusy ? 'Running…' : 'Run'}</button>
          </div>
          <div className="text-xs text-muted-foreground">Steps: open / search / click / type / scroll / read / summarize / fill form. Approval asked before submit, login, purchase or send.</div>
          {taskLog.length > 0 && <ol aria-label="Task steps" className="text-xs max-h-32 overflow-auto rounded-lg bg-background/60 p-2 space-y-1">{taskLog.map((l, i) => <li key={i} className={l.status === 'done' ? 'text-teal-700 dark:text-teal-300' : l.status === 'blocked' ? 'text-amber-700 dark:text-amber-300' : l.status === 'stopped' ? 'text-red-700 dark:text-red-300' : ''}>{l.status === 'done' ? '✓ ' : l.status === 'blocked' ? '⚠ ' : l.status === 'stopped' ? '■ ' : '• '}{l.message}</li>)}</ol>}
          {pageText && <div className="text-xs whitespace-pre-wrap max-h-32 overflow-auto rounded-lg bg-background/60 p-2">{pageText}</div>}
          {!ext && <details className="text-xs"><summary className="cursor-pointer underline">Install LBC Browser extension (2 min)</summary>
            <ol className="list-decimal ml-4 mt-1 space-y-1">{EXT_INSTALL_STEPS.map((s, i) => <li key={i}>{s}</li>)}</ol></details>}
        </details>
        <details className="rounded-xl border border-violet-500/40 bg-violet-500/5 px-3 py-2 space-y-2"><summary className="text-sm font-medium cursor-pointer">Agent computer</summary>
          <div className="text-sm font-medium">Agent computer {ac?.connected ? 'connected ✓ — his own browser, no extension needed' : 'not connected yet'}</div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={acRun} className="min-h-[40px] px-3 rounded-lg bg-violet-600 text-white text-sm">Run on agent computer</button>
            {acTask?.status === 'waiting_approval' && <>
              <button type="button" onClick={async () => setAcTask(await agentComputerApprove(acTask.id, true))} className="min-h-[40px] px-3 rounded-lg bg-amber-600 text-white text-sm">Approve step</button>
              <button type="button" onClick={async () => setAcTask(await agentComputerApprove(acTask.id, false))} className="min-h-[40px] px-3 rounded-lg border border-border text-sm">Decline</button></>}
          </div>
          <div className="text-xs text-muted-foreground">Uses the task box above. Submit / login / purchase steps pause for your approval.</div>
          {acTask?.logs?.length > 0 && <div className="text-xs whitespace-pre-wrap max-h-32 overflow-auto rounded-lg bg-background/60 p-2">{acTask.logs.map((l, i) => <div key={i}>{l.status}: {l.message}</div>)}</div>}
          {!ac?.connected && <details className="text-xs"><summary className="cursor-pointer underline">Set up the agent computer (server)</summary>
            <ol className="list-decimal ml-4 mt-1 space-y-1">{AGENT_COMPUTER_SETUP.map((s, i) => <li key={i}>{s}</li>)}</ol></details>}
        </details>
        {sources.length > 0 && (
          <div className="text-xs text-muted-foreground">Sources / opened: {sources.map(s => (
            <a key={s} className="underline break-all mr-2" href={s} target="_blank" rel="noreferrer">{s}</a>))}
          </div>
        )}
      </div>
    </section>
  );
}
