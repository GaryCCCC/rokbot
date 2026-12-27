import { z } from 'zod';

export const AdvisorRiskSchema = z.enum(['low', 'medium', 'high']);
export type AdvisorRisk = z.infer<typeof AdvisorRiskSchema>;

export const AdvisorResultViewKindSchema = z.enum(['rewrite', 'options', 'explain']);
export type AdvisorResultViewKind = z.infer<typeof AdvisorResultViewKindSchema>;

export const AdvisorStrategySchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().min(1).max(120),
  prompt: z.string().min(1).max(2000),
  inputPolicy: z.string().max(1000).default('read-only'),
  resultView: AdvisorResultViewKindSchema.default('rewrite'),
  version: z.number().int().positive().default(1),
  builtin: z.boolean().default(false),
});
export type AdvisorStrategy = z.infer<typeof AdvisorStrategySchema>;

export const AdvisorButtonSchema = z.object({
  id: z.string().min(1).max(64),
  kind: z.enum(['advisor', 'shortcut']).default('advisor'),
  group: z.string().max(64).default('default'),
  label: z.string().min(1).max(80),
  icon: z.string().max(64).optional(),
  placement: z.enum(['bar', 'menu', 'hidden']).default('bar'),
  order: z.number().int().min(0).max(1000).default(0),
  refId: z.string().max(64).optional(),
  text: z.string().max(500).optional(),
  builtin: z.boolean().default(false),
  // Legacy fields accepted during migration.
  prompt: z.string().max(500).optional(),
  risk: AdvisorRiskSchema.default('low'),
  enabled: z.boolean().default(true),
}).superRefine((value, ctx) => {
  if (!value.refId && !value.text && !value.prompt) ctx.addIssue({ code: 'custom', message: 'button requires refId or text' });
});
export type AdvisorButton = z.infer<typeof AdvisorButtonSchema>;

export const DEFAULT_ADVISOR_STRATEGIES: AdvisorStrategy[] = [
  { id: 'rewrite', name: 'Rewrite', prompt: 'Rewrite the current draft while preserving commands, paths, and code.', inputPolicy: 'draft-required', resultView: 'rewrite', version: 1, builtin: true },
  { id: 'options', name: 'Options', prompt: 'Offer three concrete alternatives without executing anything.', inputPolicy: 'context', resultView: 'options', version: 1, builtin: true },
  { id: 'explain', name: 'Explain', prompt: 'Explain the current draft or context clearly and concisely.', inputPolicy: 'draft-or-context', resultView: 'explain', version: 1, builtin: true },
  { id: 'review', name: 'Review', prompt: 'Review the request for correctness, risks, and missing steps.', inputPolicy: 'context', resultView: 'options', version: 1, builtin: true },
  { id: 'plan', name: 'Plan', prompt: 'Produce a safe ordered implementation plan with verification steps.', inputPolicy: 'context', resultView: 'options', version: 1, builtin: true },
];
export const DEFAULT_ADVISOR_BUTTONS: AdvisorButton[] = [
  ...DEFAULT_ADVISOR_STRATEGIES.map((s) => ({ id: `advisor-${s.id}`, kind: 'advisor' as const, group: 'advisor', label: s.name, placement: 'bar' as const, order: 0, refId: s.id, builtin: true, risk: 'low' as const, enabled: true })),
  ...['Summarize', 'Run checks', 'Next steps', 'Explain simply', 'Find risks', 'Draft reply', 'List actions', 'Make concise'].map((text, i) => ({ id: `shortcut-${i + 1}`, kind: 'shortcut' as const, group: 'shortcuts', label: text, placement: 'bar' as const, order: i, text, builtin: true, risk: 'low' as const, enabled: true })),
];

export const AdvisorConfigSchema = z.object({
  advisorEnhancedEnabled: z.boolean().default(false),
  advisorStrategyStyle: z.enum(['poteto', 'engineering']).default('poteto'),
  advisorConfig: z.object({
    maxContextEntries: z.number().int().min(1).max(20).default(8),
    maxContextChars: z.number().int().min(256).max(12000).default(4000),
    requireHighRiskApproval: z.boolean().default(true),
    strategies: z.array(AdvisorStrategySchema).max(12).default(DEFAULT_ADVISOR_STRATEGIES),
    buttons: z.array(AdvisorButtonSchema).max(20).default(DEFAULT_ADVISOR_BUTTONS),
  }).default({ maxContextEntries: 8, maxContextChars: 4000, requireHighRiskApproval: true, strategies: DEFAULT_ADVISOR_STRATEGIES, buttons: DEFAULT_ADVISOR_BUTTONS }),
  shortcutClickMode: z.enum(['insert', 'send']).default('insert'),
  agentOverrides: z.record(z.string(), z.object({ advisorEnhancedEnabled: z.boolean().optional(), strategyId: z.string().optional() })).default({}),
});
export type AdvisorConfig = z.infer<typeof AdvisorConfigSchema>;
export const DEFAULT_ADVISOR_CONFIG: AdvisorConfig = AdvisorConfigSchema.parse({});

