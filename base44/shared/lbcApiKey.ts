// LBC_API_KEY: Base44 secrets vault first (secrets.get), Deno.env fallback.
// Same pattern as lbcImage/lbcVoice/lbcExtensionPlan — video/chat previously
// read Deno.env only, so a vault-only secret looked missing to them.
export async function lbcApiKey(): Promise<string> {
  try { const r: any = await import('base44:runtime'); const v = r?.secrets?.get?.('LBC_API_KEY'); if (v) return String(v).trim(); } catch (_) {}
  try { return ((globalThis as any).Deno?.env?.get?.('LBC_API_KEY') || '').trim(); } catch { return ''; }
}
