import { test, expect, vi } from 'vitest';
import {
  detectVideoIntent, createVideoJob, runVideoJob, retryVideoJob, videoJobView, getVideoJob, videoReply, VIDEO_DAILY_LIMIT,
} from '../base44/shared/videoJobs.ts';

// Isolated fixtures only: no real video provider, storage or billing is touched.
const A = { id: 'userA1', email: 'a@example.invalid', role: 'user' };
const B = { id: 'userB1', email: 'b@example.invalid', role: 'user' };
const NOW = Date.parse('2026-12-02T01:00:00Z');

function fixture({ plan = 'ultra', allowed = true, videoUrl = 'https://media.invalid/v.mp4' as string | null, genFails = false } = {}) {
  const rows: any[] = [];
  let n = 0;
  const VideoJob = {
    filter: async (q: any) => rows.filter((r) =>
      r.owner_user_id === q.owner_user_id &&
      (!q.idempotency_key || r.idempotency_key === q.idempotency_key) &&
      (!q.created_date || r.created_date >= q.created_date.$gte)).reverse(),
    create: async (d: any) => { const r = { ...d, id: `job${++n}abc`, created_date: new Date(NOW).toISOString() }; rows.push(r); return r; },
    get: async (id: string) => { const r = rows.find((x) => x.id === id); if (!r) throw Object.assign(new Error('nf'), { status: 404 }); return { ...r }; },
    update: async (id: string, d: any) => { const r = rows.find((x) => x.id === id); Object.assign(r, d); return { ...r }; },
  };
  const llmPrompts: string[] = [];
  const GenerateVideo = vi.fn(async () => { if (genFails) throw new Error('provider down'); return { url: videoUrl }; });
  const UploadPrivateFile = vi.fn(async () => ({ file_uri: 'private://videos/v1.mp4' }));
  const client: any = {
    entities: { UserSubscription: { filter: async () => [{ plan, subscription_status: 'active' }] } },
    integrations: { Core: {
      InvokeLLM: vi.fn(async ({ prompt }: any) => { llmPrompts.push(prompt); return { allowed }; }),
      GenerateVideo, UploadPrivateFile,
      CreateFileSignedUrl: vi.fn(async () => ({ signed_url: 'https://signed.invalid/v1' })),
    } },
  };
  const db = { entities: { VideoJob } };
  return { client, db, rows, GenerateVideo, UploadPrivateFile, llmPrompts };
}
const videoFetch = (type = 'video/mp4', size = 4096) => vi.fn(async () => new Response(new Uint8Array(size), { status: 200, headers: { 'content-type': type } }));

test('detects "make me a video of X" and keeps only the prompt', () => {
  expect(detectVideoIntent('Make me a video of a fox running through snow')).toEqual({ prompt: 'a fox running through snow', aspect_ratio: '16:9' });
  expect(detectVideoIntent('can you create a vertical video of waves at dawn?')).toEqual({ prompt: 'waves at dawn', aspect_ratio: '9:16' });
  expect(detectVideoIntent('How do I make a video of my dog?')).toBeNull();
  expect(detectVideoIntent('I watched a video of a fox')).toBeNull();
  expect(detectVideoIntent('Generate an image of a fox')).toBeNull();
});

test('success: prompt-only generation, verified video stored privately, signed link only when ready', async () => {
  const f = fixture();
  const c = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'conv1', prompt: 'a fox in snow', nowMs: NOW });
  expect(c.status).toBe('created');
  expect(videoReply(c, 'a fox in snow')).toMatch(/^__VIDEO__job1abc\n/);
  const queuedView = await videoJobView(f.client, c.job);
  expect(queuedView.video_url).toBeNull();
  const done = await runVideoJob({ base44: f.client, db: f.db, user: A, jobId: c.job.id, fetchImpl: videoFetch(), nowMs: NOW });
  expect(f.GenerateVideo).toHaveBeenCalledWith({ prompt: 'a fox in snow', duration: 6, aspect_ratio: '16:9', generate_audio: false });
  expect(done.status).toBe('ready');
  expect(done.file_uri).toBe('private://videos/v1.mp4');
  expect((await videoJobView(f.client, done)).video_url).toBe('https://signed.invalid/v1');
});

test('non-video provider output is never shown as a result', async () => {
  const f = fixture();
  const c = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'conv1', prompt: 'a fox', nowMs: NOW });
  const done = await runVideoJob({ base44: f.client, db: f.db, user: A, jobId: c.job.id, fetchImpl: videoFetch('image/png'), nowMs: NOW });
  expect(done.status).toBe('failed');
  expect(done.file_uri).toBeUndefined();
  expect(f.UploadPrivateFile).not.toHaveBeenCalled();
  expect((await videoJobView(f.client, done)).video_url).toBeNull();
});

