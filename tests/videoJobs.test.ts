import { test, expect, vi } from 'vitest';
import {
  detectVideoIntent, createVideoJob, runVideoJob, retryVideoJob, videoJobView, getVideoJob, videoReply, VIDEO_DAILY_LIMIT,
  planVideoSegments, normalizeVideoDuration, VIDEO_MAX_SECONDS, lbcVideoClient,
} from '../base44/shared/videoJobs.ts';

// Moderation/storyboard go through invokeLbcAi (OpenAI agent / LBC API in
// production). Mock that module so tests never touch a real provider or
// need secrets — the old fixture mocked Base44 InvokeLLM, which production
// code no longer calls, so every createVideoJob test failed closed.
const llmState = vi.hoisted(() => ({ allowed: true, fail: false, prompts: [] as string[] }));
vi.mock('../base44/shared/lbcAi.ts', () => ({
  invokeLbcAi: vi.fn(async (_client: any, params: any) => {
    llmState.prompts.push(params.prompt);
    if (llmState.fail) throw new Error('down');
    if (String(params.prompt).includes('storyboard planner')) return { scenes: [] };
    return { allowed: llmState.allowed };
  }),
}));

// Isolated fixtures only: no real video provider, storage or billing is touched.
const A = { id: 'userA1', email: 'a@example.invalid', role: 'user' };
const B = { id: 'userB1', email: 'b@example.invalid', role: 'user' };
const NOW = Date.parse('2026-12-02T01:00:00Z');

function fixture({ plan = 'ultra', allowed = true, videoUrl = 'https://media.invalid/v.mp4' as string | null, genFails = false, videoNotConfigured = false } = {}) {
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
  llmState.allowed = allowed; llmState.fail = false; llmState.prompts.length = 0;
  const llmPrompts = llmState.prompts;
  const GenerateVideo = vi.fn(async () => { if (genFails) throw new Error('provider down'); return { url: videoUrl }; });
  let uploads = 0;
  const UploadPrivateFile = vi.fn(async () => ({ file_uri: `private://videos/v${++uploads}.mp4` }));
  const client: any = {
    entities: { UserSubscription: { filter: async () => [{ plan, subscription_status: 'active' }] } },
    integrations: { Core: {
      InvokeLLM: vi.fn(async ({ prompt }: any) => { llmPrompts.push(prompt); return { allowed }; }),
      GenerateVideo, UploadPrivateFile,
      CreateFileSignedUrl: vi.fn(async () => ({ signed_url: 'https://signed.invalid/v1' })),
    } },
  };
  const db = { entities: { VideoJob } };
  // fal via LBC API mock: submit stores a request id, next run polls COMPLETED.
  let submits = 0;
  const videoClient = {
    submit: vi.fn(async () => {
      if (videoNotConfigured) throw new Error('fal_not_configured');
      if (genFails) throw new Error('video_submit_failed');
      return { request_id: `req-${++submits}` };
    }),
    status: vi.fn(async () => ({ status: 'COMPLETED', video_url: videoUrl })),
  };
  return { client, db, rows, GenerateVideo, UploadPrivateFile, llmPrompts, videoClient };
}
// One scene = submit run + poll run. Drive until ready/failed.
async function driveJob(f: any, jobId: string, fetchImpl: any, max = 40) {
  let j: any = null;
  for (let i = 0; i < max; i++) {
    j = await runVideoJob({ base44: f.client, db: f.db, user: A, jobId, fetchImpl, videoClient: f.videoClient, nowMs: NOW });
    if (!j || j.status === 'ready' || j.status === 'failed') break;
  }
  return j;
}
const videoFetch = (type = 'video/mp4', size = 4096) => vi.fn(async () => new Response(new Uint8Array(size), { status: 200, headers: { 'content-type': type } }));

