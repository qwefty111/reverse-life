import { NextRequest } from 'next/server';
import { getDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';
import { safetyGate } from '@/lib/safety';
import {
  getSession, updateSession, addMessage, addEvidence, upsertPerson,
  addLifeEvent, addTraitSignal, addMemoryCard,
} from '@/lib/game/db';
import {
  narrativeSystemPrompt, extractorSystemPrompt, decidePace, buildGameContext,
} from '@/lib/game/engine';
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
        } catch {
          // JSON 解析失败：降级为纯文本叙事
          narrative = {
            scene_text: raw.slice(0, 500),
            next_action: 'ask',
            input_hint: '继续说...',
            feedback_type: 'scene_response',
          };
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
