import { describe, it, expect } from 'vitest';
import { buildTimelineNodes } from '../src/lib/timeline';

describe('buildTimelineNodes', () => {
  it('picks top salience nodes, capped at 8', () => {
    const frags = Array.from({ length: 12 }, (_, i) => ({
      id: i + 1,
      raw_answer: `事件${i}`,
      anchor_year: 2000 + i,
      event_type: 'career' as const,
      dimensions: ['career' as const],
      polarity: 'neutral' as const,
      salience: i / 12,
    }));
    const nodes = buildTimelineNodes(frags);
    expect(nodes.length).toBeLessThanOrEqual(8);
    expect(nodes.length).toBeGreaterThan(0);
  });
  it('sorts by anchor_year ascending', () => {
    const frags = [
      { id: 1, raw_answer: 'b', anchor_year: 2010, event_type: 'career' as const, dimensions: ['career' as const], polarity: 'neutral' as const, salience: 0.9 },
      { id: 2, raw_answer: 'a', anchor_year: 2005, event_type: 'family' as const, dimensions: ['self' as const], polarity: 'positive' as const, salience: 0.3 },
    ];
    const nodes = buildTimelineNodes(frags);
    expect(nodes[0].anchor_year).toBe(2005);
    expect(nodes[1].anchor_year).toBe(2010);
  });
  it('returns empty for no fragments', () => {
    expect(buildTimelineNodes([])).toEqual([]);
  });
  it('summary is truncated from raw_answer', () => {
    const long = 'x'.repeat(100);
    const frags = [{
      id: 1, raw_answer: long, anchor_year: 2000,
      event_type: 'career' as const, dimensions: ['career' as const],
      polarity: 'neutral' as const, salience: 0.5,
    }];
    const nodes = buildTimelineNodes(frags);
    expect(nodes[0].summary.length).toBeLessThanOrEqual(40);
  });
});
