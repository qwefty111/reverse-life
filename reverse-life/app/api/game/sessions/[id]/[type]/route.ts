import { NextRequest, NextResponse } from 'next/server';
import {
  getSession, listEvidence, listPersons, listLifeStages, listLifeEvents,
  listMemoryCards, listInferences, listTraitSignals, listMessages, listRoutes,
} from '@/lib/game/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/game/sessions/:id/state?type=ticket|life-map|memories|people|inferences|story|export */
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string; type: string } }
) {
  const { id, type } = params;
  const session = await getSession(id);
  if (!session) return NextResponse.json({ error: '存档不存在' }, { status: 404 });

  switch (type) {
    case 'ticket': {
      // 车票：基础身份 + 当前状态
      return NextResponse.json({
        nickname: session.nickname,
        age: session.age,
        birth_year: session.birth_year,
        current_city: session.current_city,
        current_route: session.current_route_id,
        current_chapter: session.current_chapter,
        transfer_count: session.transfer_count,
        game_state: session.game_state,
        interaction_count: session.interaction_count,
      });
    }

    case 'life-map': {
      // 人生线路图：阶段 + 事件
      const [stages, events] = await Promise.all([
        listLifeStages(id),
        listLifeEvents(id),
      ]);
      // 构建文本线路（spec 第五章格式）
      const nodes = events.map(ev => ({
        type: ev.is_transfer_candidate ? 'transfer' : ev.info_type === 'confirmed_fact' ? 'confirmed' : 'uncertain',
        year: ev.event_year,
        title: ev.title,
        transfer_score: ev.transfer_score,
      }));
      return NextResponse.json({ stages, events, nodes });
    }

    case 'memories': {
      return NextResponse.json({ memories: await listMemoryCards(id) });
    }

    case 'people': {
      return NextResponse.json({ people: await listPersons(id) });
    }

    case 'inferences': {
      const [inferences, traits] = await Promise.all([
        listInferences(id),
        listTraitSignals(id),
      ]);
      return NextResponse.json({ inferences, trait_signals: traits });
    }

    case 'story': {
      // 历史消息
      const messages = await listMessages(id, 50);
      const lastInteractiveIndex = [...messages]
        .map((message, index) => ({ message, index }))
        .reverse()
        .find(item => item.message.role !== 'user')?.index ?? -1;

      return NextResponse.json({
        messages: messages.map((message, index) => {
          const metadata = parseMessageMetadata(message.metadata);
          const shouldRestoreInteraction = index === lastInteractiveIndex;
          return {
            ...message,
            metadata,
            choices: shouldRestoreInteraction && Array.isArray(metadata?.choices) ? metadata.choices : undefined,
            input_hint: shouldRestoreInteraction ? metadata?.input_hint : undefined,
            feedback_type: shouldRestoreInteraction ? metadata?.feedback_type : undefined,
          };
        }),
      });
    }

    case 'export': {
      // 文字版人生线路摘要
      const [stages, events, persons, evidence, memories, inferences] = await Promise.all([
        listLifeStages(id), listLifeEvents(id), listPersons(id),
        listEvidence(id), listMemoryCards(id), listInferences(id),
      ]);
      const routes = await listRoutes(id);
      const lines: string[] = [];
      lines.push(`# 《回程》— ${session.nickname ?? '匿名乘客'} 的人生线路摘要`);
      lines.push('');
      lines.push(`生成时间：${new Date().toISOString()}`);
      lines.push(`互动次数：${session.interaction_count}  换乘次数：${session.transfer_count}`);
      lines.push('');
      lines.push('## 人生章节');
      if (stages.length === 0) lines.push('（暂无）');
      for (const s of stages) {
        const status = s.confirmed ? '已确认' : '未确认草稿';
        lines.push(`- [${status}] ${s.title}${s.start_age ? `（${s.start_age}-${s.end_age ?? '?'}岁）` : ''}${s.location ? ` @ ${s.location}` : ''}`);
      }
      const chapterFeedback = evidence.filter(e => e.category === 'chapter_feedback');
      if (chapterFeedback.length > 0) {
        lines.push('');
        lines.push('### 章节校准记录');
        for (const item of chapterFeedback) {
          lines.push(`- [${item.source_type}] ${item.content}`);
        }
      }
      lines.push('');
      lines.push('## 关键事件');
      for (const e of events) {
        const mark = e.is_transfer_candidate ? '⇄' : '◆';
        lines.push(`${mark} ${e.event_year ?? '?'} ${e.title}${e.direct_result ? ` → ${e.direct_result}` : ''}`);
      }
      lines.push('');
      lines.push('## 重要人物');
      for (const p of persons) {
        lines.push(`- ${p.name}${p.relation_type ? `（${p.relation_type}）` : ''}${p.support_type ? ` — ${p.support_type}` : ''}`);
      }
      lines.push('');
      lines.push('## 记忆卡');
      for (const m of memories) {
        lines.push(`- [${m.card_type}] ${m.title}${m.content ? `：${m.content}` : ''}`);
      }
      lines.push('');
      const actionEvidence = evidence.filter(e => e.category === 'real_world_action');
      if (actionEvidence.length > 0) {
        lines.push('## 当下行动');
        for (const item of actionEvidence) {
          lines.push(`- [${item.source_type}] ${item.content}`);
        }
        lines.push('');
      }
      lines.push('## 系统的理解');
      for (const inf of inferences) {
        const conf = inf.user_confirmed ? '✓' : '?';
        lines.push(`- ${conf} ${inf.content}（置信度 ${Math.round(inf.confidence * 100)}%）`);
      }
      lines.push('');
      lines.push('## 路线分支');
      for (const r of routes) {
        lines.push(`- ${r.id}（父：${r.parent_route_id ?? '主线'}）— ${r.status}`);
      }
      lines.push('');
      lines.push('---');
      lines.push('注：平行人生内容为虚构推演，不代表真实可能。');
      lines.push('现在未必是所有可能人生中最完美的一条，但它是唯一仍然可以继续改变的一条。');

      const exportName = `huicheng-${session.nickname ?? 'anonymous'}.txt`;
      const encodedName = encodeURIComponent(exportName);

      return new Response(lines.join('\n'), {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Disposition': `attachment; filename="huicheng-export.txt"; filename*=UTF-8''${encodedName}`,
        },
      });
    }

    default:
      return NextResponse.json({ error: `未知类型: ${type}` }, { status: 400 });
  }
}

function parseMessageMetadata(raw: string | null): any {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
