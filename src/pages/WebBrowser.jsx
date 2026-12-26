import React, { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Globe, Mic, Search, ShieldCheck, ExternalLink, Square, BookOpenText,
  CheckCircle2, AlertTriangle, Loader2, Copy, Check, XCircle, CircleDot,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toBrowserUrl, needsApproval, parseSearchIntent, parseBrowserIntent } from '@/lib/webBrowser';
import {
  extensionRequest, dispatchBrowserInput, summarizeExtensionResult,
  sanitizePlanSteps, EXT_INSTALL_STEPS,
} from '@/lib/chromeExtension';
import ExtensionStatus, { useExtensionStatus } from '@/components/chat/ExtensionStatus';
import { parseGitHubIntent, formatGitHubSummary, invokeGitHubOverview } from '@/lib/githubIntent';
import { base44 } from '@/api/base44Client';

// Agent Web Browser. Connected LBC Ultra extension = real control of the
// user's Chrome (open / search / click / type / scroll / read), with
// approval asked in Chrome before submit/login/purchase/send. Planning
// runs through this signed-in page (base44.functions.invoke carries the
// site token) because the extension cannot authenticate to the planner
// function itself; steps are allowlist-sanitized before dispatch. Only
// when the extension is absent does this page fall back to a clearly
// labelled in-page preview. Status text always derives from the actual
// extension result/log — never from the typed input.
const QUICK_ACTIONS = [
  'Open GitHub',
  'Check my GitHub',
  'Search for LBC Network',
  'Scroll down',
  'Read the page',
];
const LOG_ICON = {
  done: <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-teal-600 dark:text-teal-400" aria-hidden="true" />,
  blocked: <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />,
  stopped: <Square className="w-3.5 h-3.5 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />,
  running: <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" aria-hidden="true" />,
  step: <CircleDot className="w-3.5 h-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />,
};
const TONE_CLASS = {
  ok: 'border-teal-500/50 bg-teal-500/10 text-teal-800 dark:text-teal-200',
  warn: 'border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-200',
  error: 'border-red-500/50 bg-red-500/10 text-red-800 dark:text-red-200',
  info: 'border-border bg-card text-foreground',
};