test('detects "make me a video of X" and keeps only the prompt', () => {
  expect(detectVideoIntent('Make me a video of a fox running through snow')).toEqual({ prompt: 'a fox running through snow', aspect_ratio: '16:9', duration_seconds: 8 });
  expect(detectVideoIntent('can you create a vertical video of waves at dawn?')).toEqual({ prompt: 'waves at dawn', aspect_ratio: '9:16', duration_seconds: 8 });
  expect(detectVideoIntent('Make me a 2 minute video of a fox running through snow')?.duration_seconds).toBe(120);
  expect(detectVideoIntent('create a 30 second video of waves')?.duration_seconds).toBe(30);
  expect(detectVideoIntent('make a 10 minute video of waves')?.duration_seconds).toBe(120);
  expect(detectVideoIntent('How do I make a video of my dog?')).toBeNull();
  expect(detectVideoIntent('I watched a video of a fox')).toBeNull();
  expect(detectVideoIntent('Generate an image of a fox')).toBeNull();
});

test('success: prompt-only generation, fal URL stored directly, link only when ready', async () => {
  const f = fixture();
  const c = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'conv1', prompt: 'a fox in snow', nowMs: NOW });
  expect(c.status).toBe('created');
  expect(videoReply(c, 'a fox in snow')).toMatch(/^__VIDEO__job1abc\n/);
  const queuedView = await videoJobView(f.client, c.job);
  expect(queuedView.video_url).toBeNull();
  const done = await driveJob(f, c.job.id, videoFetch());
  expect(f.videoClient.submit).toHaveBeenCalledWith(expect.objectContaining({ duration_seconds: 8, aspect_ratio: '16:9' }));
  expect(f.videoClient.submit.mock.calls[0][0].prompt).toContain('a fox in snow');
  expect(f.GenerateVideo).not.toHaveBeenCalled(); // fal via LBC API, no Base44 credits
  expect(done.status).toBe('ready');
  expect(done.file_uri).toBe('https://media.invalid/v.mp4'); // fal URL stored directly, no Base44 upload
  expect(f.UploadPrivateFile).not.toHaveBeenCalled();
  expect((await videoJobView(f.client, done)).video_url).toBe('https://media.invalid/v.mp4');
});

test('non-video provider output is never shown as a result', async () => {
  const f = fixture();
  const c = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'conv1', prompt: 'a fox', nowMs: NOW });
  const done = await driveJob(f, c.job.id, videoFetch('image/png'));
  expect(done.status).toBe('failed');
  expect(done.file_uri).toBeUndefined();
  expect(f.UploadPrivateFile).not.toHaveBeenCalled();
  expect((await videoJobView(f.client, done)).video_url).toBeNull();
});

test('provider failure → failed with retry, capped attempts', async () => {
  const f = fixture({ genFails: true });
  const c = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'conv1', prompt: 'a fox', nowMs: NOW });
  let j = await driveJob(f, c.job.id, videoFetch());
  expect(j.status).toBe('failed');
  expect((await videoJobView(f.client, j)).can_retry).toBe(true);
  j = await retryVideoJob({ base44: f.client, db: f.db, user: A, jobId: c.job.id, fetchImpl: videoFetch(), videoClient: f.videoClient, nowMs: NOW });
  j = await retryVideoJob({ base44: f.client, db: f.db, user: A, jobId: c.job.id, fetchImpl: videoFetch(), videoClient: f.videoClient, nowMs: NOW });
  expect(j.attempts).toBe(3);
  expect((await videoJobView(f.client, j)).can_retry).toBe(true);
  await retryVideoJob({ base44: f.client, db: f.db, user: A, jobId: c.job.id, fetchImpl: videoFetch(), videoClient: f.videoClient, nowMs: NOW });
  expect(f.videoClient.submit).toHaveBeenCalledTimes(4);
});

test('isolation: another user cannot read, run or retry a job', async () => {
  const f = fixture();
  const c = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'conv1', prompt: 'a fox', nowMs: NOW });
  expect(await getVideoJob({ db: f.db, user: B, jobId: c.job.id })).toBeNull();
  expect(await runVideoJob({ base44: f.client, db: f.db, user: B, jobId: c.job.id, fetchImpl: videoFetch(), nowMs: NOW })).toBeNull();
  expect(await retryVideoJob({ base44: f.client, db: f.db, user: B, jobId: c.job.id, nowMs: NOW })).toBeNull();
  expect(f.videoClient.submit).not.toHaveBeenCalled();
});

