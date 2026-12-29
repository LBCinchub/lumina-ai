import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { handleLbcUltraChat } from '../../shared/lbcUltraChatProxy.ts';
// LBC Ultra OpenAI-compatible provider endpoint for the Nanobrowser fork
// (LBCinchub/nanobrowser). POST = chat completions, GET = models list,
// OPTIONS = CORS preflight; everything else 405.
//
// Auth: Base44 session. The fork's provider "API key" is the user's
// lbchub.site session token (base44_access_token), sent as
// `Authorization: Bearer <token>`; createClientFromRequest + auth.me()
// verify it here and signed-out callers get 401 signed_out. The real
// OPENAI_API_KEY stays server-side (Base44 secrets first, Deno env
// fallback) and is only sent to api.openai.com — never in the repo,
// the extension package, a response, or a log. Model is forced to
// gpt-6.3-astra in the shared proxy core, which also caps max_tokens,
// routes tool requests through /v1/responses (translating both ways, SSE unbuffered) and passes tool_choice/stream through, times out,
// and shapes errors OpenAI-style. See docs/lbc-ultra-open-source-agent.md §5.

async function openAiApiKey(): Promise<string> {
  try { const r: any = await import('base44:runtime'); const v = r?.secrets?.get?.('OPENAI_API_KEY'); if (v) return String(v).trim(); } catch (_) {}
  try { return ((globalThis as any).Deno?.env?.get?.('OPENAI_API_KEY') || '').trim(); } catch (_) { return ''; }
}

export default async function (req: Request) {
  return handleLbcUltraChat(req, {
    authenticate: async (request: Request) => {
      const base44 = createClientFromRequest(request);
      return base44.auth.me().catch((e: any) => (e?.status === 401 ? null : Promise.reject(e)));
    },
    apiKey: openAiApiKey,
  });
}
