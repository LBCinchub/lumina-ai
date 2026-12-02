// Assistant modes — the app's own set of reply styles. Presentation labels and
// prompt guidance live here only; no third-party product names or copy.

export type AssistantModeId = 'companion' | 'strategist' | 'builder' | 'researcher' | 'coach';
export type ResponseLength = 'concise' | 'balanced' | 'detailed';

export interface AssistantMode {
  id: AssistantModeId;
  label: string;
  blurb: string;
  guidance: string;
}

export const ASSISTANT_MODES: AssistantMode[] = [
  {
    id: 'companion',
    label: 'Companion',
    blurb: 'Warm, personal, context-aware.',
    guidance: 'Default warmth: attentive, personal and present. Lead with the human read of the situation, then the practical answer.',
  },
  {
    id: 'strategist',
    label: 'Strategist',
    blurb: 'Decisions, trade-offs, next move.',
    guidance: 'Frame the decision, name the real constraint, then give one recommendation with the reasoning and the trade-off you would accept. No walls of hedging.',
  },
  {
    id: 'builder',
    label: 'Builder',
    blurb: 'Specs, systems, working code.',
    guidance: 'Be concrete and buildable: structure, ordered steps, interfaces, and exact commands or code. Call out the one risk that would actually break it.',
  },
  {
    id: 'researcher',
    label: 'Researcher',
    blurb: 'Evidence, sources, briefings.',
    guidance: 'Separate what is verified from what is uncertain, cite sources as named links, and state plainly when something could not be checked.',
  },
  {
    id: 'coach',
    label: 'Coach',
    blurb: 'Focus, habits, accountability.',
    guidance: 'One clear next action, a realistic timebox, and the smallest first step. Encourage without flattery and without pressure.',
  },
];

export const RESPONSE_LENGTHS: ResponseLength[] = ['concise', 'balanced', 'detailed'];
export const DEFAULT_MODE_ID: AssistantModeId = 'companion';
export const DEFAULT_RESPONSE_LENGTH: ResponseLength = 'balanced';

export function isModeId(value: unknown): value is AssistantModeId {
  return typeof value === 'string' && ASSISTANT_MODES.some((m) => m.id === value);
}

export function isResponseLength(value: unknown): value is ResponseLength {
  return value === 'concise' || value === 'balanced' || value === 'detailed';
}

export function resolveMode(id: unknown): AssistantMode {
  return ASSISTANT_MODES.find((m) => m.id === id) || ASSISTANT_MODES[0];
}

// What the client may display about the catalog.
export function publicModes() {
  return ASSISTANT_MODES.map((m) => ({ id: m.id, label: m.label, blurb: m.blurb }));
}

const LENGTH_GUIDANCE: Record<ResponseLength, string> = {
  concise: 'Keep it short: usually 2-4 sentences, or a tight list. Expand only if the user asks.',
  balanced: 'Use the default length: a short lead answer followed by the reasoning that matters.',
  detailed: 'Go deeper than usual: cover the reasoning, the alternatives and the concrete detail, still without padding.',
};

export function modeGuidance(modeId: unknown, length: unknown): string {
  const mode = resolveMode(modeId);
  const len: ResponseLength = isResponseLength(length) ? length : 'balanced';
  return `ASSISTANT MODE — ${mode.label.toUpperCase()}\n${mode.guidance}\nREPLY LENGTH: ${LENGTH_GUIDANCE[len]}`;
}