export default function WebBrowser() {
  const [params] = useSearchParams();
  const [input, setInput] = useState(params.get('q') || '');
  const [previewUrl, setPreviewUrl] = useState(null);
  const [status, setStatus] = useState({
    tone: 'info',
    text: 'Tell me what to do in your Chrome — open a site, check something, scroll, read a page. Or tap an example below.',
  });
  const [sources, setSources] = useState([]);
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [taskLog, setTaskLog] = useState([]);
  const [page, setPage] = useState(null);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef(null);
  const extState = useExtensionStatus();
  const connected = extState.status === 'connected';
  const checking = extState.status === 'checking';
  const risky = needsApproval(input);

  const applyResult = (r, action) => {
    const s = summarizeExtensionResult(r, { action });
    if (r?.log) setTaskLog(r.log);
    if (s.page) setPage({ ...s.page, text: s.page.text.slice(0, 6000) });
    if (s.opened.length) {
      setSources(prev => [...s.opened, ...prev.filter(x => !s.opened.includes(x))].slice(0, 8));
    }
    setStatus({ tone: s.tone, text: s.text });
    return s;
  };

  const extDo = async (action, payload) => {
    setBusy(true);
    setStatus({ tone: 'info', text: action === 'stopTask' ? 'Sending Stop to your Chrome…' : 'Working in your Chrome…' });
    try { return applyResult(await extensionRequest(action, payload), action); }
    finally { setBusy(false); }
  };

  // Smart planning via the signed-in page. Returns {reply, steps} or null
  // (signed out / planner down) — caller then runs simple extension steps.
  const plan = async (text) => {
    try {
      const res = await Promise.race([
        base44.functions.invoke('lbcExtensionPlan', { text }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('plan timeout')), 30000)),
      ]);
      const d = res?.data || {};
      if (d.error) return null;
      return { reply: String(d.reply || ''), steps: sanitizePlanSteps(d.steps) };
    } catch { return null; }
  };

  const runTask = async (text) => {
    setBusy(true);
    setStatus({ tone: 'info', text: 'Planning your task…' });
    const planned = await plan(text);
    if (planned?.reply && planned.steps.length === 0) {
      setStatus({ tone: 'info', text: planned.reply });
      setBusy(false);
      return;
    }
    if (planned?.reply) setStatus({ tone: 'info', text: planned.reply + ' Working in your Chrome…' });
    setBusy(false);
    await extDo('runTask', planned?.steps.length ? { text, steps: planned.steps } : { text });
    if (!planned) {
      setStatus(prev => prev.tone === 'ok'
        ? { ...prev, text: prev.text + ' (Smart planning was unavailable — sign in at lbchub.site for it — so simple steps ran.)' }
        : prev);
    }
  };


  // Server read/compare without the extension: browserRead fetches public
  // pages server-side (SSRF-guarded), so read/compare never needs Chrome.
  const serverRead = async (urls) => {
    setPage(null); setBusy(true); setStatus({ tone: 'info', text: `Reading ${urls.length} page(s) on the server…` });
    try {
      const results = await Promise.all(urls.slice(0, 4).map(u =>
        base44.functions.invoke('browserRead', { url: u }).then(r => r?.data || r).catch(e => ({ url: u, error: String(e?.message || e) }))));
      const ok = results.filter(r => r && !r.error && (r.text || r.title || r.heading));
      setSources(prev => [...urls, ...prev.filter(x => !urls.includes(x))].slice(0, 8));
      if (ok.length) {
        const lines = ok.map(r => `${r.url || ''} — heading: ${r.heading || r.title || '(none found)'}`);
        const same = ok.length > 1 && ok.every(r => (r.heading || r.title || '') === (ok[0].heading || ok[0].title || ''));
        setPage({ title: ok.map(r => r.title || r.url).join('  vs  '), url: ok[0].url || urls[0],
          text: ok.map(r => `${r.url || ''}\nHeading: ${r.heading || r.title || '(none found)'}\n${String(r.text || '').slice(0, 3000)}`).join('\n\n---\n\n') });
        const failed=results.filter(r=>!ok.includes(r)); setStatus({ tone: failed.length?'warn':'ok', text: `Read ${ok.length} page(s) without the extension.${failed.length?` Could not read: ${failed.map(f=>f.url||'').join(', ')}.` : ''}  ${lines.join(' · ')}${ok.length > 1 ? (same ? ' — headings match.' : ' — headings differ.') : ''}` });
        setTaskLog(prev => [...prev, ...ok.map(r => ({ status: 'done', message: `Server-read ${r.url || ''}: ${r.heading || r.title || 'page read'}` }))].slice(-30));
      } else {
        setStatus({ tone: 'warn', text: 'Server could not read those pages (blocked or unreachable). Preview below, or connect the extension for your Chrome.' });
        setPreviewUrl(urls[0]);
      }
      return ok.length > 0;
    } finally { setBusy(false); }
  };

  const open = async (value = input) => {
    const text = String(value).trim();
    if (!text || busy) return;
    setInput(text);
    if (needsApproval(text) && !approved) {
      setStatus({ tone: 'warn', text: 'Approval needed first: this looks like submit / login / purchase. Tick approve below, then run — Chrome will ask again before the risky step.' });
      return;
    }
    // Search/browser/estimate first — GitHub must not hijack them.
    const searchFirst = parseSearchIntent(text) || parseBrowserIntent(text);
    const gh = searchFirst ? null : parseGitHubIntent(text);
    if (gh) {
      // Every GitHub attempt is recorded in the log — success or blocked.
      const logGh = (status, message) => setTaskLog(prev => [...prev, { status, message }].slice(-30));
      if (gh.action === 'open') {
        logGh('step', 'Opening github.com in your Chrome…');
        if (connected) { await extDo('openTab', { url: 'https://github.com' }); }
        else { setPreviewUrl('https://github.com'); setStatus({ tone: 'warn', text: 'Preview only — extension not detected. Connect LBC Ultra for real Chrome control.' }); logGh('blocked', 'Extension not detected — preview only.'); }
        return;
      }
      setBusy(true); setStatus({ tone: 'info', text: 'Checking your GitHub…' });
      try {
        if (gh.action === 'connect') {
          setStatus({ tone: 'info', text: 'Open the GitHub page to connect your account — one sign-in, then ask me to check it here.' });
          setSources(prev => ['https://lbchub.site/github', ...prev].slice(0, 8));
          logGh('blocked', 'GitHub connect needed — open lbchub.site/github.');
        } else {
          const data = await invokeGitHubOverview((n, p) => base44.functions.invoke(n, p));
          const summary = formatGitHubSummary(data);
          const fixNote = gh.action === 'fix' && data.connected
            ? ' Tell me the exact fix and repo; I will prepare a branch + pull request for your approval — nothing merges without you.' : '';
          setStatus({ tone: data.connected ? 'ok' : 'warn', text: summary + fixNote });
          logGh(data.connected ? 'done' : 'blocked', summary);
          if (data.connected) {
            const links = ['https://github.com', ...(data.prs || []).slice(0, 5).map(pr => pr.url)];
            setSources(prev => [...links, ...prev.filter(x => !links.includes(x))].slice(0, 8));
            if (connected) await extDo('openTab', { url: 'https://github.com' });
          } else {
            setSources(prev => ['https://lbchub.site/github', ...prev].slice(0, 8));
          }
        }
      } finally { setBusy(false); }
      return;
    }
    const urlsInText = [...new Set([...(text.match(/https?:\/\/[^\s)]+/gi) || []), ...((text.match(/\b(?:www\.)?[a-z0-9-]+\.[a-z]{2,}(?:\.[a-z]{2})?\b/gi)||[]).map(d=>'https://'+d))].map(u => u.replace(/[.,;]+$/, '')))];
    if (!connected && urlsInText.length && /\b(read|open|compare|heading|check|what)/i.test(text)) { await serverRead(urlsInText); return; }
    if (!connected && /^read( the)? page$/i.test(text) && (previewUrl || sources[0])) { await serverRead([previewUrl || sources[0]]); return; }
    const route = dispatchBrowserInput(text, { connected, url: toBrowserUrl(text) });
    if (route.kind === 'chat') {
      setBusy(true);
      const planned = connected ? await plan(text) : null;
      setBusy(false);
      setStatus({
        tone: 'info',
        text: planned?.reply || 'Hey! I can control your Chrome from here — try “Open GitHub”, “Check my GitHub”, “Scroll down”, or “Read the page”.',
      });
      return;
    }
    if (route.kind === 'needs-extension') {
      setStatus({ tone: 'warn', text: 'That needs hands-on control of your Chrome, and the LBC Ultra extension is not detected. Install/open it (below), refresh, then run it again. Preview below can only show pages.' });
      return;
    }
    if (route.kind === 'extension') {
      setPreviewUrl(null);
      if (route.action === 'runTask') await runTask(text);
      else await extDo(route.action, route.payload);
      return;
    }
    // Preview fallback only (extension absent): some sites block framing.
    if (!route.url) return;
    setPreviewUrl(route.url);
    setStatus({ tone: 'warn', text: 'Preview only — extension not detected, so this loads inside the page and some sites block it. Connect LBC Ultra for real Chrome control.' });
    setSources(s => [route.url, ...s.filter(x => x !== route.url)].slice(0, 8));
  };

  const voice = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setStatus({ tone: 'warn', text: 'Voice is not supported in this browser — type instead, or use Chat voice.' }); return; }
    const rec = new SR(); rec.lang = 'en-CA';
    rec.onresult = (e) => open(e.results[0][0].transcript);
    rec.onerror = () => setStatus({ tone: 'warn', text: 'Could not hear that — try again.' });
    setStatus({ tone: 'info', text: 'Listening… say “open GitHub” or “check my GitHub, then read the page”.' });
    rec.start();
  };

  const copyPage = async () => {
    try { await navigator.clipboard.writeText(page?.text || ''); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { setStatus({ tone: 'warn', text: 'Copy was blocked by the browser — select the text below and copy it manually.' }); }
  };

  const lastSource = sources[0];

  return (
    <div className="max-w-5xl mx-auto px-4 md:px-6 py-8 space-y-4">
      <div>
        <h1 className="font-serif text-3xl font-medium tracking-tight flex items-center gap-2">
          <Globe className="w-7 h-7" aria-hidden="true" /> Web Browser
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Your agent controls your real Chrome when the extension is connected — open, search, click,
          type, scroll, read. Submit, login, purchase, or send always needs your approval first.
        </p>
      </div>

      {/* Connected / checking / not-detected banner */}
      <section
        aria-label="Extension connection"
        className={`rounded-xl border px-4 py-3 ${connected ? TONE_CLASS.ok : checking ? TONE_CLASS.info : TONE_CLASS.warn}`}
      >
        <div className="flex flex-wrap items-center gap-3">
          {connected
            ? <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden="true" />
            : checking
              ? <Loader2 className="w-5 h-5 shrink-0 animate-spin" aria-hidden="true" />
              : <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />}
          <div className="min-w-[220px] flex-1">
            <p className="text-sm font-semibold">
              {connected
                ? `Connected to your Chrome${extState.version ? ` · LBC Ultra v${extState.version}` : ''}`
                : checking ? 'Checking for the LBC Ultra extension…' : 'Extension not detected'}
            </p>
            <p className="text-xs mt-0.5 opacity-90">
              {connected
                ? 'Tasks below run in your real Chrome. Approval is asked in Chrome before submit, login, purchase, or send.'
                : checking
                  ? 'One moment — verifying the extension answers.'
                  : 'Without it I can still read and compare public pages on the server; connect LBC Ultra for hands-on control of your Chrome.'}
            </p>
          </div>
          {!connected && !checking && (
            <Button className="min-h-[44px]" disabled aria-disabled="true" title="Chrome Web Store listing coming soon">
              Add to Chrome — coming soon
            </Button>
          )}
        </div>
        <ExtensionStatus state={extState} showSteps={!connected && !checking} className="mt-2" />
        {!connected && !checking && (
          <details className="text-xs mt-2">
            <summary className="cursor-pointer underline font-medium">Already installed, or testing?</summary>
            <ol className="list-decimal ml-4 mt-1 space-y-1">
              {EXT_INSTALL_STEPS.map((s, i) => <li key={i}>{s}</li>)}
            </ol>
          </details>
        )}
      </section>

      {/* Task input */}
      <div className="flex flex-wrap gap-2">
        <Input
          ref={inputRef}
          className="flex-1 min-w-[220px] min-h-[48px]"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && open()}
          placeholder={connected ? 'Tell me what to do — e.g. open GitHub, check my GitHub, scroll down' : 'Website or search — e.g. github.com'}
          aria-label="Browser task, website, or search"
        />
        <Button className="min-h-[48px]" disabled={busy || !input.trim()} onClick={() => open()} aria-busy={busy}>
          {busy
            ? <><Loader2 className="w-4 h-4 mr-1 animate-spin" aria-hidden="true" /> Running…</>
            : <><Search className="w-4 h-4 mr-1" aria-hidden="true" /> {connected ? 'Run in Chrome' : 'Open preview'}</>}
        </Button>
        <Button className="min-h-[48px]" variant="outline" disabled={busy} onClick={voice}>
          <Mic className="w-4 h-4 mr-1" aria-hidden="true" /> Voice
        </Button>
        {(connected || previewUrl || sources[0]) && (
          <>
            <Button className="min-h-[48px]" variant="outline" disabled={busy} onClick={() => connected ? extDo('readPage', {}) : serverRead([previewUrl || sources[0]])}>
              <BookOpenText className="w-4 h-4 mr-1" aria-hidden="true" /> Read page
            </Button>
            <Button className="min-h-[48px]" variant="destructive" onClick={() => extDo('stopTask', {})} aria-label="Stop the task running in Chrome">
              <Square className="w-4 h-4 mr-1" aria-hidden="true" /> Stop
            </Button>
          </>
        )}
        {lastSource && (
          <Button className="min-h-[48px]" variant="outline" asChild>
            <a href={lastSource} target="_blank" rel="noreferrer">
              <ExternalLink className="w-4 h-4 mr-1" aria-hidden="true" /> New tab
            </a>
          </Button>
        )}
      </div>

      {/* Quick actions */}
      <div className="flex flex-wrap gap-2" aria-label="Example tasks">
        {QUICK_ACTIONS.map(q => (
          <button
            key={q} type="button" disabled={busy}
            onClick={() => open(q)}
            className="min-h-[40px] px-3 rounded-full border border-border bg-card text-sm hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {risky && (
        <label className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          <input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)} />
          <ShieldCheck className="w-4 h-4" aria-hidden="true" /> I approve this submit / login / purchase step. Chrome will ask again before it happens.
        </label>
      )}

      {/* Status — derived from the actual result, announced politely */}
      <div
        role="status" aria-live="polite"
        className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${TONE_CLASS[status.tone] || TONE_CLASS.info}`}
      >
        {status.tone === 'ok' && <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />}
        {status.tone === 'warn' && <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />}
        {status.tone === 'error' && <XCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />}
        {busy && <Loader2 className="w-4 h-4 mt-0.5 shrink-0 animate-spin" aria-hidden="true" />}
        <span className="break-words">{status.text}</span>
      </div>

      {/* Step log */}
      {taskLog.length > 0 && (
        <section aria-label="Task steps" className="rounded-xl border border-border bg-card p-3">
          <h2 className="text-sm font-semibold mb-2">Steps in your Chrome</h2>
          <ol className="space-y-1.5 max-h-56 overflow-auto text-sm">
            {taskLog.map((l, i) => (
              <li key={i} className="flex items-start gap-2">
                {LOG_ICON[l.status] || LOG_ICON.step}
                <span className="flex-1 break-words">{l.message}</span>
                {l.at && (
                  <time className="text-xs text-muted-foreground shrink-0" dateTime={l.at}>
                    {new Date(l.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}
                  </time>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {/* Read-page result */}
      {page && (
        <section aria-label="Page text from Chrome" className="rounded-xl border border-border bg-card p-3 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold flex-1 min-w-[180px] break-words">{page.title || 'Page text'}</h2>
            <Button size="sm" variant="outline" onClick={copyPage} aria-label="Copy page text">
              {copied ? <Check className="w-3.5 h-3.5 mr-1" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5 mr-1" aria-hidden="true" />}
              {copied ? 'Copied' : 'Copy text'}
            </Button>
          </div>
          {page.url && (
            <a className="text-xs underline break-all block" href={page.url} target="_blank" rel="noreferrer">{page.url}</a>
          )}
          <div className="text-sm whitespace-pre-wrap max-h-64 overflow-auto rounded-lg bg-background/60 p-3">{page.text}</div>
        </section>
      )}

      {/* Empty state */}
      {!taskLog.length && !page && !previewUrl && (
        <section aria-label="Getting started" className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground space-y-1">
          <p className="font-medium text-foreground">Nothing run yet.</p>
          <p>
            {connected
              ? 'Try “Open GitHub”, then “Scroll down”, then “Read the page”. Steps and results will show here, exactly as they happen in your Chrome.'
              : 'Connect the extension above for real Chrome control, or preview a website here — previews are labelled and some sites block them.'}
          </p>
        </section>
      )}

      {/* Preview fallback — only when the extension is absent */}
      {!connected && previewUrl && (
        <figure className="space-y-1">
          <figcaption className="text-xs text-muted-foreground">
            Preview only (extension not detected): <span className="break-all">{previewUrl}</span>
          </figcaption>
          <iframe
            key={previewUrl} title="Web page preview (extension not detected)" src={previewUrl}
            sandbox="allow-scripts"
            className="w-full h-[62vh] rounded-xl border border-border bg-white"
            onLoad={() => setStatus({ tone: 'warn', text: 'Preview loaded. If it looks blank, that site blocks previews — connect the extension, or use New tab.' })}
          />
        </figure>
      )}

      {sources.length > 0 && (
        <div className="text-sm">
          <span className="font-medium">Opened / read:</span>
          <ul className="mt-1 space-y-1">
            {sources.map(s => (
              <li key={s}><a className="underline break-all" href={s} target="_blank" rel="noreferrer">{s}</a></li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {connected
          ? 'Connected: tasks above run in your Chrome through LBC Ultra. Approval is asked before submit, login, purchase, or send; Stop halts the task. Passwords and payment details are never asked for here.'
          : 'Preview fallback: without the extension this page can only preview sites, and many block previewing. Connect LBC Ultra for hands-on browsing in your Chrome.'}
      </p>
    </div>
  );
}
