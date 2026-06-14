import { describe, it, expect } from 'vitest';
import { parseTaggingResponse, parsePivotResponse } from '../src/lib/prompts';

describe('parseTaggingResponse', () => {
  it('parses valid JSON tag output', () => {
    const raw = '```json\n{"anchor_year":2019,"event_type":"relationship","dimensions":["relationship","self"],"polarity":"negative","salience":0.8}\n```';
    const r = parseTaggingResponse(raw);
    expect(r.anchor_year).toBe(2019);
    expect(r.event_type).toBe('relationship');
    expect(r.salience).toBe(0.8);
  });
  it('parses plain JSON without code fence', () => {
    const raw = '{"anchor_year":2005,"event_type":"career","dimensions":["career"],"polarity":"positive","salience":0.6}';
    const r = parseTaggingResponse(raw);
    expect(r.anchor_year).toBe(2005);
    expect(r.dimensions).toEqual(['career']);
  });
  it('handles missing year as null', () => {
    const raw = '{"anchor_year":null,"event_type":"career","dimensions":["career"],"polarity":"neutral","salience":0.4}';
    const r = parseTaggingResponse(raw);
    expect(r.anchor_year).toBeNull();
  });
  it('handles leading/trailing prose around JSON', () => {
    const raw = '好的，这是结果：\n{"anchor_year":2010,"event_type":"family","dimensions":["relationship"],"polarity":"neutral","salience":0.5}\n以上是分析。';
    const r = parseTaggingResponse(raw);
    expect(r.event_type).toBe('family');
  });
  it('throws on garbage', () => {
    expect(() => parseTaggingResponse('not json at all')).toThrow();
  });
});

describe('parsePivotResponse', () => {
  it('parses comparisons and insight', () => {
    const raw = JSON.stringify({
      comparisons: [
        { dimension: 'career', delta: 'up', explanation: '你升职了' },
        { dimension: 'relationship', delta: 'down', explanation: '你错过了她' },
      ],
      insight: '没有哪条路是白走的。',
    });
    const r = parsePivotResponse(raw);
    expect(r.comparisons).toHaveLength(2);
    expect(r.comparisons[0].delta).toBe('up');
    expect(r.insight).toContain('白走');
  });
  it('rejects invalid delta value', () => {
    const raw = JSON.stringify({
      comparisons: [{ dimension: 'career', delta: 'sideways', explanation: 'x' }],
      insight: 'y',
    });
    expect(() => parsePivotResponse(raw)).toThrow();
  });
});