test('idempotency: same request returns the existing job; a finished job is not regenerated', async () => {
  const f = fixture();
  const a = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'conv1', prompt: 'A fox', nowMs: NOW });
  const b = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'conv1', prompt: 'a  fox', nowMs: NOW + 1000 });
  expect(b.status).toBe('duplicate');
  expect(b.job.id).toBe(a.job.id);
  await driveJob(f, a.job.id, videoFetch());
  await driveJob(f, a.job.id, videoFetch());
  expect(f.videoClient.submit).toHaveBeenCalledTimes(1);
});

test('quota and moderation gates start nothing; no premium plan gate', async () => {
  const f = fixture();
  for (let i = 0; i < VIDEO_DAILY_LIMIT; i++) {
    expect((await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'c', prompt: `scene ${i}`, nowMs: NOW })).status).toBe('created');
  }
  expect((await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'c', prompt: 'one more', nowMs: NOW })).status).toBe('quota');
  expect((await createVideoJob({ base44: f.client, db: f.db, user: B, conversationId: 'c', prompt: 'b scene', nowMs: NOW })).status).toBe('created');

  const free = fixture({ plan: 'free' });
  expect((await createVideoJob({ base44: free.client, db: free.db, user: A, conversationId: 'c', prompt: 'a fox', nowMs: NOW })).status).toBe('created');

  const unsafe = fixture({ allowed: false });
  expect((await createVideoJob({ base44: unsafe.client, db: unsafe.db, user: A, conversationId: 'c', prompt: 'a fox', nowMs: NOW })).status).toBe('blocked');
  const hard = fixture();
  expect((await createVideoJob({ base44: hard.client, db: hard.db, user: A, conversationId: 'c', prompt: 'a nude person', nowMs: NOW })).status).toBe('blocked');
  expect(hard.llmPrompts).toHaveLength(0);
  expect(unsafe.rows).toHaveLength(0);
});

test('moderation outage fails closed', async () => {
  const f = fixture();
  llmState.fail = true;
  expect((await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'c', prompt: 'a fox', nowMs: NOW })).status).toBe('blocked');
  expect(f.rows).toHaveLength(0);
});
test('segment planning stays within provider clip lengths and caps at 2 minutes', () => {
  expect(VIDEO_MAX_SECONDS).toBe(120);
  expect(normalizeVideoDuration(999)).toBe(120);
  expect(planVideoSegments(120)).toEqual(Array(15).fill(8));
  expect(planVideoSegments(30)).toEqual([8, 8, 8, 6]);
  expect(planVideoSegments(90).reduce((a, b) => a + b, 0)).toBe(90);
  for (const total of [4, 8, 16, 45, 60, 90, 120]) {
    const segs = planVideoSegments(total);
    expect(segs.every((d) => [4, 6, 8].includes(d))).toBe(true);
    expect(segs.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(Math.min(total, 120));
  }
});

test('2-minute video renders scene by scene and keeps finished scenes', async () => {
  const f = fixture();
  const c = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'studio', prompt: 'a fox journey', duration_seconds: 120, nowMs: NOW });
  expect(c.status).toBe('created');
  expect(c.job.duration_seconds).toBe(120);
  expect(c.job.segments_total).toBe(15);
  let j = await driveJob(f, c.job.id, videoFetch());
  expect(j.status).toBe('ready');
  expect(j.segment_file_uris).toHaveLength(15);
  expect(f.videoClient.submit).toHaveBeenCalledTimes(15);
  expect(f.videoClient.submit.mock.calls.every(([arg]: any) => arg.duration_seconds === 8)).toBe(true);
  const view = await videoJobView(f.client, j);
  expect(view.segments).toHaveLength(15);
  expect(view.video_url).toBe('https://media.invalid/v.mp4');
  await driveJob(f, c.job.id, videoFetch());
  expect(f.videoClient.submit).toHaveBeenCalledTimes(15);
});

test('square aspect is coerced to a provider-supported shape', async () => {
  const f = fixture();
  const c = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'studio', prompt: 'a fox', aspect_ratio: '1:1', nowMs: NOW });
  expect(c.job.aspect_ratio).toBe('16:9');
});

test('video API not set up (FAL_KEY missing) surfaces a clear setup message', async () => {
  const f = fixture({ videoNotConfigured: true });
  const c = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'studio', prompt: 'a fox', nowMs: NOW });
  const j = await driveJob(f, c.job.id, videoFetch());
  expect(j.status).toBe('failed');
  expect(j.error).toContain('Video API not set up yet');
  expect(j.error).toContain('FAL_KEY');
  expect(f.GenerateVideo).not.toHaveBeenCalled();
});

