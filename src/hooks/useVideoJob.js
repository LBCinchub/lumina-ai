import { useCallback, useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { usePollWhile } from '@/hooks/usePollWhile';

// Live state of one owner-scoped video job. Videos up to 2 minutes render
// scene by scene (provider max 8s per clip): while the job is queued or
// running this hook keeps calling "run" to render the next scene — the
// server lease stops double runs — and polls status in between.
export function useVideoJob(jobId) {
  const [job, setJob] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const inFlightRef = useRef(false);
  const timerRef = useRef(null);

  const call = useCallback(async (action) => {
    const res = await base44.functions.invoke('videoJobs', { action, job_id: jobId });
    return res?.data?.job || null;
  }, [jobId]);

  const refresh = useCallback(() => {
    call('status').then((j) => { setJob(j); setLoadError(false); }).catch(() => setLoadError(true));
  }, [call]);

  const drive = useCallback(async (action = 'run') => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const next = await call(action);
      if (next) setJob(next);
      if (next && (next.status === 'running' || next.status === 'queued')
        && next.segments_done === job?.segments_done && action === 'run') {
        clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => drive('run'), 15000);
      }
    } catch (_) {
      clearTimeout(timerRef.current);
      timerRef.current = setTimeout(refresh, 8000);
    } finally {
      inFlightRef.current = false;
    }
  }, [call, refresh, job?.segments_done]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  useEffect(() => {
    if (job && (job.status === 'queued' || job.status === 'running')) drive('run');
  }, [job?.status, job?.segments_done, drive]);

  usePollWhile(job?.status === 'running' || job?.status === 'queued', refresh, 8000);

  return {
    job, loadError, refresh,
    retry: () => { setJob((j) => (j ? { ...j, status: 'running', error: '' } : j)); drive('retry'); },
  };
}
