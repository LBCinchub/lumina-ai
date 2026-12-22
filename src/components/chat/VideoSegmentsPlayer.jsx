import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';

// Plays a multi-scene video back-to-back as one film. The provider renders
// max 8-second scenes, so a video up to 2 minutes is an ordered set of
// scenes; this player auto-advances scene to scene and lets the user jump
// to or download any scene.
export default function VideoSegmentsPlayer({ job, vertical = false }) {
  const segments = (job?.segments || []).filter((s) => s.video_url);
  const [index, setIndex] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);

  useEffect(() => { setIndex(0); setAutoPlay(false); }, [job?.id]);
  if (!segments.length) return null;
  const current = segments[Math.min(index, segments.length - 1)];
  const totalSeconds = job.duration_seconds || segments.reduce((a, s) => a + (s.duration_seconds || 0), 0);

  return (
    <div className="space-y-2">
      <video
        key={current.video_url}
        src={current.video_url}
        controls
        playsInline
        autoPlay={autoPlay}
        preload="metadata"
        onEnded={() => {
          if (index < segments.length - 1) { setIndex(index + 1); setAutoPlay(true); }
        }}
        aria-label={`Generated video${segments.length > 1 ? `, scene ${index + 1} of ${segments.length}` : ''}: ${job.prompt}`}
        className={vertical ? 'w-full max-w-[260px] mx-auto rounded-xl bg-black aspect-[9/16]' : 'w-full rounded-xl bg-black aspect-video'}
      />
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[11px] text-muted-foreground">
          {segments.length > 1
            ? `Scene ${index + 1} of ${segments.length} · ${totalSeconds}s total — plays as one video`
            : `${totalSeconds}s video`}
        </span>
        <a href={current.video_url} target="_blank" rel="noreferrer" download
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] border border-border hover:bg-accent">
          <Download className="w-3.5 h-3.5" aria-hidden="true" /> Download{segments.length > 1 ? ` scene ${index + 1}` : ''}
        </a>
      </div>
      {segments.length > 1 && (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Video scenes">
          {segments.map((s, i) => (
            <button key={s.index} type="button" onClick={() => { setIndex(i); setAutoPlay(true); }}
              aria-pressed={i === index}
              className={`px-2.5 py-1 rounded-full border text-[11px] min-h-[28px] ${i === index ? 'border-foreground bg-foreground text-background' : 'border-border text-muted-foreground hover:text-foreground'}`}>
              {i + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
