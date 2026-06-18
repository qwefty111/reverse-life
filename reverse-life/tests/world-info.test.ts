import { describe, expect, it } from 'vitest';
import {
  WORLD_INFO_LOGIC,
  activateWorldInfo,
  buildGameWorldInfo,
  buildWorldInfoEntriesFromGameContext,
  type WorldInfoEntry,
} from '../lib/game/world-info';
import type { ChatMessage, EvidenceItem, GameSession, LifeEvent, Person, TraitSignal } from '../lib/game/types';

describe('world-info — SillyTavern-style Lorebook activation', () => {
  it('activates constant entries and keyword-matched entries', () => {
    const entries: WorldInfoEntry[] = [
      {
        id: 'profile',
        title: 'profile',
        content: '[confirmed_fact] 玩家在杭州。',
        keys: [],
        constant: true,
        sourceType: 'confirmed_fact',
      },
      {
        id: 'teacher',
        title: 'teacher',
        content: '[confirmed_fact] 玩家是语文老师。',
        keys: ['老师'],
        sourceType: 'confirmed_fact',
      },
    ];

    const result = activateWorldInfo(['user: 我现在在学校做语文老师'], entries);

    expect(result.activatedEntries.map(entry => entry.id)).toEqual(['profile', 'teacher']);
    expect(result.before).toContain('玩家在杭州');
    expect(result.before).toContain('语文老师');
  });

  it('supports secondary-key logic like WorldInfo selective matching', () => {
    const entries: WorldInfoEntry[] = [
      {
        id: 'transfer',
        title: 'transfer',
        content: '考编与杭州机会共同构成换乘站。',
        keys: ['考编'],
        secondaryKeys: ['杭州'],
        selectiveLogic: WORLD_INFO_LOGIC.AND_ANY,
        sourceType: 'confirmed_fact',
      },
    ];

    expect(activateWorldInfo(['user: 我决定考编'], entries).activatedEntries).toHaveLength(0);
    expect(activateWorldInfo(['user: 我在杭州一边代课一边考编'], entries).activatedEntries).toHaveLength(1);
  });

  it('recursively activates entries from activated content', () => {
    const entries: WorldInfoEntry[] = [
      {
        id: 'a',
        title: 'A',
        content: '这条路牵涉到外婆照顾。',
        keys: ['妈妈'],
        sourceType: 'confirmed_fact',
      },
      {
        id: 'b',
        title: 'B',
        content: '外婆照顾责任必须温和处理。',
        keys: ['外婆照顾'],
        sourceType: 'confirmed_fact',
      },
    ];

    const result = activateWorldInfo(['user: 我妈妈希望我稳定一点'], entries, {
      scanDepth: 4,
      budgetChars: 800,
      recursive: true,
      maxRecursionSteps: 2,
      minActivations: 2,
      caseSensitive: false,
      matchWholeWords: false,
    });

    expect(result.activatedEntries.map(entry => entry.id)).toEqual(['a', 'b']);
  });

  it('keeps context within budget and reports skipped entries', () => {
    const entries: WorldInfoEntry[] = [
      { id: 'a', title: 'A', content: '短内容', keys: ['现金流'], sourceType: 'confirmed_fact' },
      { id: 'b', title: 'B', content: '这是一段很长很长的现金流说明'.repeat(20), keys: ['现金流'], sourceType: 'confirmed_fact' },
    ];

    const result = activateWorldInfo(['user: 我担心现金流'], entries, {
      scanDepth: 4,
      budgetChars: 40,
      recursive: false,
      maxRecursionSteps: 0,
      minActivations: 0,
      caseSensitive: false,
      matchWholeWords: false,
    });

    expect(result.activatedEntries.map(entry => entry.id)).toEqual(['a']);
    expect(result.skippedByBudget).toEqual(['b']);
  });

  it('builds game Lorebook entries with explicit fact boundaries', () => {
    const input = makeInput();
    const entries = buildWorldInfoEntriesFromGameContext(input);
    const result = buildGameWorldInfo(input, { budgetChars: 1200 });

    expect(entries.some(entry => entry.content.includes('parallel_fiction'))).toBe(true);
    expect(result.before + result.after).toContain('[confirmed_fact');
    expect(result.before + result.after).toContain('学校');
    expect(result.before + result.after).not.toContain('AI 产品');
  });
});

function makeInput() {
  const session: GameSession = {
    id: 'sess_test',
    nickname: '沈青',
    age: 29,
    birth_year: 1997,
    current_city: '杭州',
    current_route_id: null,
    current_scene_id: null,
    current_chapter: null,
    transfer_count: 0,
    game_state: 'past_route',
    consecutive_questions: 0,
    interaction_count: 12,
    privacy_mode: 0,
    created_at: now(),
    updated_at: now(),
  };
  const evidence: EvidenceItem[] = [{
    id: 1,
    session_id: session.id,
    content: '现在在一所学校做语文老师，也继续照顾家里',
    source_type: 'confirmed_fact',
    category: 'career',
    time_range: '现在',
    confidence: 0.9,
    confirmation_status: 'unconfirmed',
    sensitive_level: 0,
    created_at: now(),
  }];
  const persons: Person[] = [{
    id: 1,
    session_id: session.id,
    name: '妈妈',
    relation_type: '家人',
    met_stage: null,
    current_status: null,
    support_type: '希望我稳定',
    pressure_type: '照顾外婆',
    decision_influence: 1,
    route_dependent: 0,
  }];
  const events: LifeEvent[] = [{
    id: 1,
    session_id: session.id,
    title: '从培训机构走向学校老师与考编',
    event_year: 2021,
    location: '杭州',
    related_persons: '妈妈',
    direct_result: '一边代课一边准备考试',
    long_term_impact: '教学、稳定和家庭照顾被绑在一起',
    info_type: 'confirmed_fact',
    confidence: 0.8,
    is_transfer_candidate: 1,
    transfer_score: 0.82,
  }];
  const traits: TraitSignal[] = [];
  const recentMessages: ChatMessage[] = [
    { id: 1, session_id: session.id, role: 'user', content: '我在杭州一边代课一边考编', scene_type: null, metadata: null, created_at: now() },
    { id: 2, session_id: session.id, role: 'user', content: '现在在学校做语文老师，也继续照顾家里', scene_type: null, metadata: null, created_at: now() },
  ];
  return { session, evidence, persons, events, traits, recentMessages };
}

function now() {
  return '2026-06-15T00:00:00.000Z';
}