export const AdvisorResultViewSchema = z.object({
  summary: z.string().default(''),
  strategies: z.array(z.object({ id: z.string(), name: z.string(), rationale: z.string().default(''), risk: AdvisorRiskSchema.default('low') })).max(8).default([]),
  draft: z.string().default(''),
  draftHash: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  highRisk: z.boolean().default(false),
});
export type AdvisorResultView = z.infer<typeof AdvisorResultViewSchema>;
export const AdvisorActionSchema = z.object({ action: z.enum(['applyDraft', 'sendDraft', 'runStrategy', 'undo']), draft: z.string().optional(), draftHash: z.string().regex(/^[a-f0-9]{64}$/).optional(), risk: AdvisorRiskSchema.optional() });
export type AdvisorAction = z.infer<typeof AdvisorActionSchema>;

export function advisorDefaults(raw?: Partial<AdvisorConfig> | null): AdvisorConfig { return AdvisorConfigSchema.parse({ ...DEFAULT_ADVISOR_CONFIG, ...(raw ?? {}) }); }

// Dependency-free optimistic hash; the Host replaces it with SHA-256 in persisted responses.
export function hashAdvisorDraft(draft: string): string { let h = 2166136261; for (let i = 0; i < draft.length; i += 1) h = Math.imul(h ^ draft.charCodeAt(i), 16777619) >>> 0; return h.toString(16).padStart(8, '0').repeat(8); }
export function assertAdvisorDraftHash(draft: string, expectedHash: string): void { if (hashAdvisorDraft(draft) !== expectedHash) throw new Error('advisor draft conflict'); }
export function advisorRiskForText(text: string): AdvisorRisk { return /delete|remove|send|publish|deploy|execute|付款|删除|发送|发布|部署|执行/i.test(text) ? 'high' : 'low'; }
export function isAdvisorActionAllowed(action: AdvisorAction, config: AdvisorConfig): boolean { if (action.action === 'undo' || action.action === 'applyDraft') return true; return (action.risk ?? 'low') !== 'high' || !config.advisorConfig.requireHighRiskApproval; }

export type AdvisorContextEntry = { role?: string; content?: unknown; kind?: string };
export function boundAdvisorContext(entries: readonly AdvisorContextEntry[], maxEntries = 8, maxChars = 4000): AdvisorContextEntry[] {
  const usable = entries.filter((entry) => (entry.role === 'user' || entry.role === 'assistant') && typeof entry.content === 'string' && entry.content.trim()).slice(-maxEntries);
  let remaining = Math.max(0, maxChars); const out: AdvisorContextEntry[] = [];
  for (let i = usable.length - 1; i >= 0; i -= 1) { if (!remaining) break; const text = String(usable[i]!.content).trim(); const clipped = text.slice(Math.max(0, text.length - remaining)); out.unshift({ role: usable[i]!.role, content: clipped }); remaining -= clipped.length; }
  return out;
}

export function buildAdvisorPrompt(input: { protectedPrefix: string; strategy: string; context: readonly AdvisorContextEntry[]; maxContextEntries?: number; maxContextChars?: number; style?: string }): string {
  const context = boundAdvisorContext(input.context, input.maxContextEntries, input.maxContextChars);
  return [input.protectedPrefix.trim(), 'You are a read-only advisor. Do not execute tools or claim an action was performed.', `Strategy: ${input.strategy.trim()}`, `Style: ${input.style ?? 'concise'}`, `Context:\n${context.length ? context.map((e) => `${e.role}: ${e.content}`).join('\n') : '(none)'}`, 'Return ONLY JSON with summary, strategies [{id,name,rationale,risk}], draft, and highRisk. Preserve commands, paths, and code exactly; never redact or rewrite them.'].filter(Boolean).join('\n\n');
}

export function parseAdvisorResult(raw: string): AdvisorResultView {
  const match = /\{[\s\S]*\}/.exec(raw); let value: unknown = {};
  if (match) { try { value = JSON.parse(match[0]); } catch { value = {}; } }
  const parsed = AdvisorResultViewSchema.safeParse(value);
  const result = parsed.success ? parsed.data : AdvisorResultViewSchema.parse({ summary: raw.trim().slice(0, 4000), draft: '' });
  return { ...result, highRisk: result.highRisk || advisorRiskForText(`${result.summary}\n${result.draft}`) === 'high' };
}
