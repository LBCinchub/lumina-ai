import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Globe, Mic, Search, ShieldCheck, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { toBrowserUrl, needsApproval } from '@/lib/webBrowser';

// Agent Web Browser: open/search with preview, status and sources.
// Honest limit: some sites block in-app preview (then open in a new tab);
// full agent clicking/typing on live sites needs the browser engine —
// until then the agent reads/searches and YOU approve any submit/login/pay.
export default function WebBrowser() {
  const [params] = useSearchParams();
  const [input, setInput] = useState(params.get('q') || '');
  const [url, setUrl] = useState(() => toBrowserUrl(params.get('q') || ''));
  const [status, setStatus] = useState(url ? 'Loading preview…' : 'Type a website or search, or say it by voice.');
  const [sources, setSources] = useState(url ? [url] : []);
  const [approved, setApproved] = useState(false);
  const risky = needsApproval(input);
  const open = (value = input) => {
    const next = toBrowserUrl(value);
    if (!next) return;
    if (needsApproval(value) && !approved) { setStatus('Approval needed first: this looks like submit / login / purchase. Tick approve, then open.'); return; }
    setUrl(next); setStatus('Loading preview…'); setSources(s => [next, ...s.filter(x => x !== next)].slice(0, 8));
  };
  const voice = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { setStatus('Voice not supported in this browser — type instead, or use Chat voice.'); return; }
    const rec = new SR(); rec.lang = 'en-US';
    rec.onresult = (e) => { const text = e.results[0][0].transcript; setInput(text); open(text); };
    rec.onerror = () => setStatus('Could not hear that — try again.');
    setStatus('Listening… say “open hajwheels.com” or “search tire prices”.'); rec.start();
  };
  return (
    <div className="max-w-5xl mx-auto px-4 md:px-6 py-8 space-y-4">
      <div>
        <h1 className="font-serif text-3xl font-medium tracking-tight flex items-center gap-2"><Globe className="w-7 h-7" /> Web Browser</h1>
        <p className="text-sm text-muted-foreground mt-1">Your agent opens and searches the web here. Read-only is instant — submit, login, or purchase always needs your approval first.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Input className="flex-1 min-w-[220px] min-h-[48px]" value={input} onChange={e => setInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && open()} placeholder="Website or search — e.g. hajwheels.com" aria-label="Website or search" />
        <Button className="min-h-[48px]" onClick={() => open()}><Search className="w-4 h-4 mr-1" /> Open</Button>
        <Button className="min-h-[48px]" variant="outline" onClick={voice}><Mic className="w-4 h-4 mr-1" /> Voice</Button>
        {url && <Button className="min-h-[48px]" variant="outline" asChild><a href={url} target="_blank" rel="noreferrer"><ExternalLink className="w-4 h-4 mr-1" /> New tab</a></Button>}
      </div>
      {risky && (
        <label className="flex items-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
          <input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)} />
          <ShieldCheck className="w-4 h-4" /> I approve this submit / login / purchase step.
        </label>
      )}
      <div className="text-sm text-muted-foreground" role="status">{status}{url ? ` · ${url}` : ''}</div>
      {url && (
        <iframe key={url} title="Web page preview" src={url} sandbox="allow-scripts allow-same-origin allow-forms"
          className="w-full h-[62vh] rounded-xl border border-border bg-white"
          onLoad={() => setStatus('Preview loaded. If it looks blank, that site blocks previews — use New tab.')} />
      )}
      {sources.length > 0 && (
        <div className="text-sm"><span className="font-medium">Sources / opened:</span>
          <ul className="mt-1 space-y-1">{sources.map(s => <li key={s}><a className="underline break-all" href={s} target="_blank" rel="noreferrer">{s}</a></li>)}</ul>
        </div>
      )}
      <p className="text-xs text-muted-foreground">Backend-ready: this page is the agent browser surface (open, search, preview, sources, approval gate). Full hands-on agent browsing of live sites plugs into the same screen when the browser engine is connected.</p>
    </div>
  );
}
