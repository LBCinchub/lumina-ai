// LBC Ultra estimate math (v2.9.2) — deterministic, carried in goal state.
//
// Live workflow: existing customer in LBC Auto -> check the market price
// of the part -> put that price in LBC Auto -> check labor hours needed
// -> labour = hours x the LBC Auto shop rate -> fill part + labour
// lines -> verify totals -> ready preview (final save/submit approval).
// The AI planner researches and navigates; the ARITHMETIC lives here so
// totals are never guessed by a model. Values are extracted from the
// goal text, the page, and researchNotes carried back from the research
// tab. Nothing is invented: a missing rate/hours/price stays null and
// the checklist says what is still needed (read it on the page / ask
// only if it truly cannot be found).
const num = v => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : null;
};
export const money = v => (v === null || v === undefined || !Number.isFinite(v))
  ? null : Math.round(v * 100) / 100;
export const fmtMoney = v => (v === null || v === undefined) ? '?' : '$' + money(v).toFixed(2);

// Pull labelled values out of free text (goal, page text, research notes).
// Context matters: "$189.99" near "part" is the part price; "$120/hr" is
// the shop rate; "2.5 hours" is labour time. Unlabelled prices are kept
// as candidates, never silently assigned.
export function extractEstimateInputs(text = '') {
  const t = String(text || '').replace(/\s+/g, ' ');
  const out = { partPrice: null, partQty: null, laborHours: null, laborRate: null, candidates: [] };
  const grab = (re) => { const m = t.match(re); return m ? num(m[1]) : null; };
  out.laborRate = grab(/\$\s?([\d,]+(?:\.\d{1,2})?)\s*(?:\/|per\s+)(?:hr|hour)\b/i)
    ?? grab(/\b(?:labor|labour|shop)\s+rate[^$\d]{0,24}\$?\s?([\d,]+(?:\.\d{1,2})?)/i)
    ?? grab(/\brate\s+(?:is|of|=|:)?\s*\$\s?([\d,]+(?:\.\d{1,2})?)/i);
  out.laborHours = grab(/\b(?:labor|labour)(?:\s+time)?[^$\d]{0,24}([\d]+(?:\.\d+)?)\s*(?:h\b|hours?|hrs?)/i)
    ?? grab(/\b([\d]+(?:\.\d+)?)\s*(?:hours?|hrs?)\b[^.,;]{0,30}\b(?:labor|labour|job|repair|install|replace)\b/i)
    ?? grab(/\b(?:takes|needs|book)\s+([\d]+(?:\.\d+)?)\s*(?:hours?|hrs?)\b/i);
  out.partPrice = grab(/\bpart(?:\s+price|\s+cost)?[^$\d]{0,32}\$\s?([\d,]+(?:\.\d{1,2})?)/i)
    ?? grab(/\$\s?([\d,]+(?:\.\d{1,2})?)[^.,;]{0,40}\bpart\b/i);
  out.partQty = grab(/\bqty\.?\s*(?:of|=|:)?\s*(\d+(?:\.\d+)?)/i)
    ?? grab(/\b(\d+(?:\.\d+)?)\s*(?:x|×)\s*(?:the\s+)?part\b/i);
  for (const m of t.matchAll(/\$\s?([\d,]+(?:\.\d{1,2})?)/g)) {
    const v = num(m[1]);
    if (v !== null && !out.candidates.includes(v)) out.candidates.push(v);
  }
  out.candidates = out.candidates.slice(0, 12);
  return out;
}

