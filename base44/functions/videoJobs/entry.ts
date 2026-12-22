import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { createVideoJob, getVideoJob, runVideoJob, retryVideoJob, videoJobView, videoReply } from '../../shared/videoJobs.ts';

// Owner-only video jobs: create/list from LBC Studio, status/run/retry from
// chat. Another user's job id is a non-disclosing 404. Same plan, quota and
// safety checks as chat-created jobs.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const { action, job_id, prompt, aspect_ratio } = await req.json().catch(() => ({}));
    const db = base44.asServiceRole;
    if (action === 'list') {
      const jobs = await db.entities.VideoJob.filter({ owner_user_id: user.id }, '-created_date', 20);
      return Response.json({ jobs: await Promise.all((jobs || []).map((j) => videoJobView(base44, j))) });
    }
    if (action === 'create') {
      const text = typeof prompt === 'string' ? prompt.trim().slice(0, 500) : '';
      if (!text) return Response.json({ error: 'Describe the video first.' }, { status: 400 });
      const aspect = ['16:9', '9:16', '1:1'].includes(aspect_ratio) ? aspect_ratio : '16:9';
      const outcome = await createVideoJob({ base44, db, user, conversationId: 'studio', prompt: text, aspect_ratio: aspect });
      if (!outcome.job) return Response.json({ error: videoReply(outcome, text) }, { status: 200 });
      const job = outcome.status === 'created' ? await runVideoJob({ base44, db, user, jobId: outcome.job.id }) : outcome.job;
      return Response.json({ job: await videoJobView(base44, job || outcome.job) });
    }
    if (!['status', 'run', 'retry'].includes(action) || !job_id) {
      return Response.json({ error: 'Invalid request' }, { status: 400 });
    }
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