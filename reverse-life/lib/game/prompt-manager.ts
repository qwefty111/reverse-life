/**
 * Server-side PromptManager for 《回程》.
 *
 * Adapted from SillyTavern's AGPL-3.0 PromptManager model:
 * prompt identifiers, enabled flags, prompt order, protected system prompts,
 * and injection-style slots. This version is intentionally server-side and
 * deterministic so commercial content reviews can audit the exact prompt stack.
 */

import {
  estimateTokens,
  fitSegmentsToBudget,
  type TokenBudgetReport,
  type TokenBudgetSettings,
} from '../token-budget';
import {
  EXTENSION_PROMPT_TYPES,
  promptRoleName,
  type PromptInjection,
} from './prompt-injections';

export type PromptSlotRole = 'system' | 'user' | 'assistant';
export type PromptSlotSource = 'core' | 'content' | 'world_info' | 'safety' | 'runtime' | 'extension';

export interface PromptSlot {
  identifier: string;
  name: string;
  role: PromptSlotRole;
  content: string;
  enabled: boolean;
  order: number;
  source: PromptSlotSource;
  systemPrompt?: boolean;
  forbidOverrides?: boolean;
  injectionTrigger?: string[];
  injectionPosition?: number;
  injectionDepth?: number;
  injectionOrder?: number;
}

export interface PromptOrderEntry {
  identifier: string;
  enabled?: boolean;
  order?: number;
}

export interface PromptStackResult {
  text: string;
  activeSlots: PromptSlot[];
  disabledSlots: PromptSlot[];
  missingOrderEntries: string[];
  unlistedSlots: string[];
  injections: PromptInjection[];
  tokenEstimate: number;
  budget?: TokenBudgetReport;
}

export interface NarrativePromptSlotInput {
  sessionSummary: string;
  infoStats: string;
  worldInfoSummary: string;
  worldInfoBlock: string;
  dynamicRules: string;
}

export interface ComposePromptOptions {
  injections?: PromptInjection[];
  trigger?: string;
  budget?: TokenBudgetSettings;
}

export function composePromptSlots(
  slots: PromptSlot[],
  order: PromptOrderEntry[] = [],
  variables: Record<string, string | number | null | undefined> = {},
  options: ComposePromptOptions = {},
): PromptStackResult {
  const activeInjections = (options.injections ?? [])
    .filter(injection => injection.position !== EXTENSION_PROMPT_TYPES.NONE)
    .filter(injection => !options.trigger || !injection.trigger?.length || injection.trigger.includes(options.trigger));
  const injectionSlots = activeInjections.map(promptInjectionToSlot);
  const allSlots = [...slots, ...injectionSlots];

  const slotMap = new Map(allSlots.map(slot => [slot.identifier, slot]));
  const orderedIdentifiers = order.length > 0
    ? order.map(entry => entry.identifier)
    : allSlots.map(slot => slot.identifier);
  const missingOrderEntries = orderedIdentifiers.filter(identifier => !slotMap.has(identifier));
  const unlistedSlots = order.length > 0
    ? allSlots.map(slot => slot.identifier).filter(identifier => !orderedIdentifiers.includes(identifier))
    : [];
  const orderOverrides = new Map(order.map((entry, index) => [entry.identifier, { ...entry, index }]));

  const merged = allSlots.map((slot, slotIndex) => {
    const override = orderOverrides.get(slot.identifier);
    const sequenceOrder = override?.index ?? orderedIdentifiers.length + slotIndex;
    return {
      slot: {
        ...slot,
        enabled: override?.enabled ?? slot.enabled,
        order: override?.order ?? (override ? override.index : slot.order),
      },
      sequenceOrder,
    };
  });

  const activeSlots = merged
    .filter(entry => entry.slot.enabled && entry.slot.content.trim().length > 0)
    .sort((a, b) =>
      a.slot.order - b.slot.order
      || a.sequenceOrder - b.sequenceOrder
      || a.slot.identifier.localeCompare(b.slot.identifier)
    )
    .map(entry => entry.slot);
  const disabledSlots = merged
    .filter(entry => !entry.slot.enabled || entry.slot.content.trim().length === 0)
    .map(entry => entry.slot);
  const renderedSegments = activeSlots.map(slot => ({
    id: slot.identifier,
    text: renderSlot(slot, variables),
    protected: Boolean(slot.forbidOverrides || (slot.systemPrompt && slot.source !== 'world_info' && slot.source !== 'extension')),
    optional: slot.source === 'world_info' || slot.source === 'extension' || slot.source === 'runtime',
  })).filter(segment => segment.text.length > 0);
  const text = renderedSegments.map(segment => segment.text).join('\n\n');

  if (options.budget) {
    const fitted = fitSegmentsToBudget(renderedSegments, options.budget);
    return {
      text: fitted.text,
      activeSlots: activeSlots.filter(slot => fitted.report.includedSegments.includes(slot.identifier)),
      disabledSlots: [
        ...disabledSlots,
        ...activeSlots.filter(slot => fitted.report.skippedSegments.includes(slot.identifier)),
      ],
      missingOrderEntries,
      unlistedSlots,
      injections: activeInjections,
      tokenEstimate: fitted.report.usedTokens,
      budget: fitted.report,
    };
  }

  return {
    text,
    activeSlots,
    disabledSlots,
    missingOrderEntries,
    unlistedSlots,
    injections: activeInjections,
    tokenEstimate: estimateTokens(text),
  };
}

