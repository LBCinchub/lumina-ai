import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Avatar image generation via the unified LBC AI API (POST /v1/image),
// so it does NOT spend Base44 GenerateImage integration credits (which
// are exhausted). Server-side only: LBC_API_KEY is read from Base44
// secrets (secrets.get first, Deno.env fallback — same lesson as Haj),
// never sent to the browser. Auth required; saved avatars are
// owner-scoped via SavedImageAsset RLS. No premium gate.

const LBC_IMAGE_API = 'https://lbc-ai-api.vercel.app/v1/image';
const MAX_REFERENCE_BYTES = 8 * 1024 * 1024;

async function lbcApiKey(): Promise<string> {
  try {
    const runtime: any = await import('base44:runtime');
    const value = runtime?.secrets?.get?.('LBC_API_KEY');
    if (value) return String(value).trim();
  } catch (_) { /* fall through to env */ }
  try {
    const deno = (globalThis as any).Deno;
    return (deno?.env?.get?.('LBC_API_KEY') || '').trim();
  } catch (_) {
    return '';
  }
}

function friendly(status: number, detail: string): string {
  if (status === 401) return 'Avatar service is not set up yet (API key). Tell the owner to check LBC_API_KEY.';
  if (status === 429) return 'Too many avatars at once — wait a minute and try again.';
  if (/credit|quota|billing|insufficient/i.test(detail)) {
    return 'Avatar generation is paused — image credits need topping up. Your design stays here, try again later.';
  }
  return 'Avatar could not be created. Try again or change the description.';
}

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, 4000) : '';
    if (!prompt) return Response.json({ error: 'Describe your avatar first.' }, { status: 400 });

    let reference_image_base64: string | undefined;
    let reference_mime: string | undefined;
    if (body.reference_image_base64) {
      if (typeof body.reference_image_base64 !== 'string') {
        return Response.json({ error: 'Photo was not readable. Try another image.' }, { status: 400 });
      }
      reference_image_base64 = body.reference_image_base64.replace(/^data:[^;,]+;base64,/i, '');
      if (reference_image_base64.length > Math.ceil(MAX_REFERENCE_BYTES * 4 / 3) + 1024) {
        return Response.json({ error: 'Photo is too large — use one under 8MB.' }, { status: 413 });
      }
      reference_mime = ['image/png', 'image/jpeg', 'image/webp'].includes(body.reference_mime)
        ? body.reference_mime : 'image/png';
    }

    const key = await lbcApiKey();
    if (!key) {
      return Response.json({ error: 'Avatar service is not set up yet (LBC_API_KEY secret missing in Base44).' }, { status: 503 });
    }

    const upstream = await fetch(LBC_IMAGE_API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, size: '1024x1024', reference_image_base64, reference_mime }),
      signal: AbortSignal.timeout(180000),
    });
    const data: any = await upstream.json().catch(() => ({}));
    if (!upstream.ok || !data?.image_base64) {
      const detail = String(data?.error || '');
      return Response.json({ error: friendly(upstream.status, detail) }, { status: upstream.ok ? 502 : upstream.status });
    }

    const dataUrl = `data:image/png;base64,${data.image_base64}`;
    // Save to My Avatars (owner RLS). Prefer stored file URL; if storage
    // upload is unavailable, keep the data URL so the avatar still saves.
    let image_url = dataUrl;
    try {
      const bytes = Uint8Array.from(atob(data.image_base64), (c) => c.charCodeAt(0));
      const file = new File([bytes], 'avatar.png', { type: 'image/png' });
      const up = await base44.integrations.Core.UploadFile({ file });
      if (up?.file_url) image_url = up.file_url;
    } catch (_) { /* data URL fallback below */ }
    let saved = false;
    try {
      await base44.entities.SavedImageAsset.create({
        image_url,
        prompt: prompt.startsWith('[Avatar]') ? prompt : `[Avatar] ${prompt}`,
        kind: reference_image_base64 ? 'edited' : 'generated',
      });
      saved = true;
    } catch (_) { /* preview/download still work unsaved */ }

    return Response.json({ image_url, model: data.model || null, saved });
  } catch (_) {
    return Response.json({ error: 'Avatar could not be created. Try again.' }, { status: 500 });
  }
}
