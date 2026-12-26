import React, { useCallback, useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import PageHeader from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';
import AvatarMaker from '@/components/studio/AvatarMaker';
import VideoSegmentsPlayer from '@/components/chat/VideoSegmentsPlayer';
import { cn } from '@/lib/utils';
import { Image as ImageIcon, Clapperboard, Mic, Upload, CircleUserRound, Loader2, Download } from 'lucide-react';

// LBC Studio — one home for creating: upgraded Image Studio, new Video
// Studio (same verified video jobs as chat), and Voice direction (how the
// agent acts and talks). Everything runs on the existing backends:
// lbcTwinImage for images, videoJobs for video, lbcVoice (LBC API) for voice.

const IMAGE_STYLES = [
  { id: 'photo', label: 'Photo', suffix: ', photorealistic, natural light, high detail' },
  { id: 'cinematic', label: 'Cinematic', suffix: ', cinematic lighting, film still, dramatic composition' },
  { id: 'anime', label: 'Anime', suffix: ', anime style, vibrant, clean line art' },
  { id: 'poster', label: 'Poster', suffix: ', bold poster design, strong typography space, high contrast' },
  { id: 'product', label: 'Product', suffix: ', studio product photography, clean background, soft shadows' },
  { id: 'none', label: 'No style', suffix: '' },
];
const ASPECTS = [
  { id: '16:9', label: 'Wide 16:9' },
  { id: '9:16', label: 'Vertical 9:16' },
  { id: '1:1', label: 'Square 1:1' },
];
// Video provider renders 16:9 / 9:16 only, max 8s per scene — longer videos
// are built scene by scene up to 2 minutes and play as one film.
const VIDEO_ASPECTS = ASPECTS.slice(0, 2);
const VIDEO_DURATIONS = [
  { id: 8, label: '8 sec' },
  { id: 16, label: '16 sec' },
  { id: 30, label: '30 sec' },
  { id: 60, label: '1 min' },
  { id: 90, label: '1.5 min' },
  { id: 120, label: '2 min' },
];

const chip = (active) => cn(
  'px-3 py-1.5 rounded-full border text-xs transition-colors min-h-[36px]',
  active ? 'border-foreground bg-foreground text-background' : 'border-border text-muted-foreground hover:text-foreground',
);

function ImageStudioTab() {
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState('photo');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState([]);
  const fileRef = useRef(null);

  const loadSaved = useCallback(async () => {
    try {
      const res = await base44.functions.invoke('lbcTwinImage', { action: 'get_saved_images' });
      setSaved(res?.data?.images || res?.images || []);
    } catch (_) { setSaved([]); }
  }, []);
  useEffect(() => { loadSaved(); }, [loadSaved]);

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusy(true); setError('');
    try {
      const up = await base44.integrations.Core.UploadFile({ file: f });
      setReferenceUrl(up.file_url);
    } catch (_) { setError('Upload failed. Try a smaller image.'); }
    finally { setBusy(false); }
  };

  const generate = async () => {
    if (!prompt.trim() || busy) return;
    setBusy(true); setError(''); setResult(null);
    const styled = prompt.trim() + (IMAGE_STYLES.find((s) => s.id === style)?.suffix || '');
    try {
      const res = referenceUrl
        ? await base44.functions.invoke('lbcTwinImage', { action: 'edit_reference', prompt: styled, reference_image_url: referenceUrl })
        : await base44.functions.invoke('lbcTwinImage', { action: 'generate_with_text', prompt: styled });
      const d = res?.data || res || {};
      const url = d.image_url || d.base_image_url;
      if (url) setResult(url);
      else setError(d.error || 'Image could not be created. Try a different description.');
      loadSaved();
    } catch (e) { setError(e?.message || 'Image creation failed.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3}
        placeholder="Describe the image. Include any text for signs, banners, or captions."
        className="w-full px-3 py-2 rounded-md border border-input bg-transparent text-sm resize-none" />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Image style">
        {IMAGE_STYLES.map((s) => (
          <button key={s.id} type="button" className={chip(style === s.id)} onClick={() => setStyle(s.id)}>{s.label}</button>
        ))}
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <button type="button" onClick={() => fileRef.current?.click()}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border text-xs text-muted-foreground hover:text-foreground min-h-[36px]">
          <Upload className="w-3.5 h-3.5" /> {referenceUrl ? 'Reference added' : 'Reference photo (optional)'}
        </button>
        <input ref={fileRef} type="file" accept="image/*" onChange={onFile} className="hidden" />
        {referenceUrl && <button type="button" className="text-xs text-muted-foreground" onClick={() => setReferenceUrl('')}>Remove reference</button>}
      </div>
      <Button onClick={generate} disabled={busy || !prompt.trim()} className="w-full min-h-[44px]">
        {busy ? <><Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> Creating…</> : referenceUrl ? 'Edit Reference' : 'Generate Image'}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {result && (
        <div className="rounded-xl border border-border overflow-hidden">
          <img src={result} alt={prompt} className="w-full" />
          <a href={result} target="_blank" rel="noreferrer" download
            className="flex items-center gap-1.5 px-3 py-2 text-xs border-t border-border hover:bg-accent">
            <Download className="w-3.5 h-3.5" /> Download
          </a>
        </div>
      )}
      {saved.length > 0 && (
        <div>
          <h3 className="text-sm font-medium mb-2">Your Images</h3>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {saved.map((s) => (
              <figure key={s.id} className="rounded-lg border border-border overflow-hidden">
                <img src={s.image_url} alt={s.prompt || 'saved image'} className="w-full h-32 object-cover" />
                <figcaption className="text-[11px] text-muted-foreground px-2 py-1.5 truncate">{s.prompt || s.kind}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function VideoStudioTab() {
  const [prompt, setPrompt] = useState('');
  const [aspect, setAspect] = useState('16:9');
  const [duration, setDuration] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [jobs, setJobs] = useState([]);
  const drivingRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const res = await base44.functions.invoke('videoJobs', { action: 'list' });
      setJobs(res?.data?.jobs || res?.jobs || []);
    } catch (_) { /* list is best-effort */ }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!jobs.some((j) => ['queued', 'running'].includes(j.status))) return undefined;
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [jobs, load]);

  // Drive scene-by-scene rendering: each "run" call renders one scene
  // (provider max 8s); keep going until the job is ready or failed.
  useEffect(() => {
    const active = jobs.find((j) => ['queued', 'running'].includes(j.status));
    if (!active || drivingRef.current) return undefined;
    drivingRef.current = true;
    let cancelled = false;
    (async () => {
      try {
        const res = await base44.functions.invoke('videoJobs', { action: 'run', job_id: active.id });
        const updated = res?.data?.job;
        if (!cancelled && updated) {
          setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
          if (updated.status === 'running' && updated.segments_done === active.segments_done) {
            await new Promise((r) => setTimeout(r, 12000));
            if (!cancelled) load();
          }
        }
      } catch (_) {
        if (!cancelled) setTimeout(load, 8000);
      } finally {
        drivingRef.current = false;
      }
    })();
    return () => { cancelled = true; };
  }, [jobs, load]);

  const retry = async (jobId) => {
    setJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, status: 'running', error: '' } : j)));
    try {
      const res = await base44.functions.invoke('videoJobs', { action: 'retry', job_id: jobId });
      const updated = res?.data?.job;
      if (updated) setJobs((prev) => prev.map((j) => (j.id === updated.id ? updated : j)));
    } catch (_) { load(); }
  };

  const create = async () => {
    if (!prompt.trim() || busy) return;
    setBusy(true); setError('');
    try {
      const res = await base44.functions.invoke('videoJobs', { action: 'create', prompt: prompt.trim(), aspect_ratio: aspect, duration_seconds: duration });
      const d = res?.data || res || {};
      if (d.error) setError(d.error);
      else { setPrompt(''); if (d.job) setJobs((prev) => [d.job, ...prev.filter((j) => j.id !== d.job.id)]); await load(); }
    } catch (e) { setError(e?.message || 'Video could not be started.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3}
        placeholder="Describe the video scene — subject, action, setting, mood. Example: A red sports car driving through a neon city at night, cinematic."
        className="w-full px-3 py-2 rounded-md border border-input bg-transparent text-sm resize-none" />
      <div className="flex flex-wrap gap-2" role="group" aria-label="Video shape">
        {VIDEO_ASPECTS.map((a) => (
          <button key={a.id} type="button" className={chip(aspect === a.id)} onClick={() => setAspect(a.id)}>{a.label}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Video length">
        {VIDEO_DURATIONS.map((d) => (
          <button key={d.id} type="button" className={chip(duration === d.id)} onClick={() => setDuration(d.id)} aria-pressed={duration === d.id}>{d.label}</button>
        ))}
      </div>
      <Button onClick={create} disabled={busy || !prompt.trim()} className="w-full min-h-[44px]">
        {busy ? <><Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> Starting…</> : 'Generate Preview Draft'}
      </Button>
      <p className="text-[12px] text-muted-foreground">Preview draft only — nothing is posted or published. Free for everyone — videos up to 2 minutes. Longer videos are made scene by scene (about a minute per scene) and play as one film below. Keep this tab open while it renders.</p>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="space-y-3">
        {jobs.map((j) => (
          <div key={j.id} className="rounded-xl border border-border p-3 space-y-2">
            <p className="text-sm">{j.prompt}</p>
            <p className="text-[12px] text-muted-foreground capitalize">
              {j.status}{j.aspect_ratio ? ` · ${j.aspect_ratio}` : ''}{j.duration_seconds ? ` · ${j.duration_seconds}s` : ''}
              {['queued', 'running'].includes(j.status) && j.segments_total > 1
                ? ` · scene ${Math.min((j.segments_done || 0) + 1, j.segments_total)} of ${j.segments_total}` : ''}
            </p>
            {['queued', 'running'].includes(j.status) && (
              <div className="h-1.5 rounded-full bg-muted overflow-hidden" role="progressbar"
                aria-valuenow={j.segments_done || 0} aria-valuemin={0} aria-valuemax={j.segments_total || 1}>
                <div className="h-full bg-primary transition-all"
                  style={{ width: `${Math.round(((j.segments_done || 0) / (j.segments_total || 1)) * 100)}%` }} />
              </div>
            )}
            {j.status === 'ready' && (j.segments?.length || j.video_url) && (
              <VideoSegmentsPlayer job={j} vertical={j.aspect_ratio === '9:16'} />
            )}
            {j.status === 'failed' && (
              <div className="space-y-2">
                <p className="text-sm text-destructive">{j.error || 'This video could not be created.'}</p>
                {j.can_retry && (
                  <Button variant="outline" size="sm" onClick={() => retry(j.id)}>Try Again{j.segments_done ? ` — continue from scene ${j.segments_done + 1}` : ''}</Button>
                )}
              </div>
            )}
          </div>
        ))}
        {jobs.length === 0 && <p className="text-sm text-muted-foreground text-center py-6">No videos yet. Describe a scene above to create your first one.</p>}
      </div>
    </div>
  );
}

const TABS = [
  { id: 'image', label: 'Image Studio', icon: ImageIcon },
  { id: 'video', label: 'Video Studio', icon: Clapperboard },
  { id: 'voice', label: 'Voice', icon: Mic },
  { id: 'avatar', label: 'Avatar', icon: CircleUserRound },
];

export default function Studio() {
  const [tab, setTab] = useState('image');
  return (
    <div className="flex-1 overflow-y-auto scrollbar-minimal">
      <div className="max-w-3xl mx-auto px-4 md:px-6 py-8 space-y-6">
        <PageHeader title="LBC Studio" description="Create Images And Videos, And Direct How Your Agent Acts And Talks." />
        <div className="flex gap-1 border-b border-border" role="tablist" aria-label="Studio">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className={cn('flex items-center gap-1.5 px-3 py-2 text-sm border-b-2 -mb-px min-h-[44px]',
                tab === id ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground')}>
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
        {tab === 'image' && <ImageStudioTab />}
        {tab === 'video' && <VideoStudioTab />}
        {tab === 'voice' && (<div className="rounded-xl border border-border bg-card px-5 py-4 text-sm"><p className="font-medium">Voice lives in Settings</p><p className="text-[12px] text-muted-foreground mt-0.5">One voice choice for the whole app — Women, Men, or Neutral. Nova by default.</p><Link to="/settings#voice" className="inline-flex mt-3 min-h-[44px] items-center px-4 rounded-full border border-border hover:bg-accent">Open Voice Settings</Link></div>)}
        {tab === 'avatar' && <AvatarMaker />}
      </div>
    </div>
  );
}