test('pending scene polls resumably without resubmitting', async () => {
  const f = fixture();
  let polls = 0;
  f.videoClient.status = vi.fn(async () => (++polls < 3 ? { status: 'IN_PROGRESS' } : { status: 'COMPLETED', video_url: 'https://media.invalid/v.mp4' }));
  const c = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'studio', prompt: 'a fox', nowMs: NOW });
  const j = await driveJob(f, c.job.id, videoFetch());
  expect(j.status).toBe('ready');
  expect(f.videoClient.submit).toHaveBeenCalledTimes(1);
  expect(polls).toBe(3);
});


test('upstream fal balance error is surfaced, not generic', async () => {
  const f = fixture();
  f.videoClient.submit = vi.fn(async () => { throw new Error('video_submit_failed:402:Insufficient balance'); });
  const c = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'conv1', prompt: 'a fox', nowMs: NOW });
  const done = await driveJob(f, c.job.id, videoFetch());
  expect(done.status).toBe('failed');
  expect(done.error).toMatch(/fal\.ai has no balance/);
  expect(done.error).toMatch(/402/);
});


// fal 401 split: a rejected key vs a model the key cannot access.
const submitRes = (status: number, body: any) => ({ status, ok: status < 300, json: async () => body });

test('plain fal 401 (invalid key) stops at once — no model variants, first detail kept', async () => {
  const fetchImpl = vi.fn(async () => submitRes(401, { error: 'Invalid API key' }));
  const client = await lbcVideoClient(fetchImpl, 'test-lbc-key');
  await expect(client.submit({ prompt: 'a fox', duration_seconds: 8, aspect_ratio: '16:9' }))
    .rejects.toThrow('video_submit_failed:401:Invalid API key');
  expect(fetchImpl).toHaveBeenCalledTimes(1); // same key would fail every model
});

test('model-access 401 falls back to an alternate fal model', async () => {
  const fetchImpl = vi.fn()
    .mockResolvedValueOnce(submitRes(401, { error: 'Cannot access application fal-ai/veo3.1' }))
    .mockResolvedValueOnce(submitRes(200, { request_id: 'req-lite' }));
  const client = await lbcVideoClient(fetchImpl, 'test-lbc-key');
  await expect(client.submit({ prompt: 'a fox', duration_seconds: 8, aspect_ratio: '16:9' }))
    .resolves.toEqual({ request_id: 'req-lite|fal-ai/veo3.1/lite' });
  expect(fetchImpl).toHaveBeenCalledTimes(2);
});

test('when every fal model is inaccessible, the first (default model) error surfaces', async () => {
  const fetchImpl = vi.fn(async () => submitRes(401, { error: 'Cannot access application fal-ai/veo3.1' }));
  const client = await lbcVideoClient(fetchImpl, 'test-lbc-key');
  await expect(client.submit({ prompt: 'a fox', duration_seconds: 8, aspect_ratio: '16:9' }))
    .rejects.toThrow('Cannot access application fal-ai/veo3.1');
  expect(fetchImpl).toHaveBeenCalledTimes(4);
});

test('video auth failure gives the exact owner checklist and rules out OpenAI/Sora', async () => {
  const f = fixture();
  f.videoClient.submit = vi.fn(async () => { throw new Error('video_submit_failed:401:Invalid API key'); });
  const c = await createVideoJob({ base44: f.client, db: f.db, user: A, conversationId: 'conv1', prompt: 'a fox', nowMs: NOW });
  const done = await driveJob(f, c.job.id, videoFetch());
  expect(done.status).toBe('failed');
  expect(done.error).toContain('Video auth failed');
  expect(done.error).toContain('LBC_API_KEY');
  expect(done.error).toContain('FAL_KEY');
  expect(done.error).toContain('Production');
  expect(done.error).toContain('redeploy lbc-ai-api');
  // OPENAI_API_KEY in Base44 is chat-only: Sora/Videos API shut down 2026-09-24.
  expect(done.error).toContain('OPENAI_API_KEY in Base44 powers chat only');
  expect(done.error).toContain('2026-09-24');
  expect((await videoJobView(f.client, done)).error_code).toBe('video_auth_failed');
});
