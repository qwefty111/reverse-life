import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';
import { extractJson } from '@/lib/prompts';
import {
  getSession, updateSession, listLifeEvents, listScenes, addScene, addMessage, getRoute, listPersons,
  updateSceneChoice,
} from '@/lib/game/db';
import { routeSimulatorPrompt } from '@/lib/game/engine';
import { auditNarrative } from '@/lib/game/auditor';
import { fallbackParallelScene, maybeRandomTrainEvent } from '@/lib/game/content';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_SCENES = 5;
const DIM_DELTAS: Record<string, number> = { up: 1, down: -1, flat: 0 };

/**
 * POST /api/game/sessions/:id/advance-scene
 * 平行人生推进：玩家在当前场景做了选择后，推进到下一站。
 *
 * body: { choice_id: "a", choice_label: "选项文本" }
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const sessionId = params.id;
  const session = await getSession(sessionId);
  if (!session) return NextResponse.json({ error: '存档不存在' }, { status: 404 });

  if (session.game_state !== 'parallel_life') {
    return NextResponse.json({ error: '当前不在平行人生中' }, { status: 400 });
  }
  if (!session.current_route_id) {
    return NextResponse.json({ error: '无当前路线' }, { status: 400 });
  }

  const settings = (await getDb()).getSettings();

  const body = await req.json().catch(() => ({}));
  const choiceId: string = body?.choice_id ?? '';
  const choiceLabel: string = body?.choice_label ?? '';

  // 取当前路线所有场景，确定下一站序号
  const scenes = await listScenes(session.current_route_id);
  const currentOrder = scenes.length;
  const nextOrder = currentOrder + 1;

  // 更新上一场景的选择记录
  if (scenes.length > 0) {
    const last = scenes[scenes.length - 1];
    await updateSceneChoice(last.id, choiceLabel || choiceId);
    // 记录玩家选择到消息流
    await addMessage(sessionId, 'user', `[平行人生选择] ${choiceLabel || choiceId}`,
      'parallel_choice', { route_id: session.current_route_id, scene_order: currentOrder });
  }

  // 已走完 5 站 → 进入收尾
  if (nextOrder > MAX_SCENES) {
    return NextResponse.json({
      finished: true,
      message: '平行人生五站已走完。你可以选择：留在当前线路、返回原线路，或再次换乘。',
      choices: [
        { id: 'stay', label: '留在当前线路' },
        { id: 'return', label: '返回原线路' },
        { id: 'compare', label: '查看人生对照' },
      ],
    });
  }

  // 构建累积状态（从所有已发生场景推导）
  const routeState = buildAccumulatedState(session, scenes);

  // 取原人生上下文
  const events = await listLifeEvents(sessionId);
  const originalContext = events.slice(-8).map(e =>
    `${e.event_year ?? '?'}: ${e.title}`
  ).join('\n');

  // 前序场景摘要（给 LLM 保证连续性）
  const previousScenes = scenes.map(s => ({
    order: s.scene_order,
    text: s.scene_text ?? '',
    chosen: s.chosen_result ?? undefined,
  }));

  // 取本路线的 change_var
  const route = await getRoute(session.current_route_id);
  const changeVar = route?.change_variables
    ? (JSON.parse(route.change_variables).change ?? '未知改变')
    : '未知改变';

  // 生成下一站
  let scene: any = null;
  if (settings) {
    try {
      const raw = await callLLM({
        settings,
        system: routeSimulatorPrompt(changeVar, originalContext, nextOrder, routeState, previousScenes),
        user: `玩家在上一站选择了：${choiceLabel || choiceId}。请推进到第 ${nextOrder} 站。`,
        temperature: 0.85,
      });
      scene = JSON.parse(extractJson(raw));
    } catch {
      scene = null;
    }
  }
  if (!scene) {
    scene = fallbackParallelScene(nextOrder, choiceId);
  }

  // 随机列车插曲：25% 概率在场景前插入意外事件，打破可预测节奏
  const randomEvent = maybeRandomTrainEvent(nextOrder);
  if (randomEvent) {
    scene = { ...scene, scene_text: `${randomEvent}\n\n---\n\n${scene.scene_text}` };
  }

  // ── Consistency Auditor：校验平行人生场景一致性 ──
  const allPersons = await listPersons(sessionId);
  const originalRouteId = (await getRoute(session.current_route_id))?.parent_route_id ?? null;
  const audit = auditNarrative({
    narrativeText: scene.scene_text ?? '',
    persons: allPersons,
    currentRouteId: session.current_route_id!,
    originalRouteId,
    baseAge: session.age,
    sceneNumber: nextOrder,
    stateChanges: scene.state_changes,
  });
  if (!audit.passed) {
    const errors = audit.issues.filter(i => i.severity === 'error');
    if (errors.length > 0) {
      // 重试一次，附带修正指令
      try {
        if (!settings) throw new Error('no llm settings');
        const retryRaw = await callLLM({
            settings,
            system: routeSimulatorPrompt(changeVar, originalContext, nextOrder, routeState, previousScenes)
              + '\n\n# 上一版输出被审计拦截，请修正：\n' + errors.map((e: any) => '- ' + e.message).join('\n'),
            user: `玩家在上一站选择了：${choiceLabel || choiceId}。请推进到第 ${nextOrder} 站（修正上述问题）。`,
            temperature: 0.6,
          });
          const retryScene = JSON.parse(extractJson(retryRaw));
        const reAudit = auditNarrative({
          narrativeText: retryScene.scene_text ?? '',
          persons: allPersons,
          currentRouteId: session.current_route_id!,
          originalRouteId,
          baseAge: session.age,
          sceneNumber: nextOrder,
          stateChanges: retryScene.state_changes,
        });
        if (reAudit.passed || retryScene.scene_text) {
          scene = retryScene;
        }
      } catch {
        // 重试失败，保留原 scene（降级放行）
      }
    }
    if (audit.issues.some(i => i.severity === 'warning')) {
      console.warn('[auditor/parallel] warnings:', audit.issues.filter(i => i.severity === 'warning').map(i => i.message));
    }
  }

  // 保存场景
  const sceneId = await addScene(session.current_route_id, nextOrder,
    `parallel_station_${nextOrder}`, scene.scene_text, scene.choices, scene.state_changes);

  // 更新会话
  await updateSession(sessionId, {
    current_scene_id: sceneId,
  });

  // 记录叙事消息
  await addMessage(sessionId, 'narrator', scene.scene_text, 'parallel_scene', {
    ...scene,
    route_id: session.current_route_id,
    scene_order: nextOrder,
    feedback_type: nextOrder === 3 ? 'butterfly_effect' : 'parallel_scene',
  });

  return NextResponse.json({
    scene: { id: sceneId, scene_order: nextOrder, ...scene },
    is_last_station: nextOrder === MAX_SCENES,
  });
}

/**
 * 从已发生场景构建累积状态。
 * 简化版：默认状态 + 每站 state_changes 累积。
 */
function buildAccumulatedState(session: any, scenes: any[]): any {
  const base = {
    age: session.age,
    city: session.current_city,
    career: '平行人生中',
    skills: [],
    economy: '未知',
    autonomy: 0.5,
    competence: 0.4,
    relatedness: 0.4,
    dimension_scores: { career: 0, relationship: 0, economy: 0, health: 0, self: 0 },
  };

  // 累积每站的 state_changes
  const dimScores = base.dimension_scores as Record<string, number>;
  for (const s of scenes) {
    try {
      const changes: Record<string, string> = s.state_changes ? JSON.parse(s.state_changes) : {};
      for (const [dim, delta] of Object.entries(changes)) {
        if (dim in dimScores && delta in DIM_DELTAS) {
          dimScores[dim] += DIM_DELTAS[delta];
        }
      }
    } catch {}
  }

  return base;
}
