// Attachment metadata for chat messages. Only display metadata is stored; the
// file itself lives in storage and the record points at it.

export const MAX_ATTACHMENTS = 10;

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|heic|avif)$/i;
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|avi)$/i;
const AUDIO_EXT = /\.(mp3|wav|m4a|ogg|oga|flac|aac)$/i;
const DOC_EXT = /\.(pdf|doc|docx|txt|csv|xls|xlsx|ppt|pptx|md|json)$/i;

function cleanString(value: any, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function fileNameFromUrl(url: string): string {
  try {
    const last = url.split('/').pop() || '';
    return decodeURIComponent(last.split('?')[0]).slice(0, 160) || 'attachment';
  } catch (_) {
    return 'attachment';
  }
}

function kindFor(mime: string, name: string): string {
  if (mime.startsWith('image/') || IMAGE_EXT.test(name)) return 'image';
  if (mime.startsWith('video/') || VIDEO_EXT.test(name)) return 'video';
  if (mime.startsWith('audio/') || AUDIO_EXT.test(name)) return 'audio';
  if (DOC_EXT.test(name) || mime.startsWith('text/') || mime.includes('pdf') || mime.includes('sheet')) return 'document';
  return 'other';
}

// Accepts the client's metadata list, or bare file urls for older clients.
export function normalizeAttachments(input: any, fileUrls: any) {
  const source = Array.isArray(input) && input.length > 0
    ? input
    : (Array.isArray(fileUrls) ? fileUrls.map((url) => ({ url })) : []);

  const out: any[] = [];
  for (const item of source.slice(0, MAX_ATTACHMENTS)) {
    let url = typeof item === 'string' ? item : (item?.url || item?.file_uri);
    const inline = item?.inline === true || item?.kind === 'image' && !url;
    if (inline && !url) url = 'inline-photo'; // metadata only; bytes never stored
    if (typeof url !== 'string' || !url.trim() || (/^[a-z][a-z0-9+.-]*:/i.test(url) && !/^https:\/\//i.test(url))) continue;
    const name = cleanString(item?.name, 160) || fileNameFromUrl(url);
    const mime = cleanString(item?.mime, 120);
    const size = Number(item?.size);
    out.push({
      url,
      name,
      mime,
      size_bytes: Number.isFinite(size) && size > 0 ? Math.round(size) : 0,
      kind: kindFor(mime.toLowerCase(), name),
    });
  }
  return out;
}

// Metadata is supporting detail: a failure to store it never fails the reply.
export async function saveMessageAttachments(db, user, conversationId, messageId, list) {
  if (!Array.isArray(list) || list.length === 0) return 0;
  try {
    await db.entities.MessageAttachment.bulkCreate(list.map((a: any) => ({
      conversation_id: conversationId,
      message_id: messageId,
      owner_email: user.email,
      kind: a.kind,
      name: a.name,
      mime: a.mime,
      size_bytes: a.size_bytes,
      file_uri: a.url,
    })));
    return list.length;
  } catch (_) {
    return 0;
  }
}

export function attachmentView(record: any) {
  return {
    id: record?.id,
    message_id: record?.message_id,
    kind: record?.kind || 'other',
    name: record?.name || 'attachment',
    mime: record?.mime || '',
    size_bytes: record?.size_bytes || 0,
    url: record?.file_uri || '',
  };
}
// Inline photos: client compresses + base64-encodes the image and sends it
// directly in the chat payload, bypassing Base44 UploadFile integrations
// (which stop when integration credits run out). Validate strictly here:
// count, size, mime allowlist, and magic bytes must match the declared mime.
export const MAX_INLINE_IMAGES = 3;
export const MAX_INLINE_IMAGE_CHARS = 900000; // ~675 KB decoded each
export const MAX_INLINE_TOTAL_CHARS = 2200000;
const MAGIC: Record<string, number[][]> = {
  'image/jpeg': [[0xff, 0xd8, 0xff]],
  'image/png': [[0x89, 0x50, 0x4e, 0x47]],
  'image/gif': [[0x47, 0x49, 0x46, 0x38]],
  'image/webp': [[0x52, 0x49, 0x46, 0x46]], // RIFF....WEBP checked below
};
export function sanitizeInlineImages(input: any): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = []; let total = 0;
  for (const item of input.slice(0, MAX_INLINE_IMAGES)) {
    const raw = typeof item === 'string' ? item : item?.data_url || item?.dataUrl;
    if (typeof raw !== 'string' || raw.length > MAX_INLINE_IMAGE_CHARS) continue;
    const m = raw.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/);
    if (!m) continue;
    try {
      const head = atob(m[2].slice(0, 64));
      const bytes = [...head].map((c) => c.charCodeAt(0));
      if (m[1] === 'image/webp' && head.slice(8, 12) !== 'WEBP') continue;
      if (!MAGIC[m[1]].some((sig) => sig.every((b, i) => bytes[i] === b))) continue;
    } catch (_) { continue; }
    const clean = `data:${m[1]};base64,${m[2].replace(/\s/g, '')}`; if (total + clean.length > MAX_INLINE_TOTAL_CHARS) continue; total += clean.length; out.push(clean);
  }
  return out;
}
