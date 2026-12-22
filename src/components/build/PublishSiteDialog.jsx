import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Globe, Copy, Check, ExternalLink, X } from 'lucide-react';

const RESERVED = new Set(['www','api','app','admin','lbchub','mail','cdn','static','blog','support','help','billing','auth','login','dashboard','host','lbc','lumina','ultra','auto','hub','ai','build','studio']);
export function slugifyTitle(title) {
  const s = String(title || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32).replace(/-+$/, '');
  return s.length >= 3 ? s : '';
}
function slugError(slug) {
  if (!/^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/.test(slug) || slug.includes('--')) return '3-32 chars: lowercase letters, numbers, single hyphens.';
  if (RESERVED.has(slug)) return `"${slug}" is reserved. Pick another name.`;
  return '';
}

export default function PublishSiteDialog({ open, onClose, project, html }) {
  const [slug, setSlug] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) { setSlug(slugifyTitle(project?.title)); setError(''); setResult(null); }
  }, [open, project?.title]);

  if (!open) return null;

  const publish = async () => {
    const clean = slug.trim().toLowerCase();
    const err = slugError(clean);
    if (err) { setError(err); return; }
    if (!html) { setError('Build a page first, then publish.'); return; }
    setBusy(true); setError('');
    try {
      const res = await base44.functions.invoke('publishSite', {
        slug: clean, title: project?.title || clean, html, project_id: project?.id || '',
      });
      setResult(res.data);
    } catch (e) {
      setError(e?.response?.data?.error || e?.message || 'Publish failed. Try again.');
    } finally { setBusy(false); }
  };

  const copy = () => {
    if (!result?.url) return;
    navigator.clipboard.writeText(result.url);
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-xl border border-border/50 bg-background p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-1">
          <h2 className="flex items-center gap-2 text-sm font-semibold"><Globe className="w-4 h-4" /> Publish site</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-accent/60 text-muted-foreground"><X className="w-4 h-4" /></button>
        </div>
        <p className="text-[12px] text-muted-foreground mb-4">Your site goes live on its own subdomain. Republishing the same name updates it.</p>
        <label className="text-[11px] font-medium text-foreground/70">Site address</label>
        <div className="mt-1 flex items-center rounded-md border border-border/60 bg-muted/30 px-2.5 py-2">
          <input
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
            placeholder="my-site"
            maxLength={32}
            className="w-full bg-transparent text-sm outline-none"
          />
          <span className="text-sm text-muted-foreground shrink-0">.lbchub.site</span>
        </div>
        {error && <p className="mt-2 text-[12px] text-red-500">{error}</p>}
        {result?.url && (
          <div className="mt-3 rounded-md border border-green-500/30 bg-green-500/10 p-3">
            <p className="text-[12px] font-medium text-green-600">🎉 Live at</p>
            <div className="mt-1 flex items-center gap-2">
              <a href={result.url} target="_blank" rel="noreferrer" className="text-sm font-medium underline break-all">{result.url}</a>
              <button onClick={copy} className="p-1 rounded hover:bg-accent/60" title="Copy URL">
                {copied ? <Check className="w-3.5 h-3.5 text-green-500" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
              <a href={result.url} target="_blank" rel="noreferrer" className="p-1 rounded hover:bg-accent/60" title="Open site">
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
            {result.fallback_url && <p className="mt-1 text-[11px] text-muted-foreground">Works now: <a className="underline" href={result.fallback_url} target="_blank" rel="noreferrer">{result.fallback_url}</a></p>}
          </div>
        )}
        <button
          onClick={publish}
          disabled={busy || !html}
          className="mt-4 w-full rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {busy ? 'Publishing…' : result ? 'Republish update' : 'Publish'}
        </button>
      </div>
    </div>
  );
}
