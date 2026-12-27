// Pure composer/chat-send helpers, unit-tested without rendering React.

// Voice auto-submit must never race an in-flight reply (disabled) or a
// photo still being prepared (uploading): sending then would drop the
// attachment or double-send. Hold the transcript in the box instead.
export function voiceSubmitDecision({ disabled = false, uploading = false } = {}) {
  if (uploading) return { action: 'hold', reason: 'uploading' };
  if (disabled) return { action: 'hold', reason: 'disabled' };
  return { action: 'submit', reason: null };
}

// A failed send restores its attachments (merged with anything attached
// since, de-duplicated, capped) instead of silently losing the photo.
export function mergeRestoredAttachments(current = [], restored = []) {
  const key = (a) => a?.dataUrl || a?.url || `${a?.name || ''}:${a?.size || 0}`;
  const seen = new Set();
  const out = [];
  for (const a of [...(restored || []), ...(current || [])]) {
    if (!a || seen.has(key(a))) continue;
    seen.add(key(a));
    out.push(a);
    if (out.length >= 10) break;
  }
  return out;
}

// Does this follow-up refer to the photo sent earlier in the conversation
// (so the client should resend the last inline photo with it)?
export function refersToPhoto(text) {
  const t = String(text || '').replace(/[‘’]/g, "'").trim();
  if (!t) return false;
  // Asking for a NEW image is not a reference to the old one.
  if (/\b(generate|create|draw|make|design|paint|render|produce|sketch)\b[^.?!]{0,40}\b(image|picture|photo|pic|artwork|illustration|logo|poster|wallpaper)\b/i.test(t)) return false;
  if (/\b(send|show|give) me (a|an|the)? ?(image|picture|photo|pic) of\b/i.test(t)) return false;
  if (/\bin it for me\b/i.test(t)) return false;
  // Explicit reference to the earlier photo.
  if (/\b(this|that|the|my|your|attached|previous|last|above|same) (photo|picture|image|pic)\b/i.test(t)) return true;
  if (/\b(photo|picture|image|pic) (shows|showed|you sent|i sent|above|attached)\b/i.test(t)) return true;
  if (/\bin (the|that|this) (photo|picture|image|pic)\b/i.test(t)) return true;
  // Pronoun follow-ups about what was shown.
  if (/\b(what|who|where|when|how many|how much|describe|read|identify|explain)\b[^.?!]{0,40}\b(in|on|about|from) (it|that|this|there)\b/i.test(t)) return true;
  if (/^(what|who|where|how|is|are|does|do|can you|read|describe|zoom|look)\b[^.?!]{0,60}\b(it|that|this|there)\b/i.test(t)
      && /\b(colou?r|say|says|read|text|sign|plate|brand|model|year|damage|crack|many|much|kind|type|wrong|happening|going on)\b/i.test(t)) return true;
  if (/\b(read|what does|what's|what is)\b[^.?!]{0,30}\b(the )?(text|sign|plate|licence plate|license plate|label|writing)\b/i.test(t)) return true;
  if (/\b(zoom in|look closer|enhance it|that (crack|damage|dent|scratch|spot|mark))\b/i.test(t)) return true;
  return false;
}
