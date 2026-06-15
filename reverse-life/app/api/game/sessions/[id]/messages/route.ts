import { NextRequest } from 'next/server';
import { getDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';
import { redactSensitiveText, safetyGate } from '@/lib/safety';
import {
  getSession, updateSession, addMessage, addEvidence, upsertPerson,
  addLifeEvent, addTraitSignal, addMemoryCard, listPersons, upsertLifeStage,
  upsertDecisionNode, listLifeStages, createRoute,
} from '@/lib/game/db';
import {
  narrativeSystemPrompt, extractorSystemPrompt, decidePace, buildGameContext,
} from '@/lib/game/engine';
import { auditNarrative } from '@/lib/game/auditor';
import { OPENING_SCENES, getOpeningSceneKey } from '@/lib/game/scenes';
import { fallbackParallelScene, getNarrativeAction, CARRIAGE_OBJECT_SCENES } from '@/lib/game/content';
import { extractPersonName, extractCoreName } from '@/lib/game/person-names';
import { extractJson } from '@/lib/prompts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const NARRATIVE_LLM_TIMEOUT_MS = readPositiveIntEnv('LLM_NARRATIVE_TIMEOUT_MS', 15_000);
const NARRATIVE_LLM_MAX_TOKENS = readPositiveIntEnv('LLM_NARRATIVE_MAX_TOKENS', 700);
const EXTRACT_LLM_TIMEOUT_MS = readPositiveIntEnv('LLM_EXTRACT_TIMEOUT_MS', 8_000);
const EXTRACT_LLM_MAX_TOKENS = readPositiveIntEnv('LLM_EXTRACT_MAX_TOKENS', 450);
const REPAIR_LLM_TIMEOUT_MS = readPositiveIntEnv('LLM_REPAIR_TIMEOUT_MS', 8_000);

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
  const rawUserMessage: string = typeof body?.message === 'string' ? body.message : '';
  const choiceId: string | undefined = body?.choice_id;

  if (!rawUserMessage && !choiceId) {
    return new Response(JSON.stringify({ error: 'message 或 choice_id 必填' }), {
      status: 400, headers: { 'Content-Type': 'application/json' },
    });
  }

  // 安全兜底
  const fullInput = rawUserMessage || (choiceId ?? '');
  const gate = safetyGate(fullInput);
  if (gate.blocked) {
    const message = gate.message ?? '列车先停在安全站台。请先联系可信任的人或专业支持。';
    return streamNarrative(message, {
      next_action: 'ask',
      choices: [],
      input_hint: gate.reason === 'self_harm'
        ? '这里可以先停下，不必继续回答。请优先联系身边的人或专业支持。'
        : '换一种说法：讲一段真实经历、一个当时的选择，或你想校准的一章。',
      feedback_type: gate.reason === 'self_harm' ? 'safety_stop' : 'policy_boundary',
      safety: gate.reason === 'self_harm',
      boundary: gate.reason === 'policy_boundary',
      boundary_categories: gate.categories ?? [],
    });
  }

  const sanitized = redactSensitiveText(rawUserMessage);
  const userMessage = sanitized.text;

  // 记录用户消息
  const userContent = userMessage || `[选择了: ${choiceId}]`;
  await addMessage(sessionId, 'user', userContent);

  if (shouldHandleScriptedOpening(session)) {
    // 开场物件探索：awakening 阶段玩家可以选择查看车厢物件。
    // 这是打破"醒来即被问"问卷结构的第一步——玩家先主动探索环境。
    if (session.game_state === 'awakening' && choiceId && CARRIAGE_OBJECT_SCENES[choiceId]) {
      const objectScene = CARRIAGE_OBJECT_SCENES[choiceId];
      await addMessage(sessionId, 'narrator', objectScene.scene_text, objectScene.next_action, objectScene);
      return streamNarrative(objectScene.scene_text, {
        next_action: objectScene.next_action,
        choices: objectScene.choices,
        feedback_type: objectScene.feedback_type,
      });
    }
    // skip_explore 或直接文本输入：进入正式的 scripted opening（从称呼采集开始）。
    // 如果是 skip_explore choice，清空 choiceId 避免它被当成称呼存入。
    return handleScriptedOpening(sessionId, session, userContent, choiceId === 'skip_explore' ? undefined : choiceId);
  }

  const settings = (await getDb()).getSettings();

  // ── 分支：如果当前在平行人生，走 advance-scene 逻辑（SSE 包装）──
  if ((session.game_state === 'parallel_life' || session.game_state === 'comparison_action') && (choiceId || userMessage)) {
    return handleParallelAdvance(sessionId, session, settings, choiceId ?? '', userContent);
  }

  if (!settings) {
    return handleFallbackMainline(sessionId, session, userContent, choiceId);
  }

  const extractionPromise = extractAndPersistGameInfo(settings, sessionId, session, userContent);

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
      let closed = false;
      const send = (obj: any) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
      };

      sendStatus(send, 'context', '列车员正在核对上一站的车票。');

      extractionPromise.then(extracted => {
        send({
          type: 'extraction',
          data: {
            evidence_count: extracted.evidence?.length ?? 0,
            persons_count: extracted.persons?.length ?? 0,
            events_count: extracted.events?.length ?? 0,
          },
        });
      });

      if (unlockEvent) {
        send({ type: 'unlock', data: unlockEvent });
      }

      // 生成叙事（流式）
      const updatedSession = (await getSession(sessionId))!;
      const narrativeCtx = await buildGameContext(sessionId, updatedSession);
      sendStatus(send, 'model', '轨道信号正在接入，故事马上进站。');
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
          timeoutMs: NARRATIVE_LLM_TIMEOUT_MS,
          maxRetries: 0,
          providerOptions: { maxTokens: NARRATIVE_LLM_MAX_TOKENS },
          trace: {
            sessionId,
            flowVersionId: 'huicheng-commercial-v1',
            contentNodeId: `narrative.${session.game_state}`,
            purpose: 'narrative',
          },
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
            let repaired = false;
            // 重试一次，附带修正指令
            try {
              const retryRaw = await callLLM({
                settings,
                system: systemPrompt + '\n\n# 上一版输出被审计拦截，请修正：\n' + errors.map(e => '- ' + e.message).join('\n'),
                user: `最近对话：\n${recentCtx}\n\n玩家最新输入：${_userContent}\n\n重新生成（修正上述问题）：`,
                temperature: 0.6,
                timeoutMs: REPAIR_LLM_TIMEOUT_MS,
                maxRetries: 0,
                providerOptions: { maxTokens: NARRATIVE_LLM_MAX_TOKENS },
                trace: {
                  sessionId,
                  flowVersionId: 'huicheng-commercial-v1',
                  contentNodeId: `narrative.${session.game_state}`,
                  purpose: 'repair',
                },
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
              if (reAudit.passed && retryNarrative.scene_text) {
                narrative = retryNarrative;
                repaired = true;
              }
            } catch {
              // 重试失败，进入确定性降级
            }
            if (!repaired) {
              narrative = buildAuditFallbackNarrative(errors);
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
      closed = true;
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

const SCRIPTED_OPENING_KEYS = [
  'nickname_set',
  'age_set',
  'city_set',
  'who_notices',
  'why_they_look',
  'luggage',
  'important_person',
  'person_relation',
  'stage1_end',
];

const FALLBACK_MAINLINE_NODE_IDS = [
  'route.recent_turn',
  'route.other_options',
  'route.pushing_force',
  'route.changed_what',
  'chapter.draft_arrives',
  'chapter.missing_person',
  'chapter.confirm_or_edit',
];

function shouldHandleScriptedOpening(session: any): boolean {
  return (session.game_state === 'awakening' || session.game_state === 'current_carriage')
    && session.interaction_count < SCRIPTED_OPENING_KEYS.length;
}

async function handleScriptedOpening(
  sessionId: string,
  session: any,
  userContent: string,
  choiceId?: string,
): Promise<Response> {
  const step = session.interaction_count;
  const key = SCRIPTED_OPENING_KEYS[step] ?? getOpeningSceneKey('current_carriage', step);
  const scene = OPENING_SCENES[key];
  const nextInteractionCount = step + 1;
  const patch: any = {
    interaction_count: nextInteractionCount,
    consecutive_questions: scene.next_action === 'ask' ? session.consecutive_questions + 1 : 0,
    current_scene_id: nextInteractionCount,
  };

  await persistScriptedAnswer(sessionId, session, step, userContent, choiceId, patch);

  if (step === 0) {
    patch.game_state = 'current_carriage';
    patch.current_chapter = '现在的车厢';
  } else if (step === SCRIPTED_OPENING_KEYS.length - 1) {
    patch.game_state = 'past_route';
    patch.current_chapter = '来时的路线';
    await seedInitialLifeModel(sessionId, { ...session, ...patch });
  }

  await updateSession(sessionId, patch);
  await addMessage(sessionId, 'narrator', scene.scene_text, scene.next_action, scene);

  return streamNarrative(scene.scene_text, {
    next_action: scene.next_action,
    choices: scene.choices,
    input_hint: scene.input_hint,
    feedback_type: scene.feedback_type,
    unlock: scene.unlock,
  });
}

async function persistScriptedAnswer(
  sessionId: string,
  session: any,
  step: number,
  userContent: string,
  choiceId: string | undefined,
  patch: any,
): Promise<void> {
  const cleaned = userContent.replace(/^\[选择了:\s*/, '').replace(/\]$/, '').trim();
  const activityLabels: Record<string, string> = {
    work: '上班',
    business: '处理自己的生意或项目',
    study: '上课或学习',
    family: '照顾家人',
    jobhunt: '求职或转行',
    rest: '休息',
    none: '没有固定安排',
    other: '其他',
  };
  const luggageLabels: Record<string, string> = {
    work: '工作责任',
    family: '家庭责任',
    money: '经济压力',
    relation: '一段关系',
    future: '对未来的不确定',
    health: '健康问题',
    goal: '未完成目标',
    ability: '对能力的怀疑',
    other: '其他',
  };

  if (step === 0) {
    patch.nickname = cleaned || '匿名乘客';
    patch.privacy_mode = cleaned.includes('匿名') || cleaned.includes('化名') ? 1 : session.privacy_mode;
    await addEvidence(sessionId, `游戏内称呼：${patch.nickname}`, 'confirmed_fact', 'identity', null, 0.95);
    return;
  }

  if (step === 1) {
    const age = parseAge(userContent);
    if (age) {
      patch.age = age;
      patch.birth_year = new Date().getFullYear() - age;
      await addEvidence(sessionId, `年龄：${age}岁`, 'confirmed_fact', 'identity', null, 0.9);
    } else {
      await addEvidence(sessionId, `年龄线索：${userContent}`, 'confirmed_fact', 'identity', null, 0.6);
    }
    return;
  }

  if (step === 2) {
    patch.current_city = cleaned || null;
    await addEvidence(sessionId, `当前主要生活城市：${cleaned}`, 'confirmed_fact', 'location', '现在', 0.9);
    await addLifeEvent(sessionId, {
      title: `现在主要生活在${cleaned || '某座城市'}`,
      location: cleaned || null,
      info_type: 'confirmed_fact',
      confidence: 0.85,
    });
    return;
  }

  if (step === 3) {
    const label = choiceId ? activityLabels[choiceId] ?? choiceId : cleaned;
    await addEvidence(sessionId, `今天原本可能正在：${label}`, 'confirmed_fact', 'career', '现在', 0.8);
    await addLifeEvent(sessionId, { title: `现在的日常安排：${label}`, info_type: 'confirmed_fact', confidence: 0.8 });
    return;
  }

  if (step === 4) {
    const extracted = extractPersonName(cleaned) || '未命名的重要人物';
    const personName = await resolveCanonicalName(sessionId, extracted);
    await upsertPerson(sessionId, personName, { relation_type: '重要人物', support_type: '待确认' });
    await addEvidence(sessionId, `今天最可能先注意到自己缺席的人：${cleaned}`, 'confirmed_fact', 'relationship', '现在', 0.85);
    return;
  }

  if (step === 5) {
    await addEvidence(sessionId, `对方会寻找自己的原因：${userContent}`, 'self_interpretation', 'relationship', '现在', 0.75);
    await addMemoryCard(sessionId, 'responsibility', '现在必须承担的事情', userContent, 0);
    return;
  }

  if (step === 6) {
    const label = choiceId ? luggageLabels[choiceId] ?? choiceId : cleaned;
    await addEvidence(sessionId, `当前背负：${label}`, 'confirmed_fact', 'constraint', '现在', 0.8);
    await addLifeEvent(sessionId, { title: `背负着${label}`, direct_result: '形成当前责任与压力', info_type: 'confirmed_fact', confidence: 0.75 });
    return;
  }

  if (step === 7) {
    const extracted = extractPersonName(cleaned) || '最近一年重要的人';
    // UX-006: 人名归一化。如果 step 4 已存了"女朋友小苏"，step 7 提取出"小苏"，
    // 应合并到同一条记录，而不是产生两条指向同一人的 person。
    const personName = await resolveCanonicalName(sessionId, extracted);
    await upsertPerson(sessionId, personName, { relation_type: '重要人物', support_type: '待确认' });
    await addEvidence(sessionId, `最近一年重要的人：${cleaned}`, 'confirmed_fact', 'relationship', '最近一年', 0.85);
    return;
  }

  if (step === 8) {
    await addEvidence(sessionId, `与重要人物的联系和影响：${userContent}`, 'self_interpretation', 'relationship', '最近一年', 0.75);
  }
}

function parseAge(text: string): number | null {
  const match = text.match(/(\d{1,2})/);
  if (!match) return null;
  const age = Number(match[1]);
  return age >= 8 && age <= 99 ? age : null;
}

/**
 * UX-006: 人名归一化去重。
 * 如果当前提取出的 name（如"小苏"）或它的关系前缀形式（如"女朋友小苏"）
 * 已经存在于 persons 表，复用已存在的 name，避免同一人被存成多条记录。
 */
async function resolveCanonicalName(sessionId: string, extracted: string): Promise<string> {
  const existing = await listPersons(sessionId);
  if (existing.length === 0) return extracted;

  const core = extractCoreName(extracted);

  // 精确匹配优先：当前 name 或其核心名已存在
  const exact = existing.find(p => p.name === extracted || p.name === core);
  if (exact) return exact.name;

  // 双向核心名匹配：当前 extracted 的核心名 与 已有记录的核心名 相同即为同一人。
  // 覆盖两种方向：
  //   - extracted="小苏"，已有="女朋友小苏" → 核心都是"小苏"
  //   - extracted="女朋友小苏"，已有="小苏" → 核心都是"小苏"
  if (core.length >= 2) {
    const fuzzy = existing.find(p => extractCoreName(p.name) === core);
    if (fuzzy) return fuzzy.name;
  }

  return extracted;
}

async function handleFallbackMainline(
  sessionId: string,
  session: any,
  userContent: string,
  choiceId?: string,
): Promise<Response> {
  await persistFallbackMainlineAnswer(sessionId, session, userContent, choiceId);

  const relativeStep = Math.max(0, session.interaction_count - SCRIPTED_OPENING_KEYS.length);
  const nodeId = FALLBACK_MAINLINE_NODE_IDS[
    Math.min(relativeStep, FALLBACK_MAINLINE_NODE_IDS.length - 1)
  ];
  const scene = withInlineFlowTools(nodeId, getNarrativeAction(nodeId));
  const nextInteractionCount = session.interaction_count + 1;

  await updateSession(sessionId, {
    interaction_count: nextInteractionCount,
    consecutive_questions: scene.next_action === 'ask' ? session.consecutive_questions + 1 : 0,
    current_scene_id: nextInteractionCount,
    current_chapter: nodeId.startsWith('chapter.') ? '人生章节校准' : '来时的路线',
    game_state: nodeId.startsWith('chapter.') ? 'chapter_review' : 'past_route',
  });
  await addMessage(sessionId, 'narrator', scene.scene_text, scene.next_action, scene);

  return streamNarrative(scene.scene_text, {
    next_action: scene.next_action,
    choices: scene.choices,
    input_hint: scene.input_hint,
    feedback_type: scene.feedback_type,
    unlock: scene.unlock,
  });
}

function withInlineFlowTools(nodeId: string, scene: any): any {
  if (nodeId === 'chapter.draft_arrives') {
    return {
      ...scene,
      next_action: 'offer_choices',
      choices: [
        { id: 'tool_generate_chapters', label: '整理人生章节草稿' },
        { id: 'chapter_more_context', label: '还有一段经历需要补充' },
      ],
      input_hint: undefined,
      feedback_type: 'route_change',
    };
  }
  return scene;
}

async function persistFallbackMainlineAnswer(
  sessionId: string,
  session: any,
  userContent: string,
  choiceId?: string,
): Promise<void> {
  const cleaned = userContent.replace(/^\[选择了:\s*/, '').replace(/\]$/, '').trim();
  const explorationLabels: Record<string, string> = {
    work_origin: '现在的工作是如何形成的',
    city_reason: '为什么来到现在的城市',
    recent_change: '最近一次重大改变',
    key_person: '对我影响最大的人',
    want_change: '我最想改变的一件事',
  };

  if (choiceId) {
    await addEvidence(
      sessionId,
      `玩家选择优先探索：${explorationLabels[choiceId] ?? choiceId}`,
      'self_interpretation',
      'route_focus',
      '来时路线',
      0.8,
    );
    return;
  }

  if (!cleaned) return;

  await addEvidence(sessionId, cleaned, 'self_interpretation', 'past_route', null, 0.72);

  const text = cleaned;
  const currentYear = new Date().getFullYear();
  const mentionedYear = parseMentionedYear(text);
  const mentionedAge = parseAge(text);
  const derivedYear = mentionedYear
    ?? (mentionedAge && session.birth_year ? session.birth_year + mentionedAge : null);

  if (/大学|专业|学校|学习|上课|机械/.test(text)) {
    await addLifeEvent(sessionId, {
      title: /机械/.test(text) ? '在机械专业和早期能力里确定起点' : '早期学习经历成为路线起点',
      event_year: derivedYear,
      direct_result: text,
      info_type: 'confirmed_fact',
      confidence: 0.72,
      is_transfer_candidate: 0,
      transfer_score: 0.2,
    });
  }

  const hasRelationshipPressure = /妈|妈妈|母亲|父母|家人|女朋友|伴侣|支持|反对|担心/.test(text);
  const describesCurrentStatus = /现在|负责|团队|压力|产品|后端|开发|程序|老师|教师|学校|教学|语文|经营|小店|店里|咖啡|客人|收入/.test(text)
    && !/转行|转向|离开|毕业|工厂|机械|大学|辞职|创业|考编|\d{1,2}\s*岁/.test(text);
  const hasConcreteCareerPivot = /编程|软件|AI|工厂|机械|考编|培训机构|代课|师范|创业|销售|咖啡店|小店/.test(text)
    || (!hasRelationshipPressure && /转行|转向|铁饭碗|辞职/.test(text));

  if (hasConcreteCareerPivot && !describesCurrentStatus) {
    const transitionTitle = buildTransitionTitle(text);
    await addLifeEvent(sessionId, {
      title: mentionedAge ? `${mentionedAge}岁${transitionTitle}` : transitionTitle,
      event_year: derivedYear,
      direct_result: text,
      long_term_impact: '职业入口、能力积累和自我认同发生变化',
      info_type: 'confirmed_fact',
      confidence: 0.82,
      is_transfer_candidate: 1,
      transfer_score: 0.82,
    });
    // UX-002: affected_persons 优先用玩家在开场明确提到的人物，而非通用模板。
    // 这样换乘候选的"可能失去"才具体、有情感重量。
    const knownPersons = await listPersons(sessionId);
    const namedPersons = knownPersons
      .map(p => p.name)
      .filter(name => name && !['未命名的重要人物', '最近一年重要的人', '重要人物'].includes(name));
    const affectedPersons = namedPersons.length > 0
      ? Array.from(new Set([...namedPersons, '旧同事'])).slice(0, 4)
      : ['家人', '伴侣或支持者', '旧同事'];
    await upsertDecisionNode(sessionId, {
      original_choice: buildTransitionChoice(text),
      real_options: JSON.stringify(['继续原来的稳定路线', '直接转向编程', '先兼职学习再转向']),
      resources: JSON.stringify(['原行业经验', '下班后的学习时间', '有限存款']),
      constraints: JSON.stringify(['行业信息不足', '能力需要重新建立', '家人可能不理解']),
      affected_persons: JSON.stringify(affectedPersons),
      value_conflict: '稳定感与成长机会之间的冲突',
      current_regret: '希望更早获得信息、支持和行动节奏',
      node_score: 0.86,
      is_transfer_station: 1,
      event_year: derivedYear,
    });
  }

  if (hasRelationshipPressure) {
    const personName = /女朋友|伴侣|小苏/.test(text) ? '小苏' : /妈|妈妈|母亲/.test(text) ? '妈妈' : '重要人物';
    await upsertPerson(sessionId, personName, {
      relation_type: /女朋友|伴侣|小苏/.test(text) ? '伴侣' : '家人',
      support_type: /支持|陪伴/.test(text) ? '支持' : '',
      pressure_type: /反对|担心|不靠谱/.test(text) ? '反对或担心' : '',
      decision_influence: 1,
    });
    await addLifeEvent(sessionId, {
      title: '在重要人物的支持与反对之间做决定',
      event_year: derivedYear,
      related_persons: personName,
      direct_result: text,
      info_type: 'confirmed_fact',
      confidence: 0.76,
      is_transfer_candidate: 1,
      transfer_score: 0.68,
    });
    await upsertDecisionNode(sessionId, {
      original_choice: '是否更早向重要人物争取理解或支持',
      real_options: JSON.stringify(['独自推进', '提前沟通争取理解', '暂缓行动换取关系稳定']),
      resources: JSON.stringify(['关系中的信任', '对方的提醒', '自己的解释能力']),
      constraints: JSON.stringify(['担心被否定', '家庭期待', '稳定与改变的拉扯']),
      affected_persons: JSON.stringify([personName]),
      value_conflict: '自主选择与关系安定之间的冲突',
      current_regret: '希望当时少一点孤军奋战',
      node_score: 0.7,
      is_transfer_station: 1,
      event_year: derivedYear,
    });
  }

  if (/来到|一个人|搬到|迁到|宁波|北京|上海|深圳|杭州|广州/.test(text) && /来到|一个人|搬到|迁到/.test(text)) {
    const city = extractKnownCity(text) ?? session.current_city ?? '新的城市';
    await addLifeEvent(sessionId, {
      title: `${mentionedYear ? `${mentionedYear}年` : ''}来到${city}重新开始`,
      event_year: mentionedYear ?? derivedYear,
      location: city,
      direct_result: text,
      long_term_impact: '职业机会、社交起点和生活半径被重新安排',
      info_type: 'confirmed_fact',
      confidence: 0.8,
      is_transfer_candidate: 1,
      transfer_score: 0.72,
    });
    await upsertDecisionNode(sessionId, {
      original_choice: `是否以不同方式来到${city}重新开始`,
      real_options: JSON.stringify(['更早出发', '留在原城市积累', '先找到支持网络再迁移']),
      resources: JSON.stringify(['已有技能', '少量存款', '独自适应的能力']),
      constraints: JSON.stringify(['陌生城市', '缺少人脉', '需要快速站稳']),
      affected_persons: JSON.stringify(['原城市关系', '后来才遇见的人']),
      value_conflict: '新机会与熟悉环境之间的冲突',
      current_regret: '想知道如果换一种抵达方式，会不会少一点孤立',
      node_score: 0.74,
      is_transfer_station: 1,
      event_year: mentionedYear ?? derivedYear,
    });
  }

  if (/现在|负责|团队|压力|产品|后端|开发|程序|老师|教师|学校|教学|语文|经营|小店|店里|咖啡|客人|收入/.test(text)) {
    await addLifeEvent(sessionId, {
      title: buildCurrentStatusTitle(text, session.current_city),
      event_year: mentionedYear ?? currentYear,
      location: session.current_city,
      direct_result: text,
      info_type: 'confirmed_fact',
      confidence: 0.78,
      is_transfer_candidate: 0,
      transfer_score: 0.2,
    });
  }
}

function parseMentionedYear(text: string): number | null {
  const match = text.match(/(19\d{2}|20\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const now = new Date().getFullYear();
  return year >= 1950 && year <= now ? year : null;
}

function extractKnownCity(text: string): string | null {
  const match = text.match(/(宁波|北京|上海|深圳|杭州|广州|成都|南京|武汉|西安|苏州|厦门|重庆|天津)/);
  return match?.[1] ?? null;
}

function buildTransitionTitle(text: string): string {
  if (/工厂/.test(text)) return '从工厂稳定轨道转向编程';
  if (/考编|师范|培训机构|代课|教师|老师/.test(text)) return '从培训机构走向学校老师与考编';
  if (/创业|咖啡店|小店|销售|辞职/.test(text)) return '从销售稳定收入转向创业开店';
  return '转向软件与 AI 相关方向';
}

function buildTransitionChoice(text: string): string {
  if (/工厂/.test(text)) return '是否更早离开工厂稳定轨道转向编程';
  if (/考编|师范|培训机构|代课|教师|老师/.test(text)) return '是否更早协调考编、教学和家庭责任';
  if (/创业|咖啡店|小店|销售|辞职/.test(text)) return '是否更早算清风险后再辞职创业';
  return '是否更早转向软件与 AI 相关方向';
}

function buildCurrentStatusTitle(text: string, city?: string | null): string {
  const prefix = city ? `在${city}` : '现在';
  if (/老师|教师|学校|教学|语文|课程|代课|考编/.test(text)) {
    return `${prefix}做语文老师，承担学校与家庭照顾的双重责任`;
  }
  if (/经营|小店|店里|咖啡|客人|收入|生意|创业/.test(text)) {
    return `${prefix}经营小店并承担现金流压力`;
  }
  if (/AI|软件|后端|开发|程序|产品|团队/.test(text)) {
    return `${prefix}承担 AI 产品与团队压力`;
  }
  return `${prefix}继续承担现实生活的责任`;
}

async function seedInitialLifeModel(sessionId: string, session: any): Promise<void> {
  const stages = await listLifeStages(sessionId);
  if (stages.length === 0) {
    const titles = ['成长地', '学习阶段', '过去的方向', '一次方向变化', session.current_city ? `当前城市：${session.current_city}` : '当前城市', '当前生活'];
    for (let i = 0; i < titles.length; i += 1) {
      await upsertLifeStage(sessionId, {
        title: titles[i],
        location: i === 4 ? session.current_city : null,
        confirmed: i >= 4 ? 1 : 0,
        ord: i,
      });
    }
  }

  const currentYear = new Date().getFullYear();
  await addLifeEvent(sessionId, {
    title: '当前生活',
    event_year: currentYear,
    location: session.current_city,
    info_type: 'confirmed_fact',
    confidence: 0.8,
  });
  await addLifeEvent(sessionId, {
    title: '一次关于方向的选择正在浮现',
    event_year: session.age ? currentYear - Math.max(1, Math.floor(session.age / 4)) : null,
    direct_result: '它需要在来时的路线中被玩家亲自命名',
    info_type: 'ai_inference',
    confidence: 0.45,
    is_transfer_candidate: 0,
    transfer_score: 0.35,
  });

  await upsertDecisionNode(sessionId, {
    original_choice: '是否更早承认自己想换一条轨道',
    real_options: JSON.stringify(['更早行动', '先补充信息', '争取支持', '保留原路但提前准备']),
    resources: JSON.stringify(['需要在换乘站调查中补齐']),
    constraints: JSON.stringify(['当时资源、能力和关系影响仍需确认']),
    current_regret: '可能存在想改变的部分',
    node_score: 0.46,
    is_transfer_station: 1,
  });

  const route = await createRoute(sessionId, null, null, { kind: 'original' });
  await updateSession(sessionId, { current_route_id: route.id });
}

async function extractAndPersistGameInfo(
  settings: any,
  sessionId: string,
  session: any,
  userContent: string,
): Promise<any> {
  const empty = { evidence: [], persons: [], events: [], trait_signals: [] };
  try {
    const extractRaw = await callLLM({
      settings,
      system: extractorSystemPrompt(),
      user: `玩家称呼：${session.nickname ?? '未知'}\n玩家最新回答：${userContent}\n\n抽取结构化信息：`,
      temperature: 0.2,
      timeoutMs: EXTRACT_LLM_TIMEOUT_MS,
      maxRetries: 0,
      providerOptions: { maxTokens: EXTRACT_LLM_MAX_TOKENS },
      trace: {
        sessionId,
        flowVersionId: 'huicheng-commercial-v1',
        contentNodeId: `extraction.${session.game_state}`,
        purpose: 'extraction',
      },
    });
    const extracted = JSON.parse(extractJson(extractRaw)) ?? empty;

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

    return extracted;
  } catch (e) {
    console.error('[game] extract failed:', e);
    return empty;
  }
}

function sendStatus(send: (obj: any) => void, phase: string, message: string): void {
  send({
    type: 'status',
    data: {
      phase,
      message,
    },
  });
}

function readPositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

function streamNarrative(text: string, narrative: any): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      const send = (obj: any) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
      for (let i = 0; i < text.length; i += 4) {
        send({ type: 'text_delta', data: text.slice(i, i + 4) });
      }
      send({ type: 'narrative', data: narrative });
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

function buildAuditFallbackNarrative(errors: Array<{ type: string; message: string }>): any {
  return {
    scene_text: `列车员把刚才那张纸重新压回夹板。

"这段内容不能直接进入旅程。它要么越过了驾驶室边界，要么把人的状态写得太绝对，或者带出了不该出现在叙事里的私人信息。"

窗外的灯慢下来。你可以换一个入口：讲一个真实发生过的片段、一个当时可选的岔路，或一句你希望被校准的说法。`,
    next_action: 'ask',
    input_hint: '换一种说法：讲经历、选择或想校准的一章。',
    feedback_type: 'scene_response',
    audit_blocked: errors.map(error => error.type),
  };
}

async function handlePostParallelChoice(
  sessionId: string,
  session: any,
  choiceId: string,
): Promise<Response> {
  const {
    listLifeEvents, listPersons, listMemoryCards, addMemoryCard, addMessage, updateSession, addEvidence,
  } = await import('@/lib/game/db');
  const [events, persons, memories] = await Promise.all([
    listLifeEvents(sessionId),
    listPersons(sessionId),
    listMemoryCards(sessionId),
  ]);

  const action = buildPostParallelAction(choiceId, session, events, persons);
  if (choiceId === 'make_action_card' && !memories.some(card => card.title === '当下行动卡')) {
    await addMemoryCard(sessionId, 'action', '当下行动卡', action.card_content, 1);
  }
  if (choiceId.startsWith('action_') && action.chosen_action_detail) {
    await addEvidence(
      sessionId,
      `行动卡选择：${action.chosen_action_detail}。72 小时内尝试即可；它不是保证、誓言或治疗建议。`,
      'self_interpretation',
      'real_world_action',
      '对照与当下行动',
      0.88,
    );
  }

  await updateSession(sessionId, {
    game_state: 'comparison_action',
    current_chapter: '对照与当下行动',
    interaction_count: session.interaction_count + 1,
    consecutive_questions: action.next_action === 'ask' ? session.consecutive_questions + 1 : 0,
  });
  await addMessage(sessionId, 'narrator', action.scene_text, action.feedback_type ?? 'comparison_action', action);

  return streamNarrative(action.scene_text, {
    next_action: action.next_action,
    choices: action.choices,
    input_hint: action.input_hint,
    feedback_type: action.feedback_type,
    unlock: action.unlock,
  });
}

function buildPostParallelAction(choiceId: string, session: any, events: any[], persons: any[]): any {
  const originalAnchors = summarizeOriginalRoute(events, persons, session);
  const importantPerson = persons[0]?.name;
  const actionOptions = buildActionCardOptions(importantPerson);

  if (choiceId === 'compare') {
    return {
      scene_text: `两张车票被并排放在桌面上。

左边是已经走过的原线路：${originalAnchors}

右边是刚刚看见的平行线：它更早打开了某种可能，也更早暴露了陌生、代价和关系错位。

列车员把两张票推到你面前。

"这不是优劣比较。平行人生只是虚构推演，它能照亮一些变量，却不能替你判定哪条路更正确。"`,
      next_action: 'offer_choices',
      choices: [
        { id: 'see_original_gain', label: '看原线路留下的东西' },
        { id: 'see_parallel_gain', label: '看平行线打开的东西' },
        { id: 'make_action_card', label: '打印一张当下行动卡' },
      ],
      feedback_type: 'parallel_comparison',
    };
  }

  if (choiceId === 'see_original_gain') {
    return {
      scene_text: `原线路不是一张低分答卷。

它留下了已经发生的相遇、真实积累过的能力，也留下了你在压力中仍然没有放弃的部分。

有些东西只有沿着这条路走到这里才会出现。它们不一定耀眼，但已经成为现在的你可以继续使用的资源。`,
      next_action: 'offer_choices',
      choices: [
        { id: 'see_parallel_gain', label: '再看平行线打开什么' },
        { id: 'make_action_card', label: '把对照变成行动卡' },
      ],
      feedback_type: 'parallel_comparison',
    };
  }

  if (choiceId === 'see_parallel_gain') {
    return {
      scene_text: `平行线打开的是另一组入口。

它可能让你更早学习、更早离开熟悉环境、更早争取支持，也可能让一些原本自然发生的关系变得陌生。

它提醒你的不是"当初一定该那样选"，而是：现在仍有一些变量，可以用更小的方式重新调整。`,
      next_action: 'offer_choices',
      choices: [
        { id: 'see_original_gain', label: '回看原线路的资源' },
        { id: 'make_action_card', label: '把变量落到今天' },
      ],
      feedback_type: 'parallel_comparison',
    };
  }

  if (choiceId === 'make_action_card') {
    const cardItems = Object.values(actionOptions).map(option => option.detail);
    const cardContent = cardItems.join('\n');
    return {
      scene_text: `车票背面吐出一张很薄的卡片。

上面没有写宏大的结论，只写了三件可以带回现在的小事。它们都不需要立刻改变人生，只需要在 72 小时内留下一点可见痕迹：

1. ${cardItems[0]}
2. ${cardItems[1]}
3. ${cardItems[2]}

列车员说：

"真正能被带走的，不是另一条人生，而是你愿意在现在移动的一小步。做不到也不需要惩罚自己，只要把原因看清楚。"`,
      next_action: 'offer_choices',
      choices: [
        { id: 'action_message', label: actionOptions.action_message.label },
        { id: 'action_timebox', label: actionOptions.action_timebox.label },
        { id: 'action_boundary', label: actionOptions.action_boundary.label },
        { id: 'compare', label: '回到人生对照' },
      ],
      feedback_type: 'action_card',
      unlock: { type: 'memory_card', data: { card_type: 'action', title: '当下行动卡' } },
      card_content: cardContent,
    };
  }

  if (choiceId.startsWith('action_')) {
    const selected = actionOptions[choiceId] ?? {
      label: '写下一个很小的行动',
      detail: '写下一个小到今天就能开始的动作，并给它留出一个具体时间。',
    };
    return {
      scene_text: `你把"${selected.label}"写在行动卡的第一行。

卡片下方又浮出一行很小的字：

${selected.detail}

这不是保证，也不是誓言。它只是一件小到可以开始的事。

列车继续向前。窗外还是现在的城市，但它不再完全像刚上车时那样封闭。`,
      next_action: 'offer_choices',
      choices: [
        { id: 'compare', label: '再看一次两条路线' },
        { id: 'pause', label: '把车票折好，暂停在这里' },
      ],
      feedback_type: 'action_card',
      chosen_action_label: selected.label,
      chosen_action_detail: selected.detail,
    };
  }

  if (choiceId === 'pause') {
    const pause = getNarrativeAction('comparison.pause_export');
    return {
      ...pause,
      feedback_type: 'scene_response',
    };
  }

  return {
    scene_text: `五站已经走完。你在这条平行的人生里，得到了一些，也失去了一些。

现在，你可以做一个选择。

这趟列车还会继续开。无论你选什么，故事都没有真正结束。`,
    next_action: 'offer_choices',
    choices: [
      { id: 'stay', label: '留在当前线路，继续承担得失' },
      { id: 'return', label: '返回原线路，带走这次看见的东西' },
      { id: 'compare', label: '查看两条人生的对照' },
      { id: 'transfer_again', label: '再次换乘，但先确认代价' },
    ],
    feedback_type: 'parallel_finale',
  };
}

function buildActionCardOptions(personName?: string): Record<string, { label: string; detail: string }> {
  const contact = personName
    ? {
        label: `给${personName}发一条短消息`,
        detail: `给${personName}发一条不求立刻回应的消息，只说清楚一个正在推进的小决定和你需要的具体支持。`,
      }
    : {
        label: '写一封不发送的短信',
        detail: '写一封不发送的短信，说明你正在推进的一个小决定，以及你真正需要别人怎样支持。写完即可，不必发送。',
      };

  return {
    action_message: contact,
    action_timebox: {
      label: '留出 30 分钟拆一步',
      detail: '在日历里留出 30 分钟，只拆出下一步需要查什么、问谁、试什么；不要求当天完成整件事。',
    },
    action_boundary: {
      label: '卸下一件小负重',
      detail: '从今天的行李里卸下一件小负重：推迟一个不紧急的请求、删掉一个多余任务，或把一句“不行”写下来。',
    },
  };
}

function summarizeOriginalRoute(events: any[], persons: any[], session: any): string {
  const cityPart = session.current_city ? `你走到了${session.current_city}` : '你走到了现在的位置';
  const personPart = persons[0]?.name ? `，也和${persons[0].name}形成了真实关系` : '';
  const eventTitles = events
    .filter(event => !/当前生活$|现在主要生活在/.test(event.title ?? ''))
    .slice(-3)
    .map(event => event.title)
    .filter(Boolean);
  if (eventTitles.length === 0) return `${cityPart}${personPart}。`;
  return `${cityPart}${personPart}，并经过了${eventTitles.join('、')}。`;
}

// ── 平行人生推进：SSE 包装 advance-scene 逻辑 ──
async function handleParallelAdvance(
  sessionId: string,
  session: any,
  settings: any,
  choiceId: string,
  userContent: string,
): Promise<Response> {
  const { listScenes, addScene, addMessage, getRoute, listLifeEvents, listPersons, updateSession, updateSceneChoice } = await import('@/lib/game/db');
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

  if (scenes.length > 0) {
    await updateSceneChoice(scenes[scenes.length - 1].id, userContent);
  }

  // 已走完 5 站 → 对照与当下行动闭环
  if (nextOrder > MAX_SCENES) {
    return handlePostParallelChoice(sessionId, session, choiceId);
  }

  // 取本路线 change_var + 原人生上下文
  const route = await getRoute(routeId);
  const changeVar = route?.change_variables
    ? (JSON.parse(route.change_variables).change ?? '未知改变')
    : '未知改变';
  const events = await listLifeEvents(sessionId);
  const persons = await listPersons(sessionId);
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
  if (settings) {
    try {
      const raw = await callLLM({
        settings,
        system: routeSimulatorPrompt(changeVar, originalContext, nextOrder, routeState, previousScenes),
        user: `玩家在上一站选择了：${userContent}。请推进到第 ${nextOrder} 站。`,
        temperature: 0.85,
        timeoutMs: NARRATIVE_LLM_TIMEOUT_MS,
        maxRetries: 0,
        providerOptions: { maxTokens: NARRATIVE_LLM_MAX_TOKENS },
      });
      scene = JSON.parse(extractJson(raw));
      const audit = auditNarrative({
        narrativeText: scene.scene_text ?? '',
        persons,
        currentRouteId: routeId,
        originalRouteId: null,
        baseAge: session.age,
        sceneNumber: nextOrder,
        stateChanges: scene.state_changes,
      });
      if (!audit.passed) {
        scene = null;
      }
    } catch {
      scene = null;
    }
  }
  if (!scene) {
    scene = fallbackParallelScene(nextOrder);
  }

  // 保存场景
  const sceneId = await addScene(routeId, nextOrder, `parallel_station_${nextOrder}`,
    scene.scene_text, scene.choices, scene.state_changes);
  await updateSession(sessionId, { current_scene_id: sceneId });
  await addMessage(sessionId, 'narrator', scene.scene_text, 'parallel_scene',
    {
      ...scene,
      route_id: routeId,
      scene_order: nextOrder,
      feedback_type: nextOrder === 3 ? 'butterfly_effect' : 'parallel_scene',
    });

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
