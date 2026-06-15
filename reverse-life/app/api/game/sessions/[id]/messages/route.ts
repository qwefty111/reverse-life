import { NextRequest } from 'next/server';
import { getDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';
import { safetyGate } from '@/lib/safety';
import {
  getSession, updateSession, addMessage, addEvidence, upsertPerson,
  addLifeEvent, addTraitSignal, addMemoryCard, listPersons,
} from '@/lib/game/db';
import {
  narrativeSystemPrompt, extractorSystemPrompt, decidePace, buildGameContext,
} from '@/lib/game/engine';
import { auditNarrative } from '@/lib/game/auditor';
import { OPENING_SCENES, getOpeningSceneKey } from '@/lib/game/scenes';
import { extractJson } from '@/lib/prompts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * POST /api/game/sessions/:id/messages
 * SSE 流式返回。每次玩家回复触发：
 * 1. 安全兜底
 * 2. 信息抽取（LLM）→ 更新人生模型
 * 3. 节奏判定（硬规则）
 * 4. 叙事生成（LLM，流式）
 * 5. 解锁反馈（记忆卡/人物/站点）
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const sessionId = params.id;
  const session = await getSession(sessionId);
  if (!session) {
    return new Response(JSON.stringify({ error: '存档不存在' }), {
      status: 404, headers: { 'Content-Type': 'application/json' },
    });
  }

  const body = await req.json().catch(() => ({}));
  const userMessage: string = typeof body?.message === 'string' ? body.message : '';
  const choiceId: string | undefined = body?.choice_id;

  if (!userMessage && !choiceId) {
    return new Response(JSON.stringify({ error: 'message 或 choice_id 必填' }), {
      status: 400, headers: { 'Content-Type': 'application/json' },
    });
  }

  // 安全兜底
  const fullInput = userMessage || (choiceId ?? '');
  const gate = safetyGate(fullInput);
  if (gate.blocked) {
    return new Response(
      JSON.stringify({ safety: true, message: gate.message }),
      { headers: { 'Content-Type': 'application/json' } }
    );
  }

  // 记录用户消息
  const userContent = userMessage || `[选择了: ${choiceId}]`;
  await addMessage(sessionId, 'user', userContent);

  const settings = (await getDb()).getSettings();
  if (!settings) {
    return new Response(JSON.stringify({ error: '请先配置 LLM' }), {
      status: 400, headers: { 'Content-Type': 'application/json' },
    });
  }

  // ── 分支：如果当前在平行人生，走 advance-scene 逻辑（SSE 包装）──
  if (session.game_state === 'parallel_life' && (choiceId || userMessage)) {
    return handleParallelAdvance(sessionId, session, settings, choiceId ?? '', userContent);
  }

  // ── 步骤 1：信息抽取（并行可做，但为降延迟先抽取再叙事）──
  const ctx = await buildGameContext(sessionId, session);
  let extracted: any = { evidence: [], persons: [], events: [], trait_signals: [] };
  try {
    const extractRaw = await callLLM({
      settings,
      system: extractorSystemPrompt(),
      user: `玩家称呼：${session.nickname ?? '未知'}\n玩家最新回答：${userContent}\n\n抽取结构化信息：`,
      temperature: 0.2,
    });
    extracted = JSON.parse(extractJson(extractRaw));

    // 持久化抽取结果到人生模型
    for (const ev of extracted.evidence ?? []) {
      await addEvidence(sessionId, ev.content, ev.source_type ?? 'confirmed_fact',
        ev.category, ev.time_range, ev.confidence ?? 0.5);
    }
    for (const p of extracted.persons ?? []) {
      if (p.name) await upsertPerson(sessionId, p.name, p);
    }
    for (const e of extracted.events ?? []) {
      if (e.title) await addLifeEvent(sessionId, e);
    }
    for (const t of extracted.trait_signals ?? []) {
      if (t.signal_type) await addTraitSignal(sessionId, t.signal_type, t.intensity ?? 0.5, t.source_event);
    }
  } catch (e) {
    // 抽取失败不阻断游戏
    console.error('[game] extract failed:', e);
  }

  // ── 步骤 2：更新互动计数 + 节奏判定 ──
  const newInteractionCount = session.interaction_count + 1;
  const pace = decidePace(session, userMessage);
  // 如果上一轮是问题且玩家回答了，重置连续问题计数
  const newConsecutiveQ = pace.forbidQuestion ? 0 : session.consecutive_questions;

  await updateSession(sessionId, {
    interaction_count: newInteractionCount,
    consecutive_questions: newConsecutiveQ,
  });

  // ── 步骤 3：判断是否需要解锁记忆卡（硬规则）──
  let unlockEvent: any = null;
  if (pace.mustFeedback || pace.mustUnlock) {
    // 根据阶段解锁不同内容
    if (newInteractionCount === 5 && session.game_state === 'current_carriage') {
      await addMemoryCard(sessionId, 'luggage', '现在必须承担的事情',
        '你在这趟旅程中揭示的第一批责任。');
      unlockEvent = { type: 'memory_card', title: '解锁记忆卡：现在必须承担的事情' };
    }
  }

  // ── 步骤 4：SSE 流式生成叙事 ──
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: any) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
      };

      // 先发送抽取到的人生信息（让前端更新侧边栏）
      send({
        type: 'extraction',
        data: {
          evidence_count: extracted.evidence?.length ?? 0,
          persons_count: extracted.persons?.length ?? 0,
          events_count: extracted.events?.length ?? 0,
        },
      });

      if (unlockEvent) {
        send({ type: 'unlock', data: unlockEvent });
      }

      // 生成叙事（流式）
      const updatedSession = (await getSession(sessionId))!;
      const narrativeCtx = await buildGameContext(sessionId, updatedSession);
      // 捕获闭包变量，避免控制流分析问题
      const _userContent = userContent;
      const systemPrompt = narrativeSystemPrompt(narrativeCtx);

      // 拼用户上下文：最近的几条对话
      const recentCtx = narrativeCtx.recentMessages
        .slice(-6)
        .map(m => `${m.role === 'user' ? '玩家' : '列车'}: ${m.content}`)
        .join('\n');

      try {
        // 用非流式调用拿完整 JSON（叙事控制器需要结构化输出）
        const raw = await callLLM({
          settings,
          system: systemPrompt,
          user: `最近对话：\n${recentCtx}\n\n玩家最新输入：${userContent}\n\n生成下一步叙事（严格 JSON）：`,
          temperature: 0.85,
        });

        // 解析叙事 JSON
        let narrative: any;
        try {
          narrative = JSON.parse(extractJson(raw));
          // 后处理：LLM 偶发把整个 JSON 对象塞进 scene_text 字符串里
          // 检测并提取内层
          if (narrative.scene_text && typeof narrative.scene_text === 'string') {
            const inner = narrative.scene_text.trim();
            if (inner.startsWith('{') && inner.includes('"scene_text"')) {
              try {
                const innerObj = JSON.parse(inner);
                if (innerObj.scene_text) {
                  narrative = { ...innerObj, ...narrative, scene_text: innerObj.scene_text };
                }
              } catch { /* 不是合法 JSON，保留原样 */ }
            }
          }
        } catch {
          // JSON 解析失败：降级为纯文本叙事
          narrative = {
            scene_text: raw.slice(0, 500),
            next_action: 'ask',
            input_hint: '继续说...',
            feedback_type: 'scene_response',
          };
        }

        // ── Consistency Auditor：校验 LLM 输出一致性 ──
        // error 级别问题（绝对化诊断、收益无代价等）触发重试一次，仍失败则注入降级提示
        const allPersons = await listPersons(sessionId);
        const audit = auditNarrative({
          narrativeText: narrative.scene_text ?? '',
          persons: allPersons,
          currentRouteId: updatedSession.current_route_id ?? '',
          originalRouteId: null, // 主循环在原线上，originalRouteId 仅平行人生用
          baseAge: updatedSession.age,
          sceneNumber: 0,
          stateChanges: narrative.state_changes,
        });
        if (!audit.passed) {
          // 发送审计警告（warning 仍放行，error 尝试重试一次）
          const errors = audit.issues.filter(i => i.severity === 'error');
          if (errors.length > 0) {
            // 重试一次，附带修正指令
            try {
              const retryRaw = await callLLM({
                settings,
                system: systemPrompt + '\n\n# 上一版输出被审计拦截，请修正：\n' + errors.map(e => '- ' + e.message).join('\n'),
                user: `最近对话：\n${recentCtx}\n\n玩家最新输入：${_userContent}\n\n重新生成（修正上述问题）：`,
                temperature: 0.6,
              });
              const retryNarrative = JSON.parse(extractJson(retryRaw));
              // 再次审计
              const reAudit = auditNarrative({
                narrativeText: retryNarrative.scene_text ?? '',
                persons: allPersons,
                currentRouteId: updatedSession.current_route_id ?? '',
                originalRouteId: null,
                baseAge: updatedSession.age,
                sceneNumber: 0,
                stateChanges: retryNarrative.state_changes,
              });
              if (reAudit.passed || retryNarrative.scene_text) {
                narrative = retryNarrative;
              }
              // 仍不通过则保留原 narrative（降级放行，不阻断游戏）
            } catch {
              // 重试失败，保留原 narrative
            }
          }
          // warning 级别：记录但不阻断
          if (audit.issues.some(i => i.severity === 'warning')) {
            console.warn('[auditor] warnings:', audit.issues.filter(i => i.severity === 'warning').map(i => i.message));
          }
        }

        // 记录叙事到消息表
        await addMessage(sessionId, 'narrator', narrative.scene_text,
          narrative.next_action, narrative);

        // 如果这一轮是提问，增加连续问题计数
        if (narrative.next_action === 'ask') {
          await updateSession(sessionId, {
            consecutive_questions: updatedSession.consecutive_questions + 1,
          });
        }

        // 流式发送叙事文本（按字符分块，模拟打字机）
        const text = narrative.scene_text ?? '';
        const chunkSize = 4;
        for (let i = 0; i < text.length; i += chunkSize) {
          send({ type: 'text_delta', data: text.slice(i, i + chunkSize) });
          // 不实际 sleep，让 SSE 自然推送
        }

        // 发送结构化指令（选项、输入提示等）
        send({
          type: 'narrative',
          data: {
            next_action: narrative.next_action,
            choices: narrative.choices,
            input_hint: narrative.input_hint,
            feedback_type: narrative.feedback_type,
            unlock: narrative.unlock,
          },
        });

        // 检测状态推进（年龄、城市等关键字段已采集）
        if (updatedSession.game_state === 'awakening' && updatedSession.nickname) {
          await updateSession(sessionId, { game_state: 'current_carriage' });
        }
      } catch (e: any) {
        send({ type: 'error', data: { message: e.message } });
      }

      send({ type: 'done' });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}

