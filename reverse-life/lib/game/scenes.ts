import type { GameState, NarrativeAction } from './types';
import { OPENING_SCENE_NODE_IDS, getOpeningNarrative } from './content';

/**
 * 开场剧本适配层。
 *
 * 商业化内容不再散落在这里硬编码；真实文案、节点目的、采集目标、
 * 情绪设计、跳过方案和兜底策略统一维护在 content.ts。
 */
export const OPENING_SCENES: Record<string, NarrativeAction> = Object.fromEntries(
  Object.keys(OPENING_SCENE_NODE_IDS).map(sceneKey => [sceneKey, getOpeningNarrative(sceneKey)])
);

/**
 * 状态转移：根据当前状态 + 用户输入，决定下一状态。
 * 这是确定性状态机，LLM 只负责生成具体叙事。
 */
export function nextGameState(
  current: GameState,
  userChoice?: string,
  sessionInfo?: { nickname?: string | null; age?: number | null; city?: string | null }
): GameState | null {
  void sessionInfo;

  switch (current) {
    case 'awakening':
      return 'current_carriage';
    case 'current_carriage':
      return null;
    case 'past_route':
      return null;
    case 'chapter_review':
      return userChoice === 'confirm' ? 'transfer_select' : null;
    case 'transfer_select':
      return userChoice ? 'transfer_invest' : null;
    case 'transfer_invest':
      return userChoice === 'confirm_transfer' ? 'parallel_life' : null;
    case 'parallel_life':
      return null;
    default:
      return null;
  }
}

/**
 * 根据游戏状态返回开场场景的 key。
 */
export function getOpeningSceneKey(state: GameState, step: number): string {
  const seq: Record<string, string[]> = {
    awakening: ['awakening'],
    current_carriage: [
      'nickname_set', 'age_set', 'city_set', 'who_notices',
      'why_they_look', 'luggage', 'important_person', 'person_relation', 'stage1_end',
    ],
  };
  const arr = seq[state] ?? [];
  return arr[step] ?? arr[arr.length - 1] ?? 'awakening';
}
