import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';
import { extractJson } from '@/lib/prompts';
import {
  getSession, updateSession, listLifeEvents, upsertDecisionNode,
  listTransferCandidates, createRoute, addScene, addMessage,
} from '@/lib/game/db';
import { scoreTransferNode, routeSimulatorPrompt } from '@/lib/game/engine';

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
  if (!settings) return NextResponse.json({ error: '请先配置 LLM' }, { status: 400 });

  // ── 生成换乘节点 ──
  if (action === 'generate') {
    const events = await listLifeEvents(sessionId);
    if (events.length === 0) {
      return NextResponse.json({ error: '信息不足，请继续旅程' }, { status: 400 });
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
    } catch (e: any) {
      return NextResponse.json({ error: `换乘识别失败：${e.message}` }, { status: 500 });
    }

    // 持久化为 decision_nodes
    for (const c of candidates) {
      const eventId = events.find(e => e.title === c.event_title)?.id;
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

    return NextResponse.json({ candidates });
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
    try {
      const raw = await callLLM({
        settings,
        system: routeSimulatorPrompt(changeVar, originalContext, 1, routeState),
        user: '生成第一站场景（改变后的第一个月）：',
        temperature: 0.85,
      });
      scene = JSON.parse(extractJson(raw));
    } catch (e: any) {
      scene = {
        scene_text: `列车停靠在一个陌生的站台。你走了出去。空气不一样，光线不一样。这不是你熟悉的那条人生。但你也回不去了——至少现在。`,
        next_action: 'offer_choices',
        choices: [
          { id: 'a', label: '四处看看' },
          { id: 'b', label: '找人问路' },
          { id: 'c', label: '坐下想想' },
        ],
      };
    }

    // 保存场景
    const sceneId = await addScene(route.id, 1, 'parallel_month_one',
      scene.scene_text, scene.choices);

    // 更新会话
    await updateSession(sessionId, {
      current_route_id: route.id,
      current_scene_id: sceneId,
      game_state: 'parallel_life',
      transfer_count: session.transfer_count + 1,
    });

    // 记录消息
    await addMessage(sessionId, 'narrator', scene.scene_text, 'parallel_scene', { route_id: route.id, scene_order: 1 });

    return NextResponse.json({
      route,
      scene: { id: sceneId, scene_order: 1, ...scene },
      message: '换乘成功。你已进入第一条平行人生。',
    });
  }

  return NextResponse.json({ error: 'action 必须为 generate 或 execute' }, { status: 400 });
}
