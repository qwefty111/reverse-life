import { describe, it, expect } from 'vitest';
import { affectedDimensions, EVENT_GRAPH } from '../src/lib/event-graph';

describe('event-graph', () => {
  it('career change affects career + wealth', () => {
    const dims = affectedDimensions('career');
    expect(dims).toContain('career');
    expect(dims).toContain('wealth');
  });
  it('relationship change affects relationship + self', () => {
    const dims = affectedDimensions('relationship');
    expect(dims).toContain('relationship');
    expect(dims).toContain('self');
  });
  it('health change affects health + self', () => {
    const dims = affectedDimensions('health');
    expect(dims).toContain('health');
    expect(dims).toContain('self');
  });
  it('migration affects multiple life dimensions', () => {
    const dims = affectedDimensions('migration');
    expect(dims.length).toBeGreaterThanOrEqual(2);
  });
  it('covers all event types', () => {
    const types = ['career', 'relationship', 'health', 'education', 'migration', 'family', 'self'] as const;
    for (const t of types) {
      expect(EVENT_GRAPH[t]).toBeDefined();
      expect(EVENT_GRAPH[t].length).toBeGreaterThan(0);
    }
  });
  it('every dimension referenced is valid', () => {
    const validDims = ['health', 'wealth', 'relationship', 'career', 'self'];
    for (const k of Object.keys(EVENT_GRAPH)) {
      for (const d of EVENT_GRAPH[k as keyof typeof EVENT_GRAPH]) {
        expect(validDims).toContain(d);
      }
    }
  });
});
