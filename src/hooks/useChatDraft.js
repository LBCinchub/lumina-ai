import { useEffect, useRef } from 'react';

// Keeps an unsent draft per thread for this browser session, so switching
// threads or reloading never loses what the user was typing.
const keyFor = (k) => `lbc-draft:${k}`;

export function useChatDraft(threadKey, value, setValue) {
  const skipSave = useRef(true);

  useEffect(() => {
    skipSave.current = true;
    setValue(sessionStorage.getItem(keyFor(threadKey)) || '');
  }, [threadKey, setValue]);

  useEffect(() => {
    if (skipSave.current) { skipSave.current = false; return; }
    if (value) sessionStorage.setItem(keyFor(threadKey), value);
    else sessionStorage.removeItem(keyFor(threadKey));
  }, [threadKey, value]);
}