// Image generation/edit via owner's LBC API (POST /v1/image), never
// Base44 GenerateImage integrations.
import { lbcApiKey } from './lbcApiKey.ts';
const LBC_IMAGE_API = 'https://lbc-ai-api.vercel.app/v1/image';

export async function generateLbcImage(prompt: string, referenceDataUrl?: string): Promise<string> {
  const key = await lbcApiKey();
  if (!key) throw new Error('LBC API key not configured');
  const ref = referenceDataUrl?.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
  if (referenceDataUrl && !ref) throw new Error('Reference image format not supported for editing — use JPEG or PNG');
  const res = await fetch(LBC_IMAGE_API, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: String(prompt || '').slice(0, 4000), size: '1024x1024',
      ...(ref ? { reference_image_base64: ref[2], reference_mime: ref[1] } : {}),
    }),
    signal: AbortSignal.timeout(180000),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.image_base64) throw new Error(data?.error || `LBC image API failed (${res.status})`);
  return `data:image/png;base64,${data.image_base64}`;
}
