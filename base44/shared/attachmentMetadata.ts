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
    const url = typeof item === 'string' ? item : (item?.url || item?.file_uri);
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