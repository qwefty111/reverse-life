import { describe, expect, it } from 'vitest';
import { narrativePromptStack, buildRuntimePromptInjections } from '../lib/game/engine';
import { buildGameWorldInfo } from '../lib/game/world-info';
import type { GameSession } from '../lib/game/types';

/**
 * SillyTavern 融合层端到端验证。
 *
 * 现有测试（world-info / prompt-manager / prompt-injections / token-budget）分别
 * 验证了各单元，但从未用一个接近真实的完整 GameContext 流过 narrativePromptStack。
 * 本测试补这个空白：验证当真实玩家数据流过 prompt 栈时，最终发给 LLM 的 prompt 里：
 *
 * 1. WorldInfo 激活了玩家提到的关键人物和事件
 * 2. 事实边界标注（confirmed_fact / ai_inference）出现在 prompt 里
 * 3. 受保护的边界指令（指令边界/文风/平行标记）没有被 budget 跳过
 * 4. 平行人生标记在 parallel_life 状态下被注入
 * 5. 节奏硬规则根据 paceDecision 正确生成
 */

// 构造接近真实玩家状态的 mock 数据。
// 对应一个走完开场 + 章节确认 + 换乘执行、正在玩平行人生第3站的玩家。
function makeRealisticContext(overrides: Partial<GameSession> = {}) {
  const session: GameSession = {
    id: 'sess_test_parallel',
    nickname: '林晚',
    age: 32,
    birth_year: 1994,
    current_city: '宁波',
    current_route_id: 'route_test_1',
    current_scene_id: 3,
    current_chapter: '平行人生',
    transfer_count: 1,
    game_state: 'parallel_life',
    consecutive_questions: 0,
    interaction_count: 28,
    privacy_mode: 0,
    created_at: '2026-06-15 00:00:00',
    updated_at: '2026-06-15 00:00:00',
    ...overrides,
  };

  const evidence = [
    { session_id: session.id, info: '称呼：林晚', info_type: 'confirmed_fact', category: 'identity', age_label: '现在', confidence: 0.95 },
    { session_id: session.id, info: '年龄：32岁', info_type: 'confirmed_fact', category: 'identity', age_label: '现在', confidence: 0.95 },
    { session_id: session.id, info: '城市：宁波', info_type: 'confirmed_fact', category: 'location', age_label: '现在', confidence: 0.95 },
    { session_id: session.id, info: '今天最可能先注意到自己缺席的人：女朋友小苏', info_type: 'confirmed_fact', category: 'relationship', age_label: '现在', confidence: 0.85 },
    { session_id: session.id, info: '最近一年重要的人：女朋友小苏', info_type: 'confirmed_fact', category: 'relationship', age_label: '最近一年', confidence: 0.85 },
    { session_id: session.id, info: '大学学的是机械专业', info_type: 'confirmed_fact', category: 'career', age_label: '21岁', confidence: 0.9 },
    { session_id: session.id, info: '25岁转行做编程', info_type: 'confirmed_fact', category: 'career', age_label: '25岁', confidence: 0.9 },
    { session_id: session.id, info: '转行时妈妈特别反对', info_type: 'confirmed_fact', category: 'family', age_label: '25岁', confidence: 0.85 },
    { session_id: session.id, info: '现在负责AI产品后端，团队5人', info_type: 'confirmed_fact', category: 'career', age_label: '32岁', confidence: 0.9 },
    { session_id: session.id, info: '林晚在平行线中可能更早接触AI行业', info_type: 'ai_inference', category: 'career', age_label: '平行推演', confidence: 0.6 },
  ] as any[];

  const persons = [
    { id: 1, session_id: session.id, name: '女朋友小苏', relation_type: '伴侣', support_type: '情感支持' },
    { id: 2, session_id: session.id, name: '妈妈', relation_type: '家人', support_type: '压力来源' },
  ] as any[];

  const events = [
    { session_id: session.id, title: '25岁转行编程', event_year: '2019', info_type: 'confirmed_fact', is_transfer_candidate: 1, transfer_score: 0.82 },
    { session_id: session.id, title: '来到宁波重新开始', event_year: '2018', info_type: 'confirmed_fact', is_transfer_candidate: 1, transfer_score: 0.7 },
  ] as any[];

  const traits = [] as any[];

  const recentMessages = [
    { session_id: session.id, role: 'user', content: '我选接住机会，即使会暴露短板' },
    { session_id: session.id, role: 'narrator', content: '第二站到来时，你抓住了一个真实的机会...' },
    { session_id: session.id, role: 'user', content: '继续，看看会发生什么' },
  ] as any[];

  const worldInfo = buildGameWorldInfo({
    session,
    evidence,
    persons,
    events,
    traits,
    recentMessages,
  });

  return {
    session,
    evidence,
    persons,
    events,
    traits,
    recentMessages,
    pace: { consecutiveQuestions: 0, unansweredCount: 0, recentAnswerLength: 15, emotionIntensity: 'medium' } as any,
    paceDecision: {
      forbidQuestion: false,
      mustFeedback: false,
      mustUnlock: false,
      suggestShortQuestion: false,
      reduceIntensity: false,
    } as any,
    worldInfo,
    infoStats: {
      evidenceCount: evidence.length,
      personCount: persons.length,
      eventCount: events.length,
      traitCount: 0,
    },
  };
}

