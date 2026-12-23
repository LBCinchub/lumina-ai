import { useRef, useState, useEffect, useCallback } from 'react';
const NEAR_BOTTOM_PX = 96;
// Stable chat scroll: autoscroll ONLY if pinned at bottom. If reading up
// or typing, preserve exact scroll position as replies stream/grow.
export function useChatScroll(messageCount, threadKey) {
  const scrollRef = useRef(null); const contentRef = useRef(null);
  const pinnedRef = useRef(true); const lastCountRef = useRef(messageCount);
  const lastHeightRef = useRef(0); const rafRef = useRef(0);
  const [atBottom, setAtBottom] = useState(true);
  const [hasNew, setHasNew] = useState(false);
  const toBottom = useCallback((smooth) => {
    const el = scrollRef.current; if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth && !reduce ? 'smooth' : 'auto' });
  }, []);
  const pin = useCallback(() => {
    pinnedRef.current = true; setAtBottom(true); setHasNew(false);
    requestAnimationFrame(() => toBottom(true));
  }, [toBottom]);
  const onScroll = useCallback(() => {
    const el = scrollRef.current; if (!el) return;
    const near = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    pinnedRef.current = near; setAtBottom(near); if (near) setHasNew(false);
  }, []);
  useEffect(() => {
    pinnedRef.current = true; setAtBottom(true); setHasNew(false); lastCountRef.current = 0;
  }, [threadKey]);
  useEffect(() => {
    const content = contentRef.current; const el = scrollRef.current;
    if (!content || !el || typeof ResizeObserver === 'undefined') return;
    lastHeightRef.current = content.scrollHeight;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        const h = content.scrollHeight; const delta = h - lastHeightRef.current;
        lastHeightRef.current = h;
        if (pinnedRef.current) toBottom(false);
        else if (delta > 0) setHasNew(true); // do NOT move reader
      });
    });
    ro.observe(content);
    return () => { ro.disconnect(); cancelAnimationFrame(rafRef.current); };
  }, [toBottom, threadKey]);
  useEffect(() => {
    if (messageCount > lastCountRef.current && !pinnedRef.current) setHasNew(true);
    if (pinnedRef.current) requestAnimationFrame(() => toBottom(false));
    lastCountRef.current = messageCount;
  }, [messageCount, toBottom]);
  return { scrollRef, contentRef, onScroll, atBottom, hasNew, pin };
}
