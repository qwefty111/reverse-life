import { describe, expect, it } from 'vitest';
import { extractPersonName, extractCoreName } from '../lib/game/person-names';

describe('extractPersonName', () => {
  it('strips leading importance phrases and keeps the core appellation', () => {
    expect(extractPersonName('最近一年最重要的人还是小苏')).toBe('小苏');
  });

  it('keeps relation + name form from step 4 (who notices absence)', () => {
    expect(extractPersonName('我女朋友小苏')).toBe('女朋友小苏');
  });

  it('keeps bare relation word when no name suffix is present', () => {
    expect(extractPersonName('我妈')).toBe('我妈');
  });

  it('trims trailing explanatory tail', () => {
    expect(extractPersonName('最近一年最重要的人是同事老王，他帮了我很多')).toBe('同事老王');
  });

  it('returns original text when nothing recognizable can be extracted', () => {
    // 11 字超长且无关系词 → 保守返回原文
    const long = '一个很特别很重要的人真的';
    expect(extractPersonName(long)).toBe(long);
  });

  it('returns empty string for empty input', () => {
    expect(extractPersonName('')).toBe('');
    expect(extractPersonName('   ')).toBe('');
  });

  it('handles parenthetical descriptions', () => {
    expect(extractPersonName('合伙人张总（公司合伙人）')).toBe('合伙人张总');
  });
});

describe('extractCoreName', () => {
  it('strips relation prefix to get the bare name', () => {
    expect(extractCoreName('女朋友小苏')).toBe('小苏');
    expect(extractCoreName('同事老王')).toBe('老王');
    expect(extractCoreName('妈妈小红')).toBe('小红');
  });

  it('keeps bare relation word when no name suffix', () => {
    expect(extractCoreName('妈妈')).toBe('妈妈');
    expect(extractCoreName('朋友')).toBe('朋友');
  });

  it('returns name unchanged when no relation prefix', () => {
    expect(extractCoreName('小苏')).toBe('小苏');
    expect(extractCoreName('张三')).toBe('张三');
  });
});
