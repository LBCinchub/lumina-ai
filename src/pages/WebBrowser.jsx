import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Globe, Mic, Search, ShieldCheck, ExternalLink, Square, BookOpenText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toBrowserUrl, needsApproval } from '@/lib/webBrowser';
import { extensionRequest, dispatchBrowserInput } from '@/lib/chromeExtension';
import ExtensionStatus, { useExtensionStatus } from '@/components/chat/ExtensionStatus';

// Agent Web Browser. When the LBC Ultra extension is connected, tasks run
// in the user's real Chrome via the extension bridge (approval-gated there
// before submit/login/purchase/send). Only when it is absent does this page
// fall back to the in-page preview, clearly labelled as preview-only.
export default function WebBrowser() {
  const [params] = useSearchParams();
  const [input, setInput] = useState(params.get('q') || '');
  const [url, setUrl] = useState(() => toBrowserUrl(params.get('q') || ''));
  const [status, setStatus] = useState(url ? 'Loading preview…' : 'Type a website, search, or task — or say it by voice.');
  const [sources, setSources] = useState(url ? [url] : []);
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [taskLog, setTaskLog] = useState([]);
  const [pageText, setPageText] = useState('');
  const extState = useExtensionStatus();
  const connected = extState.status === 'connected';
  const risky = needsApproval(input);

  const applyResult = (r) => {
    if (r?.log) setTaskLog(r.log);
    if (r?.page) setPageText((r.page.title || '') + '\n' + (r.page.text || '').slice(0, 3000));
    if (r?.result?.text) setPageText((r.result.title || '') + '\n' + r.result.text.slice(0, 3000));
    if (r?.url) setSources(s => [r.url, ...s.filter(x => x !== r.url)].slice(0, 8));
    setStatus(r?.ok
      ? 'Extension: done in your Chrome.'
      : 'Extension: ' + (r?.error || 'failed — check the log below, or click the LBC icon → Grant page access.'));
  };

  const extDo = async (action, payload) => {
    setBusy(true);
    setStatus('Extension: working in your Chrome…');
    try { applyResult(await extensionRequest(action, payload)); }
    finally { setBusy(false); }
  };

  const open = async (value = input) => {
    const text = String(value).trim();
    if (!text) return;
    if (needsApproval(text) && !approved) {
      setStatus('Approval needed first: this looks like submit / login / purchase. Tick approve, then open — the extension will ask again before the risky step.');
      return;
    }
    const next = toBrowserUrl(text);
    const route = dispatchBrowserInput(text, { connected, url: next });
    if (route.kind === 'extension') {
      if (next) setUrl(next);
      await extDo(route.action, route.payload);
      return;
    }
    // Preview fallback only (extension absent): some sites block framing.
    if (!next) return;
    setUrl(next);
    setStatus('Preview only — extension not detected, so this loads inside the page and some sites block it. Install/open LBC Ultra for real Chrome browsing.');
    setSources(s => [next, ...s.filter(x => x !== next)].slice(0, 8));
  };

  const voice = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setStatus('Voice not supported in this browser — type instead, or use Chat voice.'); return; }
    const rec = new SR(); rec.lang = 'en-CA';
    rec.onresult = (e) => { const text = e.results[0][0].transcript; setInput(text); open(text); };
    rec.onerror = () => setStatus('Could not hear that — try again.');
    setStatus('Listening… say “search LBC Network” or “open hajwheels.com, then read the page”.'); rec.start();
  };

  return (
    <div className="max-w-5xl mx-auto px-4 md:px-6 py-8 space-y-4">
      <div>
        <h1 className="font-serif text-3xl font-medium tracking-tight flex items-center gap-2"><Globe className="w-7 h-7" /> Web Browser</h1>
        <p className="text-sm text-muted-foreground mt-1">Your agent opens, searches, and does tasks in your real Chrome when the extension is connected. Submit, login, purchase, or send always needs your approval first.</p>
        <ExtensionStatus state={extState} className="mt-3" />
      </div>
      <div className="flex flex-wrap gap-2">
        <Input className="flex-1 min-w-[220px] min-h-[48px]" value={input} onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && open()}
          placeholder={connected ? 'Task, search, or website — e.g. search LBC Network' : 'Website or search — e.g. hajwheels.com'}
          aria-label="Website, search, or browser task" />
        <Button className="min-h-[48px]" disabled={busy} onClick={() => open()}>
          <Search className="w-4 h-4 mr-1" /> {connected ? 'Run in Chrome' : 'Open preview'}
        </Button>
        <Button className="min-h-[48px]" variant="outline" onClick={voice}><Mic className="w-4 h-4 mr-1" /> Voice</Button>
        {connected && (
          <>
            <Button className="min-h-[48px]" variant="outline" disabled={busy} onClick={() => extDo('readPage', {})}>
              <BookOpenText className="w-4 h-4 mr-1" /> Read page
            </Button>
            <Button className="min-h-[48px]" variant="destructive" onClick={() => extDo('stopTask', {})}>
              <Square className="w-4 h-4 mr-1" /> Stop
            </Button>
          </>
        )}
        {url && <Button className="min-h-[48px]" variant="outline" asChild><a href={url} target="_blank" rel="noreferrer"><ExternalLink className="w-4 h-4 mr-1" /> New tab</a></Button>}
      </div>
      {risky && (
        <label className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          <input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)} />
          <ShieldCheck className="w-4 h-4" /> I approve this submit / login / purchase step.
        </label>
      )}
      <div className="text-sm text-muted-foreground" role="status">{status}{url ? ` · ${url}` : ''}</div>
      {taskLog.length > 0 && (
        <div className="text-xs whitespace-pre-wrap max-h-40 overflow-auto rounded-lg border border-border bg-card p-3" aria-label="Extension task log">
          {taskLog.map((l, i) => <div key={i}>{l.status}: {l.message}</div>)}
        </div>
      )}
      {pageText && (
        <div className="text-xs whitespace-pre-wrap max-h-48 overflow-auto rounded-lg border border-border bg-card p-3" aria-label="Page text from extension">{pageText}</div>
      )}
      {!connected && url && (
        <iframe key={url} title="Web page preview (extension not detected)" src={url} sandbox="allow-scripts allow-same-origin allow-forms"
          className="w-full h-[62vh] rounded-xl border border-border bg-white"
          onLoad={() => setStatus('Preview loaded. If it looks blank, that site blocks previews — install/open the extension, or use New tab.')} />
      )}
      {sources.length > 0 && (
        <div className="text-sm"><span className="font-medium">Sources / opened:</span>
          <ul className="mt-1 space-y-1">{sources.map(s => <li key={s}><a className="underline break-all" href={s} target="_blank" rel="noreferrer">{s}</a></li>)}</ul>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        {connected
          ? 'Connected: tasks above run in your Chrome through LBC Ultra. Approval is asked before submit, login, purchase, or send; Stop halts the task.'
          : 'Preview fallback: without the extension this page can only preview sites, and many block previewing. Connect LBC Ultra for hands-on browsing in your Chrome.'}
      </p>
    </div>
  );
}
