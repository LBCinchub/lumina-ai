// A /build?prompt=… link must never auto-run: an external link could
// trigger a paid build and (previously) overwrite the restored active
// project, and a refresh re-ran it. The prompt is consumed once into
// pending state, removed from the URL (replace, so refresh/back do not
// re-offer it), and only runs when the user confirms in-app — in a
// fresh project, never over the restored one.
export function consumePromptParam(params) {
  const raw = params?.get?.('prompt');
  const prompt = typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, 2000) : null;
  const next = new URLSearchParams(params ? params.toString() : '');
  next.delete('prompt');
  return { prompt, next };
}
