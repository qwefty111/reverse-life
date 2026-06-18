import { NextResponse } from 'next/server';
import {
  composePromptSlots,
  createNarrativePromptSlots,
  defaultNarrativePromptOrder,
} from '@/lib/game/prompt-manager';
import { buildRuntimePromptInjections, promptBudgetSettingsFromEnv } from '@/lib/game/engine';

export const dynamic = 'force-dynamic';

export async function GET() {
  const variables = {
    sessionSummary: '{{sessionSummary}}',
    infoStats: '{{infoStats}}',
    worldInfoSummary: '{{worldInfoSummary}}',
    worldInfoBlock: '{{worldInfoBlock}}',
    dynamicRules: '{{dynamicRules}}',
  };
  const slots = createNarrativePromptSlots(variables);
  const order = defaultNarrativePromptOrder();
  const preview = composePromptSlots(slots, order, variables, {
    injections: buildRuntimePromptInjections({
      session: { game_state: 'current_carriage' },
    } as any),
    trigger: 'current_carriage',
    budget: promptBudgetSettingsFromEnv(),
  });

  return NextResponse.json({
    prompt_manager: {
      id: 'commercial_narrative_prompt_manager',
      version: '2026-06-server-slots',
      source: 'adapted_from_sillytavern_prompt_manager_agpl_3_0',
      purpose: '叙事 prompt 拆分、排序、启停、审计和未来灰度发布。',
    },
    default_order: order,
    slots,
    preview: {
      active_slots: preview.activeSlots.map(slot => slot.identifier),
      disabled_slots: preview.disabledSlots.map(slot => slot.identifier),
      missing_order_entries: preview.missingOrderEntries,
      unlisted_slots: preview.unlistedSlots,
      injections: preview.injections.map(injection => injection.key),
      token_estimate: preview.tokenEstimate,
      budget: preview.budget,
      text: preview.text,
    },
    commercial_notes: [
      '受保护 slot 使用 forbidOverrides 标记，后台不应允许运营人员覆盖核心安全和输出格式约束。',
      'world_info 与 dynamic_rules 的启停由运行时内容决定，默认 order 只表达顺序。',
      '公开发布需保留 SillyTavern AGPL-3.0 来源说明。',
    ],
  });
}