export function createNarrativePromptSlots(input: NarrativePromptSlotInput): PromptSlot[] {
  return [
    {
      identifier: 'narrative.identity',
      name: 'Narrative Controller Identity',
      role: 'system',
      source: 'core',
      systemPrompt: true,
      forbidOverrides: true,
      enabled: true,
      order: 10,
      content: `你是《回程》列车的叙事控制器。玩家在一列穿越自己人生的列车上，逐步回顾真实人生。`,
    },
    {
      identifier: 'narrative.duties',
      name: 'Narrative Duties',
      role: 'system',
      source: 'content',
      systemPrompt: true,
      forbidOverrides: true,
      enabled: true,
      order: 20,
      content: `# 你的双重职责
1. 推进剧情：每条回复都要让故事往前走一步，不是机械记录。
2. 隐性采集：通过自然对话获取玩家的人生信息，不让玩家感觉在填问卷。`,
    },
    {
      identifier: 'narrative.session',
      name: 'Session State',
      role: 'system',
      source: 'runtime',
      systemPrompt: true,
      enabled: true,
      order: 30,
      content: `# 当前游戏状态
{{sessionSummary}}
{{infoStats}}`,
    },
    {
      identifier: 'narrative.world_info',
      name: 'Activated WorldInfo',
      role: 'system',
      source: 'world_info',
      systemPrompt: true,
      enabled: input.worldInfoBlock.trim().length > 0,
      order: 40,
      content: `# 当前激活的人生 Lorebook（WorldInfo）
{{worldInfoSummary}}

{{worldInfoBlock}}`,
    },
    {
      identifier: 'narrative.constraints',
      name: 'Commercial Narrative Constraints',
      role: 'system',
      source: 'safety',
      systemPrompt: true,
      forbidOverrides: true,
      enabled: true,
      order: 50,
      content: `# 叙事约束（部分为代码硬规则，不可违反）
- 连续纯提问不超过 3 次。
- 每次回复必须同时推进剧情、隐性更新人生模型、制造下一步悬念。
- 不得出现"已记录""请继续填写"等机械反馈。
- 真实事实（confirmed_fact）与 AI 推断（ai_inference）必须严格区分，推断用"系统暂时认为……"等措辞。
- 不得进行心理诊断，不用"你天生就是""你一定是"等绝对表达。
- 用户可以随时说"这不准确"，你要修正并道歉。
- 平行人生场景必须标注为虚构推演。`,
    },
    {
      identifier: 'narrative.dynamic_rules',
      name: 'Runtime Pace Rules',
      role: 'system',
      source: 'runtime',
      systemPrompt: true,
      enabled: input.dynamicRules.trim().length > 0,
      order: 60,
      content: `# 本回合特殊约束
{{dynamicRules}}`,
    },
    {
      identifier: 'narrative.output_schema',
      name: 'Narrative JSON Output Schema',
      role: 'system',
      source: 'core',
      systemPrompt: true,
      forbidOverrides: true,
      enabled: true,
      order: 90,
      content: `# 输出格式（严格 JSON）
{
  "scene_text": "叙事文字，第二人称，有画面感，80-200 字",
  "next_action": "narrate | ask | offer_choices | transition | unlock | summarize",
  "choices": [{"id":"a","label":"选项A"}, ...],
  "input_hint": "提示文字",
  "feedback_type": "new_station|route_change|memory_card|person_appears|scene_response|new_choice",
  "unlock": {"type":"memory_card|person|station", "data":{...}}
}
只输出 JSON，不要任何解释或 markdown 代码块标记。`,
    },
  ];
}

export function defaultNarrativePromptOrder(): PromptOrderEntry[] {
  return createNarrativePromptSlots({
    sessionSummary: '',
    infoStats: '',
    worldInfoSummary: '',
    worldInfoBlock: '',
    dynamicRules: '',
  }).map(slot => ({
    identifier: slot.identifier,
    order: slot.order,
  }));
}

function renderSlot(slot: PromptSlot, variables: Record<string, string | number | null | undefined>): string {
  const rendered = slot.content.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key: string) => {
    const value = variables[key];
    return value == null ? '' : String(value);
  });
  return rendered.trim();
}

function promptInjectionToSlot(injection: PromptInjection): PromptSlot {
  return {
    identifier: `injection.${injection.key}`,
    name: `Extension Prompt: ${injection.key}`,
    role: promptRoleName(injection.role),
    content: injection.value,
    enabled: injection.value.trim().length > 0,
    order: injection.order ?? injectionOrder(injection),
    source: 'extension',
    systemPrompt: injection.role === 0,
    injectionTrigger: injection.trigger,
    injectionPosition: injection.position,
    injectionDepth: injection.depth,
    injectionOrder: injection.order,
  };
}

function injectionOrder(injection: PromptInjection): number {
  if (injection.position === EXTENSION_PROMPT_TYPES.BEFORE_PROMPT) return 5 + injection.depth;
  if (injection.position === EXTENSION_PROMPT_TYPES.IN_CHAT) return 70 + injection.depth;
  return 65 + injection.depth;
}
