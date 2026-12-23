// Shared chosen-avatar storage: Avatar Maker writes it, the persistent
// top-middle header (AppShell Brand) reads it, so "Use as My Avatar"
// shows up like LBC AI's avatar on every layout immediately.

export const AVATAR_STORAGE_KEY = 'lbc_avatar_url';
export const AVATAR_CHANGED_EVENT = 'lbc-avatar-changed';

// A data URL can be large (generated PNG). localStorage may refuse it
// (quota); we still dispatch the event so the header updates for this
// session, and the header falls back to BrandLogo if the image fails.
export function isUsableAvatarUrl(url) {
  if (typeof url !== 'string') return false;
  const value = url.trim();
  if (!value) return false;
  return (
    value.startsWith('https://') ||
    value.startsWith('http://') ||
    value.startsWith('data:image/') ||
    value.startsWith('blob:')
  );
}

function defaultStorage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

function defaultTarget() {
  return typeof window !== 'undefined' ? window : null;
}

export function readAvatarUrl(storage = defaultStorage()) {
  try {
    const value = storage?.getItem(AVATAR_STORAGE_KEY) || '';
    return isUsableAvatarUrl(value) ? value.trim() : '';
  } catch {
    return '';
  }
}

// Returns true when persisted. Always notifies listeners in this tab
// (storage events only fire in other tabs), even if persisting failed.
export function setAvatarUrl(url, { storage = defaultStorage(), target = defaultTarget() } = {}) {
  const value = isUsableAvatarUrl(url) ? url.trim() : '';
  let stored = false;
  try {
    if (value) storage?.setItem(AVATAR_STORAGE_KEY, value);
    else storage?.removeItem(AVATAR_STORAGE_KEY);
    stored = Boolean(storage);
  } catch {
    stored = false; // e.g. quota exceeded by a large data URL
  }
  try {
    target?.dispatchEvent(
      new CustomEvent(AVATAR_CHANGED_EVENT, { detail: { url: value } })
    );
  } catch {
    // Non-browser/test target without CustomEvent: header still reads
    // localStorage on mount and on cross-tab storage events.
  }
  return stored;
}

// Subscribe to avatar changes: same-tab custom event + cross-tab storage.
// Returns an unsubscribe function.
export function subscribeAvatarUrl(onChange, { storage = defaultStorage(), target = defaultTarget() } = {}) {
  if (!target?.addEventListener) return () => {};
  const onCustom = (event) => {
    const url = event?.detail?.url;
    onChange(isUsableAvatarUrl(url) ? url.trim() : readAvatarUrl(storage));
  };
  const onStorage = (event) => {
    if (event?.key && event.key !== AVATAR_STORAGE_KEY) return;
    onChange(readAvatarUrl(storage));
  };
  target.addEventListener(AVATAR_CHANGED_EVENT, onCustom);
  target.addEventListener('storage', onStorage);
  return () => {
    target.removeEventListener?.(AVATAR_CHANGED_EVENT, onCustom);
    target.removeEventListener?.('storage', onStorage);
  };
}
