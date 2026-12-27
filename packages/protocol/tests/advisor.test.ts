import { describe, expect, it } from 'vitest';
import { ScenarioKeySchema } from '../src/schemas/model-usage.js';
import {
  DEFAULT_ADVISOR_CONFIG,
  advisorDefaults,
  advisorRiskForText,
  assertAdvisorDraftHash,
  boundAdvisorContext,
  buildAdvisorPrompt,
  hashAdvisorDraft,
  isAdvisorActionAllowed,
} from '../src/schemas/advisor.js';

describe('prompt advisor seams', () => {
  it('keeps safe defaults and four-layer bounds', () => {
    expect(DEFAULT_ADVISOR_CONFIG).toMatchObject({ advisorEnhancedEnabled: false, advisorStrategyStyle: 'poteto', shortcutClickMode: 'insert' });
    expect(DEFAULT_ADVISOR_CONFIG.advisorConfig).toMatchObject({ maxContextEntries: 8, maxContextChars: 4000, requireHighRiskApproval: true });
    expect(advisorDefaults({ advisorConfig: { maxContextEntries: 3 } }).advisorConfig.maxContextEntries).toBe(3);
    expect(DEFAULT_ADVISOR_CONFIG.advisorConfig.buttons).toHaveLength(13);
  });
  it('bounds context by entry count and characters', () => {
    expect(boundAdvisorContext([{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }], 2, 3)).toEqual([{ role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }]);
    expect(boundAdvisorContext([{ role: 'user', content: '12345' }], 8, 3)).toEqual([{ role: 'user', content: '345' }]);
  });
  it('registers the enhanced model scenario and defaults', () => {
    expect(ScenarioKeySchema.parse('suggestionsEnhanced')).toBe('suggestionsEnhanced');
    expect(DEFAULT_ADVISOR_CONFIG.advisorConfig.strategies).toHaveLength(5);
    expect(DEFAULT_ADVISOR_CONFIG.advisorConfig.buttons.filter((b) => b.kind === 'shortcut')).toHaveLength(8);
  });
  it('validates frozen result view and button contracts', () => {
    expect(advisorDefaults({ advisorConfig: { strategies: [{ id: 's', name: 'Rewrite', prompt: 'x', resultView: 'rewrite' }] } }).advisorConfig.strategies[0]?.resultView).toBe('rewrite');
  });
  it('keeps the protected prefix in generated prompts', () => {
    const prompt = buildAdvisorPrompt({ protectedPrefix: 'DO NOT EXECUTE', strategy: 'review', context: [{ role: 'user', content: 'hello' }] });
    expect(prompt).toContain('DO NOT EXECUTE');
    expect(prompt).toContain('read-only advisor');
  });
  it('protects drafts with a hash and rejects conflicts', () => {
    const hash = hashAdvisorDraft('draft');
    expect(() => assertAdvisorDraftHash('draft', hash)).not.toThrow();
    expect(() => assertAdvisorDraftHash('changed', hash)).toThrow('advisor draft conflict');
  });
  it('requires approval for high-risk actions and detects risky text', () => {
    expect(advisorRiskForText('deploy this')).toBe('high');
    expect(isAdvisorActionAllowed({ action: 'sendDraft', risk: 'high' }, DEFAULT_ADVISOR_CONFIG)).toBe(false);
    expect(isAdvisorActionAllowed({ action: 'sendDraft', risk: 'low' }, DEFAULT_ADVISOR_CONFIG)).toBe(true);
    expect(isAdvisorActionAllowed({ action: 'undo' }, DEFAULT_ADVISOR_CONFIG)).toBe(true);
  });
});
