import { describe, expect, it } from 'vitest';
import { narrativePromptStack, narrativeSystemPrompt } from '../lib/game/engine';
import {
  composePromptSlots,
  createNarrativePromptSlots,
  defaultNarrativePromptOrder,
  type PromptSlot,
} from '../lib/game/prompt-manager';
import { EXTENSION_PROMPT_ROLES, EXTENSION_PROMPT_TYPES } from '../lib/game/prompt-injections';
import type { GameSession } from '../lib/game/types';

const baseSlot = (identifier: string, order: number, content = identifier): PromptSlot => ({
  identifier,
  name: identifier,
  role: 'system',
  source: 'core',
  content,
  enabled: true,
  order,
});

function mockSession(overrides: Partial<GameSession> = {}): GameSession {
  return {
    id: 'sess_prompt',
    nickname: '测试',
    age: 30,
    birth_year: 1995,
    current_city: '杭州',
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

function mockNarrativeContext(overrides: Record<string, unknown> = {}) {
  const session = mockSession(overrides.session as Partial<GameSession>);
  return {
    session,
    evidence: [],
    persons: [],
    events: [],
    traits: [],
    recentMessages: [],
    pace: {
      consecutiveQuestions: session.consecutive_questions,
      interactionsSinceFeedback: session.interaction_count % 4,
      interactionsSinceUnlock: session.interaction_count % 10,
      totalInteractions: session.interaction_count,
    },
    paceDecision: {
      mustFeedback: false,
      mustUnlock: false,
      forbidQuestion: session.consecutive_questions >= 3,
      suggestShortQuestion: false,
      reduceIntensity: false,
      ...(overrides.paceDecision as object | undefined),
    },
    worldInfo: {
      before: '[confirmed_fact/session] 玩家在杭州。',
      after: '[ai_inference/trait] 可能重视稳定，但不得写成诊断。',
      atDepth: [],
      activatedEntries: [{ id: 'session.profile' }],
      skippedByBudget: [],
      budgetUsed: 42,
      budgetLimit: 1800,
      ...(overrides.worldInfo as object | undefined),
    },
    infoStats: {
      evidenceCount: 1,
      personCount: 0,
      eventCount: 0,
      traitCount: 1,
      ...(overrides.infoStats as object | undefined),
    },
  };
}

describe('composePromptSlots — SillyTavern-style prompt order', () => {
  it('uses prompt order sequence when entries do not provide explicit order numbers', () => {
    const result = composePromptSlots(
      [baseSlot('a', 10), baseSlot('b', 20), baseSlot('c', 30)],
      [{ identifier: 'c' }, { identifier: 'a' }],
    );

    expect(result.activeSlots.map(slot => slot.identifier).slice(0, 2)).toEqual(['c', 'a']);
    expect(result.unlistedSlots).toEqual(['b']);
  });

  it('can disable a slot through prompt order without mutating the source slot', () => {
    const slots = [baseSlot('identity', 10), baseSlot('world_info', 20)];
    const result = composePromptSlots(slots, [
      { identifier: 'identity' },
      { identifier: 'world_info', enabled: false },
    ]);

    expect(result.text).toContain('identity');
    expect(result.text).not.toContain('world_info');
    expect(result.disabledSlots.map(slot => slot.identifier)).toContain('world_info');
    expect(slots[1].enabled).toBe(true);
  });

  it('renders variables and reports order entries whose prompts are missing', () => {
    const result = composePromptSlots(
      [baseSlot('hello', 10, '你好，{{name}}')],
      [{ identifier: 'hello' }, { identifier: 'missing.prompt' }],
      { name: '乘客' },
    );

    expect(result.text).toContain('你好，乘客');
    expect(result.missingOrderEntries).toEqual(['missing.prompt']);
  });

  it('adds SillyTavern-style extension prompt injections to the stack', () => {
    const result = composePromptSlots(
      [baseSlot('identity', 10, '身份规则')],
      [{ identifier: 'identity' }],
      {},
      {
        injections: [{
          key: 'huicheng.author_note',
          value: '本回合保持克制，不煽情。',
          position: EXTENSION_PROMPT_TYPES.IN_PROMPT,
          depth: 0,
          scan: false,
          role: EXTENSION_PROMPT_ROLES.SYSTEM,
        }],
      },
    );

    expect(result.text).toContain('身份规则');
    expect(result.text).toContain('本回合保持克制');
    expect(result.injections.map(injection => injection.key)).toEqual(['huicheng.author_note']);
    expect(result.unlistedSlots).toContain('injection.huicheng.author_note');
  });

  it('reports token budget and skips optional context without dropping protected rules', () => {
    const result = composePromptSlots(
      [
        { ...baseSlot('core', 10, '核心规则必须保留'), systemPrompt: true, forbidOverrides: true },
        { ...baseSlot('world', 20, '很长的人生 Lorebook'.repeat(300)), source: 'world_info' },
      ],
      [{ identifier: 'core' }, { identifier: 'world' }],
      {},
      {
        budget: {
          maxTokens: 100,
          reservedOutputTokens: 30,
          strategy: 'skip_optional',
        },
      },
    );

    expect(result.text).toContain('核心规则必须保留');
    expect(result.text).not.toContain('很长的人生 Lorebook'.repeat(20));
    expect(result.budget?.skippedSegments).toContain('world');
    expect(result.activeSlots.map(slot => slot.identifier)).toContain('core');
  });
});

describe('createNarrativePromptSlots — commercial narrative stack', () => {
  it('keeps runtime-only slots disabled until their content is present', () => {
    const empty = createNarrativePromptSlots({
      sessionSummary: '',
      infoStats: '',
      worldInfoSummary: '',
      worldInfoBlock: '',
      dynamicRules: '',
    });
    expect(empty.find(slot => slot.identifier === 'narrative.world_info')?.enabled).toBe(false);
    expect(empty.find(slot => slot.identifier === 'narrative.dynamic_rules')?.enabled).toBe(false);

    const active = createNarrativePromptSlots({
      sessionSummary: '',
      infoStats: '',
      worldInfoSummary: '1 条',
      worldInfoBlock: '[confirmed_fact] 已激活',
      dynamicRules: '禁止再提问',
    });
    expect(active.find(slot => slot.identifier === 'narrative.world_info')?.enabled).toBe(true);
    expect(active.find(slot => slot.identifier === 'narrative.dynamic_rules')?.enabled).toBe(true);
  });

  it('default order does not override runtime enabled state', () => {
    const ctx = mockNarrativeContext();
    const stack = narrativePromptStack(ctx as any, defaultNarrativePromptOrder());

    expect(stack.text).toContain('当前激活的人生 Lorebook');
    expect(stack.text).toContain('[confirmed_fact/session]');
    expect(stack.activeSlots.map(slot => slot.identifier)).toContain('narrative.world_info');
  });

  it('narrative system prompt preserves commercial safety constraints', () => {
    const prompt = narrativeSystemPrompt(mockNarrativeContext({
      session: { consecutive_questions: 3 },
      paceDecision: { forbidQuestion: true },
    }) as any);

    expect(prompt).toContain('confirmed_fact');
    expect(prompt).toContain('ai_inference');
    expect(prompt).toContain('不得进行心理诊断');
    expect(prompt).toContain('输出格式（严格 JSON）');
    expect(prompt).toContain('这一回合禁止再提问');
    expect(prompt).toContain('平行人生场景必须标注为虚构推演');
  });
});
