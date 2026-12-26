// LBC Ultra mouse control (v2.9.1) — a visible LBC cursor INSIDE the
// Chrome page: move / hover / click / double-click / right-click /
// drag & drop / scroll wheel, at coordinates (0-1000 relative) or on a
// named element, along a human eased path, with real pointer/mouse
// events, then verification of what is under the cursor.
//
// Honest limit: an extension cannot move the Windows/macOS system mouse
// outside Chrome. chrome.debugger Input.dispatchMouseEvent would give
// trusted events, but it needs the scary "debugger" permission (Chrome
// shows a "started debugging this browser" bar, store review risk, and
// it conflicts with DevTools). Decision: NO debugger permission. The
// in-page cursor + dispatched events cover page control; sites that
// only accept trusted input may still need the user's own click, and
// the agent says so instead of pretending.
export const MOUSE_TYPES = ['mouseMove', 'mouseHover', 'mouseClick', 'mouseDrag', 'mouseScroll'];
export function isMouseStep(step) {
  const key = String(step?.type || step?.action || step?.kind || step?.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return ['mousemove','movemouse','move','point','pointto','mousehover','hover','hoverover',
    'mouseclick','clickmouse','mousedrag','drag','dragdrop','mousescroll','scrollwheel','wheel'].includes(key);
}
export function canonicalMouseType(raw) {
  const key = String(raw || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return { mousemove:'mouseMove', movemouse:'mouseMove', move:'mouseMove', point:'mouseMove', pointto:'mouseMove',
    mousehover:'mouseHover', hover:'mouseHover', hoverover:'mouseHover',
    mouseclick:'mouseClick', clickmouse:'mouseClick',
    mousedrag:'mouseDrag', drag:'mouseDrag', dragdrop:'mouseDrag',
    mousescroll:'mouseScroll', scrollwheel:'mouseScroll', wheel:'mouseScroll' }[key] || null;
}
export const clamp1000 = v => Number.isFinite(v) ? Math.min(1000, Math.max(0, v)) : undefined;
// Human path: cubic bezier with a slight arc + ease-in-out, sampled.
export function mousePath(from, to, steps = 24) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  const arc = Math.min(90, dist * 0.18);
  const c1 = { x: from.x + dx * 0.3, y: from.y + dy * 0.3 - arc };
  const c2 = { x: from.x + dx * 0.7, y: from.y + dy * 0.7 + arc * 0.4 };
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t0 = i / steps, t = t0 * t0 * (3 - 2 * t0); // smoothstep easing
    const u = 1 - t;
    pts.push({
      x: u * u * u * from.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * to.x,
      y: u * u * u * from.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * to.y,
    });
  }
  return pts;
}
export function mouseDurationMs(from, to) {
  const d = Math.hypot(to.x - from.x, to.y - from.y);
  return Math.round(Math.min(1100, Math.max(280, 280 + d * 0.55)));
}

// Persistent cursor (v2.9.1): background re-injects this after every
// navigation / tab activation / step during a task, at the last known
// relative position, so the LBC mouse never "disappears" between steps,
// pages, or tabs. Self-contained page function, like runMouseInPage.
export function ensureCursorInPage(pos = {}) {
  let cur = document.getElementById('lbc-ultra-cursor');
  if (!cur) {
    cur = document.createElement('div');
    cur.id = 'lbc-ultra-cursor';
    cur.setAttribute('aria-hidden', 'true');
    cur.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2 L20 12 L12.5 13.5 L15 21 L12 22.5 L9.5 15 L4 19 Z" fill="#0f766e" stroke="#fff" stroke-width="1.6"/></svg>'
      + '<span style="background:#0f766e;color:#fff;font:600 10px system-ui;padding:1px 6px;border-radius:8px;margin-left:14px;vertical-align:top">LBC</span>';
    cur.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;'
      + 'transition:transform 60ms linear;filter:drop-shadow(0 2px 4px rgba(0,0,0,.35))';
    document.documentElement.appendChild(cur);
  }
  const rx = Number.isFinite(pos.x) ? Math.min(1000, Math.max(0, pos.x)) : 500;
  const ry = Number.isFinite(pos.y) ? Math.min(1000, Math.max(0, pos.y)) : 500;
  const px = rx / 1000 * innerWidth, py = ry / 1000 * innerHeight;
  window.__lbcCursorPos = { x: px, y: py };
  cur.style.transform = 'translate(' + px + 'px,' + py + 'px)';
  cur.style.opacity = '1'; cur.style.visibility = 'visible'; cur.style.display = 'block';
  return { ok: true, cursor: { x: Math.round(rx), y: Math.round(ry) } };
}

