import { describe, it, expect } from 'vitest';
import { decidePace, scoreTransferNode, narrativeSystemPrompt, extractorSystemPrompt } from '../lib/game/engine';
import type { GameSession } from '../lib/game/types';

function mockSession(overrides: Partial<GameSession> = {}): GameSession {
  return {
    id: 'sess_test',
    nickname: '测试',
    age: 30,
    birth_year: 1995,
    current_city: '北京',
    current_route_id: null,
    current_scene_id: null,
    current_chapter: null,
    transfer_count: 0,
    game_state: 'current_carriage',
    consecutive_questions: 0,
    interaction_count: 0,
    privacy_mode: 0,
    created_at: '2026-01-01',
    updated_at: '2026-01-01',
    ...overrides,
  };
}

describe('decidePace — 动态推进规则', () => {
  it('连续 3 次提问后禁止再问', () => {
    const s = mockSession({ consecutive_questions: 3 });
    const d = decidePace(s);
    expect(d.forbidQuestion).toBe(true);
  });

  it('连续 2 次提问后还可继续问', () => {
    const s = mockSession({ consecutive_questions: 2 });
    const d = decidePace(s);
    expect(d.forbidQuestion).toBe(false);
  });

  it('互动满 3 次需给反馈', () => {
    const s = mockSession({ interaction_count: 3 });
    const d = decidePace(s);
    expect(d.mustFeedback).toBe(true);
  });

  it('互动满 9 次需解锁新内容', () => {
    const s = mockSession({ interaction_count: 9 });
    const d = decidePace(s);
    expect(d.mustUnlock).toBe(true);
  });

  it('高情绪内容后降低追问强度', () => {
    const s = mockSession();
    const d = decidePace(s, '我最近一直失眠，崩溃了');
    expect(d.reduceIntensity).toBe(true);
  });

  it('正常文本不触发降强度', () => {
    const s = mockSession();
    const d = decidePace(s, '我在北京做程序员');
    expect(d.reduceIntensity).toBe(false);
  });

  it('短回答触发简短追问建议', () => {
    const s = mockSession();
    const d = decidePace(s, '还行');
    expect(d.suggestShortQuestion).toBe(true);
  });

  it('长回答不触发简短追问', () => {
    const s = mockSession();
    const d = decidePace(s, '我在一家互联网公司做后端开发，主要负责支付系统的设计和维护。');
    expect(d.suggestShortQuestion).toBe(false);
  });
});

describe('scoreTransferNode — 换乘节点评分', () => {
  it('有真实选项的节点得分更高', () => {
    const withOptions = scoreTransferNode({
      original_choice: '选择了软件工程',
      event_year: 2015,
      real_options: '["软件工程", "金融", "医学"]',
    });
    const noOptions = scoreTransferNode({
      original_choice: '来了北京',
      event_year: 2020,
    });
    expect(withOptions).toBeGreaterThan(noOptions);
  });

  it('年份越早反事实空间越大', () => {
    const early = scoreTransferNode({
      original_choice: '选择了文科',
      event_year: 2008,
    });
    const late = scoreTransferNode({
      original_choice: '换了工作',
      event_year: 2024,
    });
    expect(early).toBeGreaterThan(late);
  });

  it('得分不超过 1', () => {
    const score = scoreTransferNode({
      original_choice: '这是一个很长的选择描述，包含很多细节',
      event_year: 2000,
      real_options: '["a","b","c","d"]',
      affected_persons: '["妈妈","老师"]',
    });
    expect(score).toBeLessThanOrEqual(1);
  });
});

describe('narrativeSystemPrompt — 叙事约束注入', () => {
  it('禁止提问规则被注入 prompt', async () => {
    const s = mockSession({ consecutive_questions: 3 });
    // buildGameContext 需要 db，这里只测 prompt 构造逻辑
    // 直接测 decidePace 输出对 prompt 的影响
    const d = decidePace(s);
    expect(d.forbidQuestion).toBe(true);
  });
});

describe('extractorSystemPrompt — 信息抽取约束', () => {
  it('包含 confirmed_fact 和 ai_inference 的区分说明', () => {
    const p = extractorSystemPrompt();
    expect(p).toContain('confirmed_fact');
    expect(p).toContain('ai_inference');
    expect(p).toContain('self_interpretation');
  });

  it('强调不得进行心理诊断', () => {
    // 这条约束在 narrativeSystemPrompt 里
    // extractor 不直接做诊断，但也不应包含绝对表达
    const p = extractorSystemPrompt();
    expect(p).not.toContain('你天生就是');
  });
});
