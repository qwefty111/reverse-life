import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';
import { extractJson } from '@/lib/prompts';
import {
  getSession, updateSession, listLifeEvents, upsertDecisionNode,
  listTransferCandidates, createRoute, addScene, addMessage,
} from '@/lib/game/db';
import { scoreTransferNode, routeSimulatorPrompt } from '@/lib/game/engine';
import { fallbackParallelScene } from '@/lib/game/content';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * POST /api/game/sessions/:id/transfer?action=generate|execute
 * - action=generate: 从已采集事件中识别 top 3 换乘节点
 * - action=execute: 执行换乘，创建平行路线 + 生成第一站场景
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const sessionId = params.id;
  const session = await getSession(sessionId);
  if (!session) return NextResponse.json({ error: '存档不存在' }, { status: 404 });

  const action = req.nextUrl.searchParams.get('action') ?? 'generate';
  const settings = (await getDb()).getSettings();

  // ── 生成换乘节点 ──
  if (action === 'generate') {
    const events = await listLifeEvents(sessionId);
    const existing = await listTransferCandidates(sessionId, 8);
    const reusableExisting = dedupeCandidateNodes(existing.filter(node => !isLowQualityCandidate(node))).map(formatNodeCandidate);

    if (!settings || events.length < 3) {
      const fallbackCandidates = await createFallbackCandidates(sessionId, events, session);
      return persistTransferCandidatesResponse(sessionId, [...reusableExisting, ...fallbackCandidates], { fallback: true });
    }

    // 用 LLM 从事件中识别候选换乘站
    const eventsContext = events.map(e =>
      `- ${e.event_year ?? '?'} ${e.title}${e.direct_result ? ` → ${e.direct_result}` : ''}`
    ).join('\n');

    let candidates: any[] = [];
    try {
      const raw = await callLLM({
        settings,
        system: `你是《回程》的换乘站识别器。从玩家的人生事件中，识别 3 个最适合"如果当初"反事实推演的换乘站。

评分维度：轨迹改变程度、持续时间、角色变化、选择空间变化、关系网络变化、资源变化、自我认同变化、反事实强度。

输出严格 JSON：
{
  "candidates": [
    {
      "event_title": "原事件标题",
      "event_year": 2018,
      "original_choice": "玩家当时的选择",
      "could_change": ["大学城市", "同学", "技能", "第一份工作"],
      "could_lose": ["原行业经验", "部分人物相遇"],
      "confidence": 0.78,
      "score": 0.85
    }
  ]
}
只输出 3 个得分最高的。`,
        user: `玩家人生事件：\n${eventsContext}\n\n识别 3 个换乘站：`,
        temperature: 0.5,
      });
      const parsed = JSON.parse(extractJson(raw));
      candidates = parsed.candidates ?? [];
    } catch {
      const fallbackCandidates = await createFallbackCandidates(sessionId, events, session);
      return persistTransferCandidatesResponse(sessionId, [...reusableExisting, ...fallbackCandidates], { fallback: true });
    }

    // 持久化 LLM 新候选，再与既有候选统一合并。
    const persistedCandidates = dedupeRawCandidates(candidates);
    for (const c of persistedCandidates) {
      const nodeId = await upsertDecisionNode(sessionId, {
        original_choice: c.original_choice ?? c.event_title,
        real_options: JSON.stringify(c.could_change ?? []),
        affected_persons: JSON.stringify(c.could_lose ?? []),
        node_score: c.score ?? scoreTransferNode({ original_choice: c.original_choice }),
        is_transfer_station: 1,
        event_year: c.event_year,
      });
      c.node_id = nodeId;
    }

    return persistTransferCandidatesResponse(sessionId, [...reusableExisting, ...persistedCandidates]);
  }

  // ── 执行换乘 ──
  if (action === 'execute') {
    const body = await req.json().catch(() => ({}));
    const nodeId = Number(body?.node_id);
    const changeVar: string = body?.change_variables ?? '';

    if (!nodeId || !changeVar) {
      return NextResponse.json({ error: 'node_id 和 change_variables 必填' }, { status: 400 });
    }

    // 创建新路线
    const route = await createRoute(sessionId, session.current_route_id, nodeId, { change: changeVar });

    // 取原人生上下文（给 Route Simulator 做锚点碰撞）
    const events = await listLifeEvents(sessionId);
    const originalContext = events.slice(-8).map(e =>
      `${e.event_year ?? '?'}: ${e.title}`
    ).join('\n');

    // 初始路线状态（平行人生的起点）
    const routeState = {
      age: session.age,
      city: session.current_city,
      career: '未知（换乘后）',
      skills: [],
      economy: '未知',
      autonomy: 0.5,
      competence: 0.3, // 换乘后能力感降低
      relatedness: 0.4,
    };

    // 用 Route Simulator 生成第一站
    let scene: any = null;
    if (settings) {
      try {
        const raw = await callLLM({
          settings,
          system: routeSimulatorPrompt(changeVar, originalContext, 1, routeState),
          user: '生成第一站场景（改变后的第一个月）：',
          temperature: 0.85,
        });
        scene = JSON.parse(extractJson(raw));
      } catch {
        scene = null;
      }
    }
    if (!scene) {
      scene = fallbackParallelScene(1);
    }

    // 保存场景
    const sceneId = await addScene(route.id, 1, 'parallel_month_one',
      scene.scene_text, scene.choices, scene.state_changes);

    // 更新会话
    await updateSession(sessionId, {
      current_route_id: route.id,
      current_scene_id: sceneId,
      game_state: 'parallel_life',
      transfer_count: session.transfer_count + 1,
    });

    // 记录消息
    await addMessage(sessionId, 'narrator', scene.scene_text, 'parallel_scene', {
      ...scene,
      route_id: route.id,
      scene_order: 1,
      feedback_type: 'parallel_scene',
    });

    return NextResponse.json({
      route,
      scene: { id: sceneId, scene_order: 1, ...scene },
      message: '换乘成功。你已进入第一条平行人生。',
    });
  }

  return NextResponse.json({ error: 'action 必须为 generate 或 execute' }, { status: 400 });
}

