// One server-side source of truth for links the app hands to people (digests,
// notifications, anything sent out). Only the trusted origin is ever produced,
// and any stored or third-party URL is checked before it can be sent.

export const TRUSTED_ORIGIN = 'https://lbchub.site';
export const TRUSTED_HOSTS = ['lbchub.site', 'www.lbchub.site'];

// Builds a link on the trusted origin from a path.
export function trustedAppUrl(path = '/') {
  const clean = typeof path === 'string' && path.trim() ? path.trim() : '/';
  const withSlash = clean.startsWith('/') ? clean : `/${clean}`;
  return `${TRUSTED_ORIGIN}${withSlash}`;
}

// True only for https URLs on a trusted host. Everything else is rejected.
export function isTrustedUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'https:' && TRUSTED_HOSTS.includes(url.hostname.toLowerCase());
  } catch (_) {
    return false;
  }
}

// A URL safe to send, or null when it is not on the trusted origin.
export function trustedLinkOrNull(value) {
  return isTrustedUrl(value) ? String(value).trim() : null;
}