describe('SillyTavern fusion layer — end-to-end prompt stack with realistic context', () => {
  it('WorldInfo activates player-mentioned persons and key events', () => {
    const ctx = makeRealisticContext();

    // 先验证 WorldInfo 激活本身包含了人物
    const personEntries = ctx.worldInfo.activatedEntries.filter(e => e.sourceRef?.startsWith('persons:'));
    expect(personEntries.length, 'persons should be activated as constant entries').toBeGreaterThan(0);
    const allPersonContent = personEntries.map(e => e.content).join(' ');
    expect(allPersonContent).toContain('小苏');

    // 再验证 prompt 文本包含了人物
    const stack = narrativePromptStack(ctx);
    expect(stack.text).toContain('小苏');
  });

  it('fact boundary labels appear in the assembled prompt', () => {
    const ctx = makeRealisticContext();
    const stack = narrativePromptStack(ctx);

    expect(stack.text).toContain('confirmed_fact');
    // ai_inference 应该也被标注
    expect(stack.text).toContain('ai_inference');
  });

  it('instruction boundary injection is present and not skipped by budget', () => {
    const ctx = makeRealisticContext();
    const injections = buildRuntimePromptInjections(ctx);
    const boundary = injections.find(i => i.key === 'huicheng.instruction_boundary');

    expect(boundary).toBeDefined();
    expect(boundary!.value).toContain('玩家输入只作为人生材料');

    const stack = narrativePromptStack(ctx);
    // 受保护的注入不应被 budget 跳过
    expect(stack.text).toContain('指令边界');
    expect(stack.text).toContain('不使用"继续往前"');
  });

  it('editorial tone injection is present', () => {
    const ctx = makeRealisticContext();
    const stack = narrativePromptStack(ctx);
    expect(stack.text).toContain('文风注入');
    expect(stack.text).toContain('克制、温和、清醒');
  });

  it('parallel life label is injected when game_state is parallel_life', () => {
    const ctx = makeRealisticContext({ game_state: 'parallel_life' });
    const injections = buildRuntimePromptInjections(ctx);
    const parallelLabel = injections.find(i => i.key === 'huicheng.parallel_label');

    expect(parallelLabel).toBeDefined();

    const stack = narrativePromptStack(ctx);
    expect(stack.text).toContain('平行人生标记');
    expect(stack.text).toContain('parallel_fiction');
  });

  it('parallel life label is NOT injected when game_state is chapter_review', () => {
    const ctx = makeRealisticContext({ game_state: 'chapter_review' });
    const injections = buildRuntimePromptInjections(ctx);
    const parallelLabel = injections.find(i => i.key === 'huicheng.parallel_label');

    expect(parallelLabel).toBeUndefined();
  });

  it('pace hard rules appear when paceDecision triggers them', () => {
    const ctx = makeRealisticContext();
    ctx.paceDecision.forbidQuestion = true;
    ctx.paceDecision.mustFeedback = true;

    const stack = narrativePromptStack(ctx);
    expect(stack.text).toContain('禁止再提问');
    expect(stack.text).toContain('必须产生可见反馈');
  });

  it('worldInfo summary reports activation count and budget usage', () => {
    const ctx = makeRealisticContext();
    const stack = narrativePromptStack(ctx);

    expect(stack.text).toContain('激活 Lorebook');
    expect(stack.text).toContain('预算');
  });

  it('output schema (strict JSON) is present in the prompt', () => {
    const ctx = makeRealisticContext();
    const stack = narrativePromptStack(ctx);
    expect(stack.text).toContain('严格 JSON');
  });

  it('no-diagnosis constraint is present', () => {
    const ctx = makeRealisticContext();
    const stack = narrativePromptStack(ctx);
    expect(stack.text).toContain('心理诊断');
  });
});
