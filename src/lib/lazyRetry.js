import { lazy } from 'react';
// Next page not loading after a deploy: open tab holds old hashed chunk
// names, lazy import rejects, no boundary -> blank. Retry once, then
// reload once (loop-guarded) to pick up the new index/chunks.
const CHUNK_RE = /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Loading chunk [\w-]+ failed/i;
export function reloadOnceForChunk() {
  try {
    const last = +sessionStorage.getItem('lbc-chunk-reload') || 0;
    if (Date.now() - last < 15000) return false;
    sessionStorage.setItem('lbc-chunk-reload', String(Date.now()));
  } catch { return false; }
  window.location.reload();
  return true;
}
export const lazyRetry = (fn) => lazy(async () => {
  try { return await fn(); } catch {
    await new Promise(r => setTimeout(r, 600));
    try { return await fn(); } catch (e2) {
      if (CHUNK_RE.test(e2?.message || '') && reloadOnceForChunk()) return new Promise(() => {});
      throw e2;
    }
  }
});
export const withTimeout = (p, ms = 10000) => Promise.race([
  p, new Promise((_, rej) => setTimeout(() => rej(new Error('request timeout')), ms)),
]);
