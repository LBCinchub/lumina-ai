// Read-only, current-user connection probes. A stored token alone is never
// "connected": the provider's own identity endpoint must accept it.
// States: missing | connected | needs_reconnect | unknown. Never starts OAuth.
import { GITHUB_CONNECTOR_ID } from './security.ts';
import { GMAIL_CONNECTOR_ID } from './autopilotActions.ts';
import { CALENDAR_CONNECTOR_ID } from './meetingContext.ts';
import {
  FACEBOOK_PAGES_CONNECTOR_ID,
  INSTAGRAM_CONNECTOR_ID,
  LINKEDIN_CONNECTOR_ID,
  TIKTOK_CONNECTOR_ID,
  DISCORD_CONNECTOR_ID,
} from './socialConnectorIds.ts';

const PROBES: any = {
  github: { id: () => GITHUB_CONNECTOR_ID, url: 'https://api.github.com/user', accept: 'application/vnd.github+json', identity: (j: any) => j?.login },
  gmail: { id: () => GMAIL_CONNECTOR_ID, url: 'https://gmail.googleapis.com/gmail/v1/users/me/profile', accept: 'application/json', identity: (j: any) => j?.emailAddress },
  googlecalendar: { id: () => CALENDAR_CONNECTOR_ID, url: 'https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=1', accept: 'application/json', identity: (j: any) => j?.items?.[0]?.id },
  facebook_pages: { id: () => FACEBOOK_PAGES_CONNECTOR_ID, url: 'https://graph.facebook.com/me?fields=id,name', accept: 'application/json', identity: (j: any) => j?.name },
  instagram: { id: () => INSTAGRAM_CONNECTOR_ID, url: 'https://graph.instagram.com/me?fields=id,username', accept: 'application/json', identity: (j: any) => j?.username },
  linkedin: { id: () => LINKEDIN_CONNECTOR_ID, url: 'https://api.linkedin.com/v2/userinfo', accept: 'application/json', identity: (j: any) => j?.name || j?.email },
  tiktok: { id: () => TIKTOK_CONNECTOR_ID, url: 'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name', accept: 'application/json', identity: (j: any) => j?.data?.user?.display_name },
  discord: { id: () => DISCORD_CONNECTOR_ID, url: 'https://discord.com/api/users/@me', accept: 'application/json', identity: (j: any) => j?.username },
};

export async function probeConnection(base44: any, provider: 'github' | 'gmail' | 'googlecalendar' | 'facebook_pages' | 'instagram' | 'linkedin' | 'tiktok' | 'discord', timeoutMs = 8000) {
  const p = PROBES[provider];
  let token = null;
  try {
    token = (await base44.asServiceRole.connectors.getCurrentAppUserConnection(p.id()))?.accessToken || null;
  } catch (_) {
    return { state: 'unknown', reason: 'lookup_failed' };
  }
  if (!token) return { state: 'missing' };
  try {
    const res = await fetch(p.url, { headers: { Authorization: `Bearer ${token}`, Accept: p.accept }, signal: AbortSignal.timeout(timeoutMs) });
    if (res.status === 401) return { state: 'needs_reconnect', reason: 'unauthorized' };
    if (res.status === 403) return { state: 'needs_reconnect', reason: 'forbidden' };
    if (!res.ok) return { state: 'unknown', reason: `http_${res.status}` };
    const login = String(p.identity(await res.json().catch(() => ({}))) || '').slice(0, 100) || null;
    return { state: 'connected', verified: true, login };
  } catch (e) {
    return { state: 'unknown', reason: e?.name === 'TimeoutError' || e?.name === 'AbortError' ? 'timeout' : 'network' };
  }
}