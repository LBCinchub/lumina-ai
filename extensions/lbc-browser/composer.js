// Facebook / page composer finding — pure scoring over an element map so it
// is unit-testable with DOM fixtures. The old flow matched exact button text
// only ("Create a post" / "What's on your mind"), so Facebook's
// professional_dashboard (icon buttons, aria-labels, "Create post" in a
// toolbar, composer already open as a dialog textbox) was never found and
// the agent looped retrying. Now: score every visible element by label /
// aria-label / placeholder / role, click by tagged selector + coordinates,
// type, then VERIFY the draft text is actually in the composer.
export const MAX_COMPOSE_ATTEMPTS = 2;
export const COMPOSER_OPENERS = [
  'create a post', 'create post', "what's on your mind", 'whats on your mind',
  'write something', 'start a post', 'create a new post', 'new post',
  'write a post', 'post something', 'share something',
];
export const normText = x => String(x || '').toLowerCase()
  .replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
// All the ways an element can be labelled. Facebook icon buttons often have
// no innerText at all — only aria-label / title.
export function elementLabels(el = {}) {
  return [el.label, el.text, el.ariaLabel, el.placeholder, el.title, el.name]
    .map(normText).filter(Boolean);
}
const isVisible = el => el.visible !== false && !el.disabled && !el.ariaHidden;
function labelScore(labels, phrases) {
  let best = 0;
  for (const label of labels) for (const p of phrases) {
    if (label === p) best = Math.max(best, 100);
    else if (label.startsWith(p)) best = Math.max(best, 80);
    else if (p.length >= 8 && label.includes(p)) best = Math.max(best, 60);
  }
  return best;
}
// Score an element as a "open the composer" control. Returns 0 = not one.
// Final Post/Publish buttons are NEVER openers (approval-at-end safety).
export function scoreOpener(el = {}) {
  if (!isVisible(el)) return 0;
  const labels = elementLabels(el);
  if (!labels.length) return 0;
  if (labels.some(l => /^(post|publish|share|share now|submit|send)$/.test(l))) return 0;
  let score = labelScore(labels, COMPOSER_OPENERS);
  const joined = labels.join(' | ');
  if (/\bcreate\b.*\bpost\b|\bpost\b.*\bcreate\b/.test(joined)) score = Math.max(score, 90);
  if (/what'?s on your mind/.test(joined)) score = Math.max(score, 95);
  if (/\b(write|share|start)\b.*\b(post|something|update)\b/.test(joined)) score = Math.max(score, 85);
  // A bare "Create" only counts in a dashboard/toolbar context, never alone
  // on a random page (too ambiguous to click blindly).
  if (score === 60 && labels.every(l => l === 'create')) score = el.inToolbar || el.inDashboard ? 70 : 0;
  if (labels.includes('create') && (el.inToolbar || el.inDashboard)) score = Math.max(score, 70);
  if (!score) return 0;
  if (el.role === 'button' || el.tag === 'button' || el.role === 'link') score += 5;
  if (el.inDialog) score -= 20; // inside a dialog it's likely not the opener
  return score;
}
// Score an element as the composer text box (contenteditable / role=textbox
// in a dialog, aria-label like "Write something…" / "What's on your mind?").
export function scoreTextbox(el = {}) {
  if (!isVisible(el)) return 0;
  const editable = el.contentEditable || el.role === 'textbox' || el.tag === 'textarea';
  if (!editable) return 0;
  const labels = elementLabels(el);
  const joined = labels.join(' | ');
  if (/search|comment|reply|message|chat|email|password/.test(joined) && !/post|mind|write something/.test(joined)) return 0;
  let score = 10;
  if (el.inDialog) score += 40;
  if (/what'?s on your mind|write something|create (a )?post|post text|write a post|share (an? )?update/.test(joined)) score += 50;
  if (el.role === 'textbox') score += 10;
  if (el.contentEditable) score += 10;
  // A big multi-line box is the composer; a one-line input is not.
  if ((el.height || 0) >= 40) score += 10;
  if (el.tag === 'input') score -= 30;
  return score > 10 ? score : 0;
}
export function pickCandidate(elements = [], kind = 'opener') {
  const score = kind === 'textbox' ? scoreTextbox : scoreOpener;
  let best = null;
  for (const el of elements) {
    const s = score(el);
    if (s > 0 && (!best || s > best.score)) best = { ...el, score: s };
  }
  return best;
}
// Draft is verified only if a meaningful chunk of it is in the composer.
// Facebook may normalize whitespace / smart quotes, so compare normalized.
export function countOccurrences(haystack, needle) {
  if (!needle) return 0;
  let n = 0, i = 0;
  while ((i = haystack.indexOf(needle, i)) >= 0) { n++; i += needle.length; }
  return n;
}
export function verifyDraft(actual, expected) {
  const a = normText(actual), e = normText(expected);
  if (!a || !e) return false;
  // Exact-once: v2.5.0 typed the draft 5x and "includes" still verified.
  // A duplicated full draft is a failure, not a ready preview.
  if (countOccurrences(a, e) > 1) return false;
  if (a === e) return true;
  if (a.includes(e) && a.length <= e.length * 1.25 + 20) return true;
  const chunk = e.slice(0, Math.min(40, e.length));
  if (chunk.length >= 12 && a.includes(chunk) && countOccurrences(a, chunk) === 1 && a.length <= e.length * 1.25 + 20) return true;
  // Long captions: first + last meaningful words present is enough.
  const words = e.split(' ').filter(w => w.length > 2);
  if (words.length >= 6) {
    const head = words.slice(0, 4).join(' '), tail = words.slice(-4).join(' ');
    return a.includes(head) && a.includes(tail);
  }
  return false;
}
export function stepSignature(steps = []) {
  return steps.map(s => [s.type, s.target || '', (s.targets || []).join('/'),
    s.selector || '', s.x ?? '', s.y ?? '', String(s.value || '').slice(0, 40)].join(':')).join('|');
}