test('provider failure → failed with retry, capped attempts', async () => {
  const f = fixture({ genFails: true });
  const c = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'conv1', prompt: 'a fox', nowMs: NOW });
  let j = await runVideoJob({ base44: f.client, db: f.db, user: A, jobId: c.job.id, fetchImpl: videoFetch(), nowMs: NOW });
  expect(j.status).toBe('failed');
  expect((await videoJobView(f.client, j)).can_retry).toBe(true);
  j = await retryVideoJob({ base44: f.client, db: f.db, user: A, jobId: c.job.id, fetchImpl: videoFetch(), nowMs: NOW });
  j = await retryVideoJob({ base44: f.client, db: f.db, user: A, jobId: c.job.id, fetchImpl: videoFetch(), nowMs: NOW });
  expect(j.attempts).toBe(3);
  expect((await videoJobView(f.client, j)).can_retry).toBe(false);
  await retryVideoJob({ base44: f.client, db: f.db, user: A, jobId: c.job.id, fetchImpl: videoFetch(), nowMs: NOW });
  expect(f.GenerateVideo).toHaveBeenCalledTimes(3);
});

test('isolation: another user cannot read, run or retry a job', async () => {
  const f = fixture();
  const c = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'conv1', prompt: 'a fox', nowMs: NOW });
  expect(await getVideoJob({ db: f.db, user: B, jobId: c.job.id })).toBeNull();
  expect(await runVideoJob({ base44: f.client, db: f.db, user: B, jobId: c.job.id, fetchImpl: videoFetch(), nowMs: NOW })).toBeNull();
  expect(await retryVideoJob({ base44: f.client, db: f.db, user: B, jobId: c.job.id, nowMs: NOW })).toBeNull();
  expect(f.GenerateVideo).not.toHaveBeenCalled();
});

test('idempotency: same request returns the existing job; a finished job is not regenerated', async () => {
  const f = fixture();
  const a = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'conv1', prompt: 'A fox', nowMs: NOW });
  const b = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'conv1', prompt: 'a  fox', nowMs: NOW + 1000 });
  expect(b.status).toBe('duplicate');
  expect(b.job.id).toBe(a.job.id);
  await runVideoJob({ base44: f.client, db: f.db, user: A, jobId: a.job.id, fetchImpl: videoFetch(), nowMs: NOW });
  await runVideoJob({ base44: f.client, db: f.db, user: A, jobId: a.job.id, fetchImpl: videoFetch(), nowMs: NOW });
  expect(f.GenerateVideo).toHaveBeenCalledTimes(1);
});

test('quota, plan and moderation gates start nothing', async () => {
  const f = fixture();
  for (let i = 0; i < VIDEO_DAILY_LIMIT; i++) {
    expect((await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'c', prompt: `scene ${i}`, nowMs: NOW })).status).toBe('created');
  }
  expect((await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'c', prompt: 'one more', nowMs: NOW })).status).toBe('quota');
  expect((await createVideoJob({ base44: f.client, db: f.db, user: B, conversationId: 'c', prompt: 'b scene', nowMs: NOW })).status).toBe('created');

  const free = fixture({ plan: 'free' });
  expect((await createVideoJob({ base44: free.client, db: free.db, user: A, conversationId: 'c', prompt: 'a fox', nowMs: NOW })).status).toBe('plan');
  expect(free.rows).toHaveLength(0);

  const unsafe = fixture({ allowed: false });
  expect((await createVideoJob({ base44: unsafe.client, db: unsafe.db, user: A, conversationId: 'c', prompt: 'a fox', nowMs: NOW })).status).toBe('blocked');
  const hard = fixture();
  expect((await createVideoJob({ base44: hard.client, db: hard.db, user: A, conversationId: 'c', prompt: 'a nude person', nowMs: NOW })).status).toBe('blocked');
  expect(hard.llmPrompts).toHaveLength(0);
  expect(unsafe.rows).toHaveLength(0);
});

test('moderation outage fails closed', async () => {
  const f = fixture();
  f.client.integrations.Core.InvokeLLM = vi.fn(async () => { throw new Error('down'); });
  expect((await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'c', prompt: 'a fox', nowMs: NOW })).status).toBe('blocked');
  expect(f.rows).toHaveLength(0);
});