export function computeEstimate(inputs = {}) {
  const pos = v => { const n = num(v); return n !== null && n > 0 ? n : null; };
  const partPrice = pos(inputs.partPrice);
  const partQty = pos(inputs.partQty) ?? 1;
  const laborHours = pos(inputs.laborHours);
  const laborRate = pos(inputs.laborRate);
  const partTotal = partPrice === null ? null : money(partPrice * partQty);
  const laborTotal = (laborHours === null || laborRate === null)
    ? null : money(laborHours * laborRate);
  const subtotal = (partTotal === null && laborTotal === null) ? null
    : money((partTotal || 0) + (laborTotal || 0));
  const missing = [];
  if (partPrice === null) missing.push('part market price');
  if (laborHours === null) missing.push('labor hours needed');
  if (laborRate === null) missing.push('LBC Auto labor rate ($/hr)');
  return {
    partPrice, partQty, partTotal, laborHours, laborRate, laborTotal,
    subtotal, total: subtotal, // tax only if the page/goal states it — never invented
    missing, complete: missing.length === 0,
    breakdown: [
      partTotal === null ? 'Part: price not found yet'
        : `Part: ${fmtMoney(partPrice)}${partQty !== 1 ? ' x ' + partQty : ''} = ${fmtMoney(partTotal)}`,
      laborTotal === null ? 'Labour: hours x rate not complete yet'
        : `Labour: ${laborHours} hr x ${fmtMoney(laborRate)}/hr = ${fmtMoney(laborTotal)}`,
      subtotal === null ? 'Total: pending' : `Subtotal (part + labour, before any tax the form adds): ${fmtMoney(subtotal)}`,
    ].join(' · '),
  };
}

// Merge inputs from goal + page + research notes + prior calc. Later,
// more specific sources win only when they actually carry a value.
export function estimateFromSources({ goal = '', pageText = '', researchNotes = [], prior = null } = {}) {
  const notesText = (researchNotes || [])
    .map(n => (typeof n === 'string' ? n : `${n.value || ''} ${n.context || ''}`)).join(' ; ');
  const merged = { partPrice: null, partQty: null, laborHours: null, laborRate: null, candidates: [] };
  const fromGoal = extractEstimateInputs(goal), fromNotes = extractEstimateInputs(notesText),
    fromPage = extractEstimateInputs(pageText);
  // Per-field priority (reviewer P1): researched market values beat stale
  // page text for part/hours; shop rate comes from goal/LBC Auto page.
  const pick = (...vals) => vals.find(v => v !== null && v !== undefined) ?? null;
  merged.partPrice = pick(fromNotes.partPrice, fromGoal.partPrice, prior?.partPrice, fromPage.partPrice);
  merged.laborHours = pick(fromNotes.laborHours, fromGoal.laborHours, prior?.laborHours, fromPage.laborHours);
  merged.laborRate = pick(fromGoal.laborRate, fromPage.laborRate, prior?.laborRate, fromNotes.laborRate);
  merged.partQty = pick(fromGoal.partQty, fromNotes.partQty, prior?.partQty, fromPage.partQty);
  for (const src of [prior, fromGoal, fromNotes, fromPage])
    for (const c of src?.candidates || []) if (!merged.candidates.includes(c)) merged.candidates.push(c);
  // One unlabelled researched price + no labelled part price + a rate
  // already separated out: that price IS the market part price the
  // research trip was for. Only when unambiguous (exactly one left).
  if (merged.partPrice === null) {
    const rest = merged.candidates.filter(c => c !== merged.laborRate);
    if (rest.length === 1 && notesText) merged.partPrice = rest[0];
  }
  return { ...computeEstimate(merged), candidates: merged.candidates.slice(0, 12) };
}

export function isEstimateGoal(text = '') {
  return /\b(estimate|invoice|quote)\b/i.test(text);
}
export const ESTIMATE_CHECKLIST = [
  'Find the existing customer (filter by name/phone, open the matching card)',
  'Open the New Estimate for that customer and vehicle',
  'Check the market price of the part (research tab)',
  'Put the part price into the LBC Auto estimate part line',
  'Check labor hours needed for the job',
  'Labour line = hours x LBC Auto rate; fill it in',
  'Verify part + labour totals on the form',
  'Ready preview -> your final approval (nothing saved/submitted before)',
];