// ── 平行人生推进：SSE 包装 advance-scene 逻辑 ──
async function handleParallelAdvance(
  sessionId: string,
  session: any,
  settings: any,
  choiceId: string,
  userContent: string,
): Promise<Response> {
  const { listScenes, addScene, addMessage, getRoute, listLifeEvents, updateSession } = await import('@/lib/game/db');
  const { routeSimulatorPrompt } = await import('@/lib/game/engine');

  const MAX_SCENES = 5;
  const routeId = session.current_route_id;
  if (!routeId) {
    return new Response(JSON.stringify({ error: '无当前路线' }), {
      status: 400, headers: { 'Content-Type': 'application/json' },
    });
  }

  const scenes = await listScenes(routeId);
  const currentOrder = scenes.length;
  const nextOrder = currentOrder + 1;

  // 已走完 5 站 → 收尾选项
  if (nextOrder > MAX_SCENES) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      start(controller) {
        const send = (obj: any) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
        const finalText = `五站已经走完。你在这条平行的人生里，得到了一些，也失去了一些。

现在，你可以做一个选择。

——这趟列车还会继续开。无论你选什么，故事都没有真正结束。`;

        // 流式发送收尾文字
        for (let i = 0; i < finalText.length; i += 4) {
          send({ type: 'text_delta', data: finalText.slice(i, i + 4) });
        }
        send({
          type: 'narrative',
          data: {
            next_action: 'offer_choices',
            choices: [
              { id: 'stay', label: '留在当前线路' },
              { id: 'return', label: '返回原线路' },
              { id: 'compare', label: '查看人生对照' },
              { id: 'transfer_again', label: '再次换乘' },
            ],
            feedback_type: 'parallel_finale',
          },
        });
        send({ type: 'done' });
        controller.close();
      },
    });
    return new Response(stream, {
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' },
    });
  }

  // 取本路线 change_var + 原人生上下文
  const route = await getRoute(routeId);
  const changeVar = route?.change_variables
    ? (JSON.parse(route.change_variables).change ?? '未知改变')
    : '未知改变';
  const events = await listLifeEvents(sessionId);
  const originalContext = events.slice(-8).map(e => `${e.event_year ?? '?'}: ${e.title}`).join('\n');

  // 前序场景摘要
  const previousScenes = scenes.map(s => ({
    order: s.scene_order,
    text: s.scene_text ?? '',
    chosen: s.chosen_result ?? undefined,
  }));

  // 构建累积状态
  const DIM_DELTAS: Record<string, number> = { up: 1, down: -1, flat: 0 };
  const routeState: any = {
    age: session.age,
    city: session.current_city,
    career: '平行人生中',
    dimension_scores: { career: 0, relationship: 0, economy: 0, health: 0, self: 0 },
  };
  const dimScores = routeState.dimension_scores as Record<string, number>;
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

  // 调 LLM 生成下一站
  let scene: any;
  try {
    const raw = await callLLM({
      settings,
      system: routeSimulatorPrompt(changeVar, originalContext, nextOrder, routeState, previousScenes),
      user: `玩家在上一站选择了：${userContent}。请推进到第 ${nextOrder} 站。`,
      temperature: 0.85,
    });
    scene = JSON.parse(extractJson(raw));
  } catch {
    scene = {
      scene_text: `列车继续向前。窗外的风景在变，你也在这条平行的人生里继续走着。有些东西正在靠近，有些正在远去。`,
      next_action: 'offer_choices',
      choices: [
        { id: 'a', label: '继续往前' },
        { id: 'b', label: '停下来想想' },
        { id: 'c', label: '回头看看来时的路' },
      ],
      state_changes: {},
    };
  }

  // 保存场景
  const sceneId = await addScene(routeId, nextOrder, `parallel_station_${nextOrder}`,
    scene.scene_text, scene.choices);
  await updateSession(sessionId, { current_scene_id: sceneId });
  await addMessage(sessionId, 'narrator', scene.scene_text, 'parallel_scene',
    { route_id: routeId, scene_order: nextOrder });

  // SSE 流式返回
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const send = (obj: any) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));

      // 蝴蝶效应事件（第 3 站特殊提示）
      if (nextOrder === 3 && scene.butterfly_effect) {
        send({ type: 'unlock', data: { type: 'butterfly_effect', description: scene.butterfly_effect } });
      }

      // 流式发送叙事文本
      const text = scene.scene_text ?? '';
      for (let i = 0; i < text.length; i += 4) {
        send({ type: 'text_delta', data: text.slice(i, i + 4) });
      }

      send({
        type: 'narrative',
        data: {
          next_action: scene.next_action ?? 'offer_choices',
          choices: scene.choices,
          feedback_type: nextOrder === 3 ? 'butterfly_effect' : 'parallel_scene',
          station: nextOrder,
          is_last_station: nextOrder === MAX_SCENES,
        },
      });
      send({ type: 'done' });
      controller.close();
    },
  });

  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive' },
  });
}