async function persistTransferCandidatesResponse(sessionId: string, candidates: any[], extra: Record<string, any> = {}) {
  const selected = selectBestCandidates(candidates).slice(0, 3);
  if (selected.length === 0) {
    return NextResponse.json({ candidates: selected, ...extra });
  }

  const message = buildTransferCandidatesMessage(selected);
  await addMessage(sessionId, 'narrator', message.scene_text, 'route_change', {
    ...message,
    candidates: selected,
    feedback_type: message.feedback_type,
    input_hint: message.input_hint,
  });

  return NextResponse.json({
    candidates: selected,
    message,
    ...extra,
  });
}

function buildTransferCandidatesMessage(candidates: any[]) {
  const candText = candidates.map((candidate: any) =>
    `⇄ ${candidate.event_title ?? candidate.original_choice}（${candidate.event_year ?? '?'}）\n  可能改变：${(candidate.could_change ?? []).join('、')}\n  可能失去：${(candidate.could_lose ?? []).join('、')}`
  ).join('\n\n');

  return {
    scene_text: `广播响起：\n\n"本次列车即将进入换乘区段。以下站点支持改签。"\n\n${candText}\n\n你想在哪一站换乘？告诉我，或者输入"继续"留在原线。`,
    choices: candidates.map((candidate: any) => ({
      id: `transfer_${candidate.node_id}`,
      label: `换乘：${candidate.event_title ?? candidate.original_choice}`,
    })),
    input_hint: '选择一个换乘站，或输入"继续"留在原线',
    feedback_type: 'route_change',
  };
}

