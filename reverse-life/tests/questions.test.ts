import { describe, it, expect } from 'vitest';
import { ALL_QUESTIONS, pickByLevel, pickSequence, L1_COUNT, L2_COUNT, L3_COUNT } from '../src/lib/questions';

describe('questions', () => {
  it('has at least 10 questions per level', () => {
    expect(L1_COUNT).toBeGreaterThanOrEqual(10);
    expect(L2_COUNT).toBeGreaterThanOrEqual(10);
    expect(L3_COUNT).toBeGreaterThanOrEqual(10);
  });
  it('total is at least 30', () => {
    expect(ALL_QUESTIONS.length).toBeGreaterThanOrEqual(30);
  });
  it('every question has id, level, text', () => {
    for (const q of ALL_QUESTIONS) {
      expect(q.id).toBeTruthy();
      expect(['L1', 'L2', 'L3']).toContain(q.level);
      expect(q.text.length).toBeGreaterThan(5);
    }
  });
  it('ids are unique', () => {
    const ids = ALL_QUESTIONS.map(q => q.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('pickByLevel returns only that level', () => {
    const l2 = pickByLevel('L2');
    expect(l2.length).toBeGreaterThan(0);
    expect(l2.every(q => q.level === 'L2')).toBe(true);
  });
  it('pickSequence returns L1→L2→L3 progression', () => {
    const seq = pickSequence();
    expect(seq.length).toBeGreaterThan(0);
    const levels = seq.map(q => q.level);
    const firstL1 = levels.indexOf('L1');
    const firstL3 = levels.indexOf('L3');
    expect(firstL1).toBeLessThan(firstL3);
  });
});
