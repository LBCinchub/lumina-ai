// Decides when the avatar's optional laugh is appropriate.
// Only a reply that is clearly light-hearted gets it, and never more than once
// every LAUGH_INTERVAL_MS, so it stays an occasional reaction rather than a tic.
const LAUGH_INTERVAL_MS = 25000;

const LAUGH_CUES = /(\bha(?:ha)+\b|\blol\b|\blmao\b|\bjoke\b|\bjoking\b|\bfunny\b|\bhilarious\b|\bamusing\b|\bmade me (?:laugh|smile)\b|😂|🤣|😄|😁)/i;
const SOMBER = /(\bcondolence|\bgrief|\bpassed away|\bdiagnos|\blawsuit|\bdebt|\bemergency|\bcrisis\b)/i;

let lastLaughAt = 0;

// True when this reply should be greeted with a laugh. Called once per
// arriving reply (never during render), so the throttle stays honest.
export function shouldLaugh(text) {
  const body = typeof text === 'string' ? text : '';
  if (!body || body.length > 1200) return false;
  if (SOMBER.test(body)) return false;
  if (!LAUGH_CUES.test(body)) return false;
  const now = Date.now();
  if (now - lastLaughAt < LAUGH_INTERVAL_MS) return false;
  lastLaughAt = now;
  return true;
}