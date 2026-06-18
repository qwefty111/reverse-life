import { describe, expect, it } from 'vitest';
import { BYTES_PER_TOKEN, estimateTokens, fitSegmentsToBudget, truncateToTokenBudget } from '../lib/token-budget';

describe('token-budget — SillyTavern tokenizer fallback', () => {
  it('uses the SillyTavern byte-per-token guesstimate', () => {
    expect(BYTES_PER_TOKEN).toBe(3.35);
    expect(estimateTokens('回程列车')).toBeGreaterThan(0);
  });

  it('truncates text to an approximate token limit', () => {
    const text = '这一段会被用于提示词预算。'.repeat(80);
    const truncated = truncateToTokenBudget(text, 30);

    expect(estimateTokens(truncated)).toBeLessThanOrEqual(30);
    expect(truncated.length).toBeLessThan(text.length);
  });

  it('keeps protected segments and skips optional segments when budget is tight', () => {
    const { text, report } = fitSegmentsToBudget([
      { id: 'core', text: '核心规则必须保留', protected: true },
      { id: 'world_info', text: '人生 Lorebook 条目'.repeat(100), optional: true },
    ], {
      maxTokens: 80,
      reservedOutputTokens: 20,
      strategy: 'skip_optional',
    });

    expect(text).toContain('核心规则必须保留');
    expect(text).not.toContain('人生 Lorebook 条目'.repeat(20));
    expect(report.includedSegments).toContain('core');
    expect(report.skippedSegments).toContain('world_info');
  });
});