// Self-contained page function (serialized by chrome.scripting): no
// imports, no closure over module scope. Keep it that way.
export async function runMouseInPage(s0) {
  // Alias-proof inside the page too: whatever spelling arrived, the
  // executor only ever sees a canonical mouse type (v2.9.1 — the
  // "Unknown step mouseClick" loop must be impossible at every layer).
  const s = { ...s0 };
  const key = String(s.type || s.action || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  s.type = { mousemove:'mouseMove', movemouse:'mouseMove', move:'mouseMove', point:'mouseMove', pointto:'mouseMove',
    mousehover:'mouseHover', hover:'mouseHover', hoverover:'mouseHover', mouseclick:'mouseClick',
    clickmouse:'mouseClick', click:'mouseClick', tap:'mouseClick', mousedrag:'mouseDrag', drag:'mouseDrag',
    dragdrop:'mouseDrag', mousescroll:'mouseScroll', scrollwheel:'mouseScroll', wheel:'mouseScroll',
    scroll:'mouseScroll' }[key] || s.type;
  if (!s.target) s.target = s.element || s.field || s.name || undefined;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const norm = x => (x || '').toLowerCase().replace(/\s+/g, ' ').trim();
  // --- visible LBC cursor overlay ---
  let cur = document.getElementById('lbc-ultra-cursor');
  if (!cur) {
    cur = document.createElement('div');
    cur.id = 'lbc-ultra-cursor';
    cur.setAttribute('aria-hidden', 'true');
    cur.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2 L20 12 L12.5 13.5 L15 21 L12 22.5 L9.5 15 L4 19 Z" fill="#0f766e" stroke="#fff" stroke-width="1.6"/></svg>'
      + '<span style="background:#0f766e;color:#fff;font:600 10px system-ui;padding:1px 6px;border-radius:8px;margin-left:14px;vertical-align:top">LBC</span>';
    cur.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;'
      + 'transform:translate(-100px,-100px);transition:transform 60ms linear;filter:drop-shadow(0 2px 4px rgba(0,0,0,.35))';
    document.documentElement.appendChild(cur);
  }
  const pos = window.__lbcCursorPos || { x: (Number.isFinite(s.fromX) ? s.fromX / 1000 * innerWidth : innerWidth / 2), y: (Number.isFinite(s.fromY) ? s.fromY / 1000 * innerHeight : innerHeight / 2) };
  cur.style.opacity = '1'; cur.style.visibility = 'visible'; cur.style.display = 'block';
  const place = (x, y) => { pos.x = x; pos.y = y; window.__lbcCursorPos = pos;
    cur.style.transform = 'translate(' + x + 'px,' + y + 'px)'; };
  place(pos.x, pos.y); // visible before it moves — never parked invisible
  const cursorOf = () => ({ x: Math.round(pos.x / innerWidth * 1000), y: Math.round(pos.y / innerHeight * 1000) });
  const labelOf = e => norm([e?.innerText, e?.value, e?.placeholder,
    e?.getAttribute?.('aria-label'), e?.title].filter(Boolean).join(' '));
  const findEl = (target, selector) => {
    if (selector) { try { const e = document.querySelector(selector); if (e) return e; } catch {} }
    if (!target) return null;
    const q = norm(target);
    const els = [...document.querySelectorAll('a,button,input,textarea,select,[role=button],[role=textbox],[role=link],[contenteditable="true"],[draggable="true"]')]
      .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    const finalWord = /^(post|publish|submit|send|pay|buy|delete|save)$/.test(q);
    const hit = els.find(e => labelOf(e) === q) || els.find(e => labelOf(e).startsWith(q))
      || (finalWord ? null : els.find(e => labelOf(e).includes(q)));
    if (hit) return hit;
    // Customer cards / rows are plain divs (LBC Auto Customers grid):
    // smallest visible card whose text contains the target, never an
    // edit/delete icon inside it.
    const cards = [...document.querySelectorAll('div,article,li,tr,[class*="card" i],[class*="customer" i]')]
      .filter(e => { const r = e.getBoundingClientRect();
        const txt = norm(e.innerText || '');
        return r.width > 80 && r.height > 30 && txt.includes(q) && txt.length < 400
          && getComputedStyle(e).visibility !== 'hidden'; })
      .sort((a, b) => (a.getBoundingClientRect().width * a.getBoundingClientRect().height)
        - (b.getBoundingClientRect().width * b.getBoundingClientRect().height));
    return cards[0] || null;
  };
  const resolve = (target, selector, x, y) => {
    const el = findEl(target, selector);
    if (el) { el.scrollIntoView({ block: 'center', behavior: 'auto' }); // instant: rect must be final before measuring
      const r = el.getBoundingClientRect();
      return { el, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    if (Number.isFinite(x) && Number.isFinite(y))
      return { el: document.elementFromPoint(x / 1000 * innerWidth, y / 1000 * innerHeight),
        x: x / 1000 * innerWidth, y: y / 1000 * innerHeight };
    return null;
  };
  const fire = (el, type, x, y, extra = {}) => {
    if (!el) return;
    const init = { bubbles: true, cancelable: true, clientX: x, clientY: y,
      screenX: x, screenY: y, view: window, button: extra.button || 0,
      buttons: extra.buttons || 0, detail: extra.detail || 0 };
    try { el.dispatchEvent(new PointerEvent(type.replace('mouse', 'pointer'), { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true })); } catch {}
    el.dispatchEvent(new MouseEvent(type, init));
  };
  const moveTo = async (tx, ty, dragEl = null) => {
    const from = { x: pos.x, y: pos.y };
    const dist = Math.hypot(tx - from.x, ty - from.y);
    const steps = Math.max(10, Math.min(36, Math.round(dist / 28)));
    const arc = Math.min(90, dist * 0.18);
    const c1 = { x: from.x + (tx - from.x) * 0.3, y: from.y + (ty - from.y) * 0.3 - arc };
    const c2 = { x: from.x + (tx - from.x) * 0.7, y: from.y + (ty - from.y) * 0.7 + arc * 0.4 };
    const total = Math.min(1100, Math.max(280, 280 + dist * 0.55));
    for (let i = 1; i <= steps; i++) {
      const t0 = i / steps, t = t0 * t0 * (3 - 2 * t0), u = 1 - t;
      const x = u*u*u*from.x + 3*u*u*t*c1.x + 3*u*t*t*c2.x + t*t*t*tx;
      const y = u*u*u*from.y + 3*u*u*t*c1.y + 3*u*t*t*c2.y + t*t*t*ty;
      place(x, y);
      const under = dragEl || document.elementFromPoint(x, y);
      fire(under, 'mousemove', x, y, { buttons: dragEl ? 1 : 0 });
      if (dragEl) { try { dragEl.dispatchEvent(new DragEvent('drag', { bubbles: true, clientX: x, clientY: y })); } catch {} }
      await wait(total / steps);
    }
    place(tx, ty);
  };
  const underLabel = (x, y) => {
    const e = document.elementFromPoint(x, y)
      ?.closest('a,button,input,textarea,select,[role=button],[role=textbox],[contenteditable="true"]')
      || document.elementFromPoint(x, y);
    return { el: e, label: labelOf(e).slice(0, 80) || e?.tagName?.toLowerCase() || '' };
  };
  const finalRe = /^(post|publish|share now|submit|send|pay|pay now|buy|buy now|purchase|checkout|place order|confirm order|confirm|book|book now|delete|remove|save|save estimate|save invoice)(\b|$)/;
  const secretEl = e => e && (e.type === 'password'
    || /password|passcode|one[- ]?time|otp|card|cvc|cvv|secret|cc-/.test(norm([e.type, e.name, e.id, e.placeholder, e.getAttribute?.('autocomplete')].join(' '))));

  try {
    if (s.type === 'mouseScroll') {
      const at = resolve(s.target, s.selector, s.x, s.y) || { x: innerWidth / 2, y: innerHeight / 2, el: document.body };
      await moveTo(at.x, at.y);
      const dy = Number.isFinite(s.deltaY) ? s.deltaY : (s.direction === 'up' ? -600 : 600);
      const before = scrollY;
      const target = document.elementFromPoint(at.x, at.y) || document.body;
      target.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y, deltaY: dy }));
      for (let i = 1; i <= 5; i++) { window.scrollBy({ top: dy / 5, behavior: 'smooth' }); await wait(110); }
      await wait(250);
      return { ok: true, cursor: cursorOf(), verified: scrollY !== before, detail: 'Mouse wheel scrolled ' + (dy > 0 ? 'down' : 'up')
        + ' (page ' + Math.round(before) + ' → ' + Math.round(scrollY) + 'px)' };
    }
    const dest = resolve(s.target, s.selector, s.x, s.y);
    if (!dest) return { ok: false, detail: 'Mouse target not found: ' + (s.target || 'coordinates') + ' — I stopped instead of clicking blind.' };
    if (s.type === 'mouseMove' || s.type === 'mouseHover') {
      await moveTo(dest.x, dest.y);
      const u = underLabel(dest.x, dest.y);
      fire(u.el, 'mouseover', dest.x, dest.y); fire(u.el, 'mouseenter', dest.x, dest.y);
      await wait(s.type === 'mouseHover' ? 700 : 150);
      return { ok: true, cursor: cursorOf(), verified: true, detail: 'LBC cursor ' + (s.type === 'mouseHover' ? 'hovering' : 'moved to')
        + ' “' + (u.label || s.target || 'target') + '”' };
    }
    if (s.type === 'mouseDrag') {
      const end = resolve(s.toTarget, s.toSelector, s.toX, s.toY);
      if (!end) return { ok: false, detail: 'Drag destination not found: ' + (s.toTarget || 'coordinates') };
      const src = dest.el?.closest('[draggable="true"],a,button,input,select,[role=button]') || dest.el;
      await moveTo(dest.x, dest.y);
      fire(src, 'mousedown', dest.x, dest.y, { buttons: 1 });
      let dt = null; try { dt = new DataTransfer(); } catch {}
      try { src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, clientX: dest.x, clientY: dest.y, dataTransfer: dt })); } catch {}
      await moveTo(end.x, end.y, src);
      const dropEl = document.elementFromPoint(end.x, end.y);
      try { dropEl?.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: end.x, clientY: end.y, dataTransfer: dt })); } catch {}
      try { dropEl?.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: end.x, clientY: end.y, dataTransfer: dt })); } catch {}
      fire(dropEl, 'mouseup', end.x, end.y);
      try { src.dispatchEvent(new DragEvent('dragend', { bubbles: true, clientX: end.x, clientY: end.y, dataTransfer: dt })); } catch {}
      await wait(350);
      const u = underLabel(end.x, end.y);
      return { ok: true, cursor: cursorOf(), verified: true, detail: 'Dragged “' + (labelOf(src).slice(0, 60) || s.target || 'item')
        + '” to “' + (u.label || s.toTarget || 'destination') + '” — check the page shows it moved; HTML5 drag can need a trusted mouse on some sites.' };
    }
    if (s.type !== 'mouseClick')
      return { ok: false, detail: 'Mouse step not supported: ' + s.type + ' — I refused instead of clicking.' };
    // mouseClick (left / right / double)
    const u0 = underLabel(dest.x, dest.y);
    const clickEl = u0.el;
    if (secretEl(clickEl)) return { ok: false, detail: 'I will not click into password/payment/code fields — please do that yourself.' };
    if (!s.approved && !s.composeOpen && (s.finalSubmit || clickEl?.type === 'submit' || finalRe.test(norm(u0.label))))
      return { ok: false, needsApproval: true, detail: 'Ready — approval needed for final action: ' + (s.label || ('Click ' + u0.label)) };
    if (clickEl?.disabled || clickEl?.getAttribute?.('aria-disabled') === 'true')
      return { ok: false, detail: '“' + (u0.label || s.target) + '” is disabled — nothing clicked.' };
    await moveTo(dest.x, dest.y);
    const button = s.button === 'right' ? 2 : s.button === 'middle' ? 1 : 0;
    const count = Math.min(3, Math.max(1, s.clickCount || 1));
    fire(clickEl, 'mouseover', dest.x, dest.y);
    for (let i = 1; i <= count; i++) {
      fire(clickEl, 'mousedown', dest.x, dest.y, { button, buttons: 1 << button, detail: i });
      await wait(70 + Math.random() * 60);
      fire(clickEl, 'mouseup', dest.x, dest.y, { button, detail: i });
      if (button === 2) clickEl.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: dest.x, clientY: dest.y, button: 2, view: window }));
      else if (typeof clickEl.click === 'function' && i === 1) clickEl.click();
      else clickEl.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: dest.x, clientY: dest.y, detail: i, view: window }));
      if (count === 2 && i === 2) clickEl.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, clientX: dest.x, clientY: dest.y, detail: 2, view: window }));
      await wait(90);
    }
    await wait(300);
    const u = underLabel(dest.x, dest.y);
    return { ok: true, cursor: cursorOf(), verified: true, detail: 'Mouse ' + (button === 2 ? 'right-clicked' : count === 2 ? 'double-clicked' : 'clicked')
      + ' “' + (u0.label || s.target || 'target') + '”' + (u.label && u.label !== u0.label ? ' — now showing “' + u.label + '”' : '') };
  } catch (e) {
    return { ok: false, detail: 'Mouse control failed: ' + String(e?.message || e) };
  }
}
