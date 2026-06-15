import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';
import { extractJson } from '@/lib/prompts';
import {
  getSession, updateSession, listEvidence, listLifeEvents, listPersons,
  listLifeStages, upsertLifeStage,
} from '@/lib/game/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * POST /api/game/sessions/:id/chapters
 * 生成/重新生成人生章节（6-10 章）。
 *
 * body 可选: { force: true } 强制重新生成
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const sessionId = params.id;
  const session = await getSession(sessionId);
  if (!session) return NextResponse.json({ error: '存档不存在' }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const force = body?.force === true;

  // 已有章节且不强制 → 直接返回
  const existing = await listLifeStages(sessionId);
  if (existing.length > 0 && !force) {
    return NextResponse.json({ stages: existing });
  }

  const settings = (await getDb()).getSettings();
  if (!settings) return NextResponse.json({ error: '请先配置 LLM' }, { status: 400 });

  // 收集上下文
  const [evidence, events, persons] = await Promise.all([
    listEvidence(sessionId), listLifeEvents(sessionId), listPersons(sessionId),
  ]);

  if (evidence.length < 5) {
    return NextResponse.json({ error: '信息不足，请继续旅程采集更多人生信息' }, { status: 400 });
  }

  const contextParts: string[] = [];
  contextParts.push('## 已知证据');
  for (const e of evidence.slice(-25)) {
    contextParts.push(`- [${e.source_type}] ${e.category ?? ''}: ${e.content}${e.time_range ? ` (${e.time_range})` : ''}`);
  }
  contextParts.push('\n## 关键事件');
  for (const ev of events) {
    contextParts.push(`- ${ev.event_year ?? '?'} ${ev.title}${ev.direct_result ? ` → ${ev.direct_result}` : ''}`);
  }
  contextParts.push('\n## 重要人物');
  for (const p of persons) {
    contextParts.push(`- ${p.name}（${p.relation_type ?? '关系未知'}）`);
  }

  let chapters: any[] = [];
  try {
    const raw = await callLLM({
      settings,
      system: `你是《回程》的人生章节编辑器。基于玩家提供的人生证据，生成 6-10 个连续的人生章节。

# 章节要求
1. 每章有明确标题（10-20 字，有画面感，如"在稳定被反复强调的家庭里长大"）
2. 章节按时间顺序排列
3. 最后一章必须是"现在"
4. 基于证据生成，不得编造未提供的细节
5. 区分 confirmed_fact（玩家明述）和 ai_inference（推断），推断的章节标题要含蓄

# 输出严格 JSON
{
  "chapters": [
    {
      "title": "章节标题",
      "start_age": 6,
      "end_age": 12,
      "location": "地点（可选）",
      "role": "当时角色（学生/员工等，可选）",
      "core_goal": "那个阶段的核心目标（可选）",
      "emotion": "那个阶段的主导情绪（可选）",
      "info_basis": "confirmed_fact | ai_inference"
    }
  ]
}
只输出 JSON。`,
      user: `玩家称呼：${session.nickname ?? '未知'}，年龄：${session.age ?? '?'}\n\n${contextParts.join('\n')}\n\n生成人生章节：`,
      temperature: 0.6,
    });
    const parsed = JSON.parse(extractJson(raw));
    chapters = parsed.chapters ?? [];
  } catch (e: any) {
    return NextResponse.json({ error: `章节生成失败：${e.message}` }, { status: 500 });
  }

  // 持久化（force 模式下先清旧）
  // 注：listLifeStages 没有 delete，用 upsert 覆盖 ord
  const saved = [];
  for (let i = 0; i < chapters.length; i++) {
    const c = chapters[i];
    const id = await upsertLifeStage(sessionId, {
      title: c.title,
      start_age: c.start_age ?? null,
      end_age: c.end_age ?? null,
      location: c.location ?? null,
      role: c.role ?? null,
      core_goal: c.core_goal ?? null,
      emotion: c.emotion ?? null,
      confirmed: 0,
      ord: i,
    });
    saved.push({ id, ...c, ord: i });
  }

  await updateSession(sessionId, { game_state: 'chapter_review' });

  return NextResponse.json({
    stages: saved,
    follow_up: '请查看这些章节。你可以确认、修改标题，或告诉我哪一章最不像你。',
  });
}

/**
 * PATCH /api/game/sessions/:id/chapters
 * 修改单个章节（确认/改标题/删除标记）。
 * body: { stage_id: number, title?: string, confirmed?: boolean }
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const sessionId = params.id;
  const body = await req.json().catch(() => ({}));
  const stageId = Number(body?.stage_id);
  if (!stageId) return NextResponse.json({ error: 'stage_id 必填' }, { status: 400 });

  await upsertLifeStage(sessionId, {
    id: stageId,
    title: body.title,
    confirmed: body.confirmed === true ? 1 : 0,
  });

  return NextResponse.json({ ok: true });
}