function safeJson(raw: string | null, fallback: string[]): string[] {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function formatNodeCandidate(node: any) {
  return {
    node_id: node.id,
    event_title: node.original_choice,
    event_year: node.event_year,
    original_choice: node.original_choice,
    could_change: safeJson(node.real_options, ['仍需在换乘站补齐']),
    could_lose: safeJson(node.affected_persons, ['仍需确认原线路的珍贵结果']),
    confidence: Math.max(0.35, Math.min(0.8, node.node_score ?? 0.45)),
    score: node.node_score ?? 0.45,
  };
}

function isLowQualityCandidate(node: any): boolean {
  const text = [
    node.original_choice,
    node.event_title,
    node.direct_result,
  ].filter(Boolean).join(' ');
  return isLowQualityTransferTitle(text);
}

function dedupeCandidateNodes(nodes: any[]): any[] {
  const seen = new Set<string>();
  const unique: any[] = [];
  for (const node of nodes) {
    const key = normalizeCandidateTitle(node.original_choice ?? node.event_title ?? '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(node);
  }
  return unique;
}

function dedupeRawCandidates(candidates: any[]): any[] {
  const seen = new Set<string>();
  const unique: any[] = [];
  for (const candidate of candidates) {
    const key = normalizeCandidateTitle(candidate.original_choice ?? candidate.event_title ?? '');
    if (!key || seen.has(key) || isLowQualityTransferTitle(key)) continue;
    seen.add(key);
    unique.push(candidate);
  }
  return unique;
}

function selectBestCandidates(candidates: any[]): any[] {
  const seen = new Set<string>();
  const sorted = [...candidates]
    .filter(candidate => !isLowQualityTransferTitle(`${candidate.event_title ?? ''} ${candidate.original_choice ?? ''}`))
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const selected: any[] = [];

  for (const candidate of sorted) {
    const keys = [
      candidateSemanticKey(candidate),
      normalizeCandidateTitle(candidate.event_title ?? ''),
      normalizeCandidateTitle(candidate.original_choice ?? ''),
    ].filter(Boolean);
    if (keys.length === 0 || keys.some(key => seen.has(key))) continue;
    keys.forEach(key => seen.add(key));
    selected.push(candidate);
  }

  return selected;
}

function candidateSemanticKey(candidate: any): string {
  const text = `${candidate.event_title ?? ''} ${candidate.original_choice ?? ''} ${candidate.could_change?.join?.(' ') ?? ''}`;
  if (/来到|搬到|迁到|重新开始|宁波|北京|上海|深圳|杭州|广州|成都|南京|武汉|西安|苏州|厦门|重庆|天津/.test(text)) {
    const city = text.match(/(宁波|北京|上海|深圳|杭州|广州|成都|南京|武汉|西安|苏州|厦门|重庆|天津)/)?.[1] ?? 'unknown';
    return `migration:${city}`;
  }
  if (/重要人物|妈妈|母亲|爸爸|父亲|父母|家人|外婆|女朋友|伴侣|合伙人|支持|反对|担心|关系/.test(text)) return 'relationship_conflict';
  if (/考编|教师|老师|师范|培训机构|代课|学校|教学|照顾/.test(text)) return 'teaching_transition';
  if (/创业|咖啡店|小店|经营|销售|现金流|辞职|开店|客人/.test(text)) return 'business_transition';
  if (/编程|软件|AI|后端|开发|程序|互联网|工厂|机械/.test(text)) return 'ai_transition';
  return '';
}

async function createFallbackCandidates(sessionId: string, events: any[], session: any) {
  const city = session.current_city ?? '当前城市';
  const meaningfulEvents = events.filter(e => !isLowQualityTransferTitle(`${e.title ?? ''} ${e.direct_result ?? ''}`));
  const allText = events.map(e => `${e.event_year ?? ''} ${e.title ?? ''} ${e.direct_result ?? ''}`).join('\n');
  const hasTeachingPath = /考编|教师|老师|师范|培训机构|代课|学校|教学|照顾/.test(allText);
  const hasBusinessPath = /创业|咖啡店|小店|经营|销售|现金流|辞职|开店|客人/.test(allText);
  const hasAiPath = /编程|软件|AI|后端|开发|程序|互联网/.test(allText);
  const transitionEvent = meaningfulEvents.find(e => /转行|转向|编程|软件|AI|方向|机械|工厂|考编|教师|老师|师范|培训机构|代课|创业|咖啡店|小店|经营|销售|辞职|开店/.test(`${e.title} ${e.direct_result ?? ''}`));
  const migrationEvent = meaningfulEvents.find(e =>
    /来到|一个人|搬到|迁到|重新开始/.test(`${e.title} ${e.direct_result ?? ''}`)
    && /宁波|北京|上海|深圳|杭州|广州|成都|南京|武汉|西安|苏州|厦门|重庆|天津/.test(`${e.title} ${e.location ?? ''} ${e.direct_result ?? ''}`)
  );
  const relationEvent = meaningfulEvents.find(e => /妈妈|母亲|爸爸|父亲|父母|家人|外婆|女朋友|伴侣|朋友|同事|合伙人|重要|支持|反对|担心|关系/.test(`${e.title} ${e.direct_result ?? ''}`));
  const transitionSeed = hasTeachingPath
    ? {
        title: '协调考编、学校老师路径和家庭照顾',
        choice: '是否更早协调考编、学校老师路径和家庭照顾',
        couldChange: ['教学节奏', '照顾安排', '稳定入口'],
        couldLose: ['杭州的机会', '一部分独立生活', '当时已经形成的关系位置'],
      }
    : hasBusinessPath
      ? {
          title: '辞职创业并承担小店现金流',
          choice: '是否更早算清现金流后再辞职创业',
          couldChange: ['现金流安排', '开店节奏', '收入稳定性'],
          couldLose: ['创业带来的自由感', '后来认识的客人', '自己经营生活的掌控感'],
        }
      : hasAiPath
        ? {
            title: '转向软件与 AI 相关方向',
            choice: '是否更早转向软件与 AI 相关方向',
            couldChange: ['学习节奏', '第一段职业入口', '能力积累时间'],
            couldLose: ['旧轨道经验', '稳定感', '部分原有关系的相遇方式'],
          }
        : {
            title: '更早确认真正想靠近的方向',
            choice: '是否更早承认自己想换一条轨道',
            couldChange: ['行动节奏', '第一段现实入口', '自我确认的时间'],
            couldLose: ['旧轨道经验', '稳定感', '部分原有关系的相遇方式'],
          };

  const seeds = [
    {
      event_title: transitionEvent?.title ?? transitionSeed.title,
      event_year: transitionEvent?.event_year ?? null,
      original_choice: transitionSeed.choice,
      could_change: transitionSeed.couldChange,
      could_lose: transitionSeed.couldLose,
      confidence: 0.58,
      score: 0.62,
    },
    {
      event_title: relationEvent?.title ?? '在重要人物的支持与反对之间做决定',
      event_year: relationEvent?.event_year ?? null,
      original_choice: '是否更早向重要人物争取理解或支持',
      could_change: ['行动勇气', '关系张力', '决策自主感'],
      could_lose: ['当时的和气', '被保护的稳定感', '部分期待中的认可'],
      confidence: relationEvent ? 0.54 : 0.42,
      score: relationEvent ? 0.58 : 0.46,
    },
    {
      event_title: migrationEvent?.title ?? `用不同方式来到${city}重新开始`,
      event_year: migrationEvent?.event_year ?? null,
      original_choice: `是否以不同方式来到${city}重新开始`,
      could_change: ['城市资源', '职业机会', '社交起点'],
      could_lose: ['熟悉环境', '原路线积累', '某些后来才发生的相遇'],
      confidence: migrationEvent ? 0.52 : 0.4,
      score: migrationEvent ? 0.55 : 0.44,
    },
  ];

  const saved = [];
  for (const c of seeds) {
    const nodeId = await upsertDecisionNode(sessionId, {
      original_choice: c.original_choice,
      real_options: JSON.stringify(c.could_change),
      affected_persons: JSON.stringify(c.could_lose),
      resources: JSON.stringify(['待通过换乘站五幕补齐']),
      constraints: JSON.stringify(['信息不足，置信度较低']),
      node_score: c.score,
      is_transfer_station: 1,
      event_year: c.event_year,
    });
    saved.push({ ...c, node_id: nodeId });
  }
  return saved;
}

function isLowQualityTransferTitle(text: string): boolean {
  return /待补全|待确认|等待命名|当前生活$|当前生活如何形成|现在主要生活在|现在的日常安排|背负着|当前城市：|一次关于方向的选择正在浮现|是否更早承认自己想换一条轨道|更早确认真正想靠近的方向/.test(text);
}

function normalizeCandidateTitle(text: string): string {
  return text
    .replace(/\s+/g, '')
    .replace(/[，。、“”"']/g, '')
    .replace(/^是否/, '')
    .replace(/^更早/, '')
    .replace(/相关方向$/, '')
    .trim();
}
