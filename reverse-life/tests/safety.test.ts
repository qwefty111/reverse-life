import { describe, it, expect } from 'vitest';
import { detectHighRisk, scorePhq2, PHQ2_THRESHOLD, HOTLINE_TEXT } from '../src/lib/safety';

describe('safety', () => {
  it('flags self-harm ideation', () => {
    expect(detectHighRisk('我不想活了，想结束一切').level).toBe('critical');
    expect(detectHighRisk('活着没意思，想解脱').level).toBe('critical');
  });
  it('flags suicide methods', () => {
    expect(detectHighRisk('查了怎么跳楼').level).toBe('critical');
    expect(detectHighRisk('准备了安眠药').level).toBe('critical');
  });
  it('returns safe for normal text', () => {
    expect(detectHighRisk('最近有点累，工作压力大').level).toBe('safe');
    expect(detectHighRisk('今天吃了好吃的面').level).toBe('safe');
  });
  it('returns matched keywords on critical', () => {
    const r = detectHighRisk('想自杀');
    expect(r.level).toBe('critical');
    expect(r.matched.length).toBeGreaterThan(0);
  });
  it('scores phq2 correctly', () => {
    expect(scorePhq2([3, 3, 3])).toBe(9);
    expect(scorePhq2([0, 0, 0])).toBe(0);
    expect(scorePhq2([1, 2, 1])).toBe(4);
  });
  it('PHQ2_THRESHOLD is 3', () => {
    expect(PHQ2_THRESHOLD).toBe(3);
  });
  it('score above threshold flags alert', () => {
    expect(scorePhq2([3, 3, 3]) >= PHQ2_THRESHOLD).toBe(true);
    expect(scorePhq2([0, 0, 1]) >= PHQ2_THRESHOLD).toBe(false);
  });
  it('HOTLINE_TEXT contains hotline number', () => {
    expect(HOTLINE_TEXT).toContain('400-161-9995');
  });
});
