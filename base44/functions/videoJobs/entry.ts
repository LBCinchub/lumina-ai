import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { createVideoJob, getVideoJob, runVideoJob, retryVideoJob, videoJobView, videoReply } from '../../shared/videoJobs.ts';

// Owner-only video jobs: create/list from LBC Studio, status/run/retry from
// chat and Studio. Another user's job id is a non-disclosing 404. Free for
// everyone; quota and safety checks as chat-created jobs. 'run' renders one
// scene (max 8s provider clip); clients re-call it until the job is ready,
// which is how videos up to 2 minutes are built.
export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const { action, job_id, prompt, aspect_ratio, duration_seconds } = await req.json().catch(() => ({}));
    const db = base44.asServiceRole;
    if (action === 'list') {
      const jobs = await db.entities.VideoJob.filter({ owner_user_id: user.id }, '-created_date', 20);
      return Response.json({ jobs: await Promise.all((jobs || []).map((j) => videoJobView(base44, j))) });
    }
    if (action === 'create') {
      const text = typeof prompt === 'string' ? prompt.trim().slice(0, 500) : '';
      if (!text) return Response.json({ error: 'Describe the video first.' }, { status: 400 });
      // Provider only supports 16:9 / 9:16.
      const aspect = aspect_ratio === '9:16' ? '9:16' : '16:9';
      const outcome = await createVideoJob({ base44, db, user, conversationId: 'studio', prompt: text, aspect_ratio: aspect, duration_seconds });
      if (!outcome.job) return Response.json({ error: videoReply(outcome, text) }, { status: 200 });
      // Return queued immediately; the client drives scene-by-scene
      // rendering via action 'run' so a 2-minute video never has to
      // render inside one request.
      return Response.json({ job: await videoJobView(base44, outcome.job) });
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