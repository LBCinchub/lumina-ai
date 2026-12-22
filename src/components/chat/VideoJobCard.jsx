import React from 'react';
import { Loader2, RefreshCw, AlertTriangle, Film } from 'lucide-react';
import VideoSegmentsPlayer from '@/components/chat/VideoSegmentsPlayer';
import { useVideoJob } from '@/hooks/useVideoJob';
import { Button } from '@/components/ui/button';

// In-thread status of a chat video. The player appears only for a verified,
// privately stored result; nothing stands in for it before then.
export default function VideoJobCard({ jobId }) {
  const { job, loadError, refresh, retry } = useVideoJob(jobId);
  const vertical = job?.aspect_ratio === '9:16';

  if (loadError && !job) {
    return (
      <div className="mt-3 flex items-center gap-2 text-[13px] text-muted-foreground">
        <AlertTriangle className="w-4 h-4" aria-hidden="true" /> Could Not Load This Video's Status.
        <Button variant="link" size="sm" className="px-1" onClick={refresh}>Try Again</Button>
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-2xl border border-border bg-card p-3 max-w-md" role="status" aria-live="polite">
      {(!job || job.status === 'queued' || job.status === 'running') && (
        <div className="flex items-center gap-3 py-2">
          <Loader2 className="w-5 h-5 text-primary animate-spin motion-reduce:animate-none" aria-hidden="true" />
          <div className="min-w-0">
            <p className="text-[13px] font-medium">{job?.status === 'running' ? 'Creating Your Video…' : 'Video Queued…'}</p>
            <p className="text-[12px] text-muted-foreground">
              {job?.segments_total > 1
                ? `Scene ${Math.min((job.segments_done || 0) + 1, job.segments_total)} of ${job.segments_total} · ${job.duration_seconds}s video. Each scene takes about a minute — you can keep chatting, it keeps rendering.`
                : 'This usually takes about a minute. You can keep chatting.'}
            </p>
            {job?.segments_total > 1 && (
              <div className="mt-1.5 h-1.5 rounded-full bg-muted overflow-hidden" role="progressbar"
                aria-valuenow={job.segments_done || 0} aria-valuemin={0} aria-valuemax={job.segments_total}>
                <div className="h-full bg-primary transition-all" style={{ width: `${Math.round(((job.segments_done || 0) / job.segments_total) * 100)}%` }} />
              </div>
            )}
          </div>
        </div>
      )}
      {job?.status === 'ready' && (job.segments?.length || job.video_url) && (
        <div className="space-y-2">
          <VideoSegmentsPlayer job={job} vertical={vertical} />
          <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground min-w-0">
            <Film className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{job.prompt}</span>
          </span>
        </div>
      )}
      {job?.status === 'failed' && (
        <div className="flex items-start gap-3 py-1">
          <AlertTriangle className="w-4 h-4 mt-0.5 text-destructive shrink-0" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-[13px]">{job.error || 'The video could not be created.'}</p>
            {job.can_retry && (
              <Button variant="outline" size="sm" className="mt-2" onClick={retry}>
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Try Again
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}