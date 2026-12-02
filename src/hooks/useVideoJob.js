import { useCallback, useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { usePollWhile } from '@/hooks/usePollWhile';

// Live state of one owner-scoped chat video job. A queued job is started once
// from this view (the server lease stops double runs); status is polled while
// it is being made.
export function useVideoJob(jobId) {
  const [job, setJob] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const startedRef = useRef(false);

  const call = useCallback(async (action) => {
    const res = await base44.functions.invoke('videoJobs', { action, job_id: jobId });
    return res?.data?.job || null;
  }, [jobId]);

  const refresh = useCallback(() => {
    call('status').then((j) => { setJob(j); setLoadError(false); }).catch(() => setLoadError(true));
  }, [call]);

  const run = useCallback((action) => {
    setJob((j) => (j ? { ...j, status: 'running', error: '' } : j));
    call(action).then(setJob).catch(refresh);
  }, [call, refresh]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    if (job?.status === 'queued' && !startedRef.current) {
      startedRef.current = true;
      run('run');
    }
  }, [job?.status, run]);

  usePollWhile(job?.status === 'running' || job?.status === 'queued', refresh, 6000);

  return { job, loadError, refresh, retry: () => run('retry') };
}