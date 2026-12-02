import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { getVideoJob, runVideoJob, retryVideoJob, videoJobView } from '../../shared/videoJobs.ts';

// Owner-only status / run / retry for chat video jobs. Jobs are created only
// by chatWithLumina; another user's job id is a non-disclosing 404.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const { action, job_id } = await req.json().catch(() => ({}));
    if (!['status', 'run', 'retry'].includes(action) || !job_id) {
      return Response.json({ error: 'Invalid request' }, { status: 400 });
    }
    const db = base44.asServiceRole;
    const args = { base44, db, user, jobId: job_id };
    const job = action === 'status' ? await getVideoJob(args)
      : action === 'run' ? await runVideoJob(args)
      : await retryVideoJob(args);
    if (!job) return Response.json({ error: 'Not found' }, { status: 404 });
    return Response.json({ job: await videoJobView(base44, job) });
  } catch (_) {
    return Response.json({ error: 'Something went wrong' }, { status: 500 });
  }
}