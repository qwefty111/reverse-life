import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';
import { extractJson } from '@/lib/prompts';
import {
  getSession, updateSession, listEvidence, listLifeEvents, listPersons,
  listLifeStages, upsertLifeStage, addEvidence,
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
  const supplement = typeof body?.supplement === 'string' ? body.supplement.trim() : '';
  if (supplement) {
    await addEvidence(
      sessionId,
      supplement.startsWith('章节补充：') ? supplement : `章节补充：${supplement}`,
      'self_interpretation',
      'chapter_feedback',
      '人生章节校准',
      0.82,
    );
  }

  // 已有章节且不强制 → 直接返回
  const existing = await listLifeStages(sessionId);
  if (existing.length > 0 && !force) {
    return NextResponse.json({ stages: existing });
  }

  // 收集上下文
  const [evidence, events, persons] = await Promise.all([
    listEvidence(sessionId), listLifeEvents(sessionId), listPersons(sessionId),
  ]);

  const db = await getDb();
  const settings = db.getSettings();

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
  if (!settings || evidence.length < 5) {
    chapters = fallbackChapters(session, evidence, events, persons);
  } else {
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
    } catch {
      chapters = fallbackChapters(session, evidence, events, persons);
    }
  }

  // 持久化（force 模式下先清旧）
  if (force) {
    db._raw.run('DELETE FROM life_stages WHERE session_id = ?', [sessionId]);
    db._persist();
  }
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
    fallback: !settings || evidence.length < 5,
  });
}

function fallbackChapters(session: any, evidence: any[], events: any[], persons: any[]): any[] {
  const nowAge = session.age ?? null;
  const city = session.current_city ?? '当前城市';
  const allText = [
    ...evidence.map(e => e.content ?? ''),
    ...events.map(e => `${e.title ?? ''} ${e.direct_result ?? ''}`),
  ].join('\n');
  const mainPerson = persons[0]?.name;
  const transitionAge = parseMentionedAge(allText, nowAge) ?? (nowAge ? Math.max(18, Math.min(nowAge - 1, Math.round(nowAge * 0.78))) : null);
  const hasTeachingWork = /老师|教师|学校|教学|语文|课程|代课|考编|培训机构|师范|照顾/.test(allText);
  const hasBusinessWork = /创业|咖啡|咖啡店|小店|经营|生意|客人|销售|现金流|收入|辞职/.test(allText);
  const hasCurrentAiWork = /AI|软件|后端|产品|团队|互联网|开发|程序/.test(allText);
  const hasEducation = /大学|专业|学校|学习|上课|机械|软件|编程|师范|市场营销/.test(allText);
  const hasOldTrack = /工厂|铁饭碗|原来|过去|旧|机械|毕业|培训机构|销售|稳定收入/.test(allText);
  const hasTransition = /转行|转向|改变|离开|方向|编程|AI|软件|考编|创业|辞职|开店|咖啡店/.test(allText);
  const hasMigration = /来到|一个人|搬到|迁|城市|宁波|北京|上海|深圳|杭州|广州|成都|南京|武汉|西安|苏州|厦门|重庆|天津/.test(allText);
  const startTitle = hasTeachingWork
    ? '在师范、学校和照顾责任里确定起点'
    : hasBusinessWork
      ? '在市场、销售和经营能力里确定起点'
      : hasEducation
        ? '在最初的专业和能力里确定起点'
        : '早年背景还需要由你亲自命名';
  const oldTrackTitle = hasTeachingWork
    ? '在培训机构与家庭期待之间停留'
    : hasBusinessWork
      ? '在销售收入与创业念头之间停留'
      : hasOldTrack
        ? '在熟悉但未必满意的旧轨道里停留'
        : '第一段现实方向开始成形';
  const transitionTitle = hasTeachingWork
    ? '从培训机构走向学校老师与考编'
    : hasBusinessWork
      ? '从稳定销售收入转向创业开店'
      : hasTransition
        ? '在不确定中转向新的职业轨道'
        : '一次尚未完全命名的方向变化';
  const transitionGoal = hasTeachingWork
    ? '在教学、稳定和家庭照顾之间重新安排自己'
    : hasBusinessWork
      ? '离开稳定收入，尝试用自己的方式经营生活'
      : hasTransition
        ? '离开旧轨道，进入更想靠近的方向'
        : null;
  const currentTitle = hasTeachingWork
    ? `在${city}做老师，承担学校与家庭照顾的双重责任`
    : hasBusinessWork
      ? `在${city}经营小店并承担现金流压力`
      : hasCurrentAiWork
        ? `在${city}承担 AI 产品与团队压力`
        : `现在生活在${city}`;

  return [
    {
      title: startTitle,
      start_age: null,
      end_age: hasEducation && transitionAge ? Math.max(18, transitionAge - 1) : null,
      location: null,
      role: hasEducation ? '学生' : null,
      info_basis: hasEducation ? 'confirmed_fact' : 'ai_inference',
    },
    {
      title: oldTrackTitle,
      start_age: hasEducation && transitionAge ? Math.max(18, transitionAge - 4) : null,
      end_age: transitionAge,
      location: null,
      role: hasOldTrack ? '早期职业角色' : null,
      info_basis: hasOldTrack ? 'confirmed_fact' : 'ai_inference',
    },
    {
      title: transitionTitle,
      start_age: transitionAge,
      end_age: transitionAge,
      location: null,
      core_goal: transitionGoal,
      emotion: '犹豫与行动并存',
      info_basis: hasTransition ? 'confirmed_fact' : 'ai_inference',
    },
    {
      title: hasMigration ? `来到${city}，从陌生处重新开始` : `${city}的生活逐渐成为现在`,
      start_age: transitionAge,
      end_age: nowAge,
      location: city,
      role: '重新建立生活的人',
      info_basis: city === '当前城市' ? 'ai_inference' : 'confirmed_fact',
    },
    {
      title: mainPerson ? `${mainPerson}成为这条路上的重要牵引` : '重要关系正在路线旁浮现',
      start_age: null,
      end_age: nowAge,
      location: null,
      role: '关系中的自己',
      info_basis: mainPerson ? 'confirmed_fact' : 'ai_inference',
    },
    {
      title: currentTitle,
      start_age: nowAge,
      end_age: nowAge,
      location: city,
      role: '现在的自己',
      core_goal: '继续在责任与改变之间寻找余地',
      info_basis: 'confirmed_fact',
    },
  ];
}

function parseMentionedAge(text: string, currentAge?: number | null): number | null {
  const matches: number[] = [];
  const agePattern = /(\d{1,2})\s*岁/g;
  let match: RegExpExecArray | null;
  while ((match = agePattern.exec(text)) !== null) {
    matches.push(Number(match[1]));
  }
  const plausible = matches.filter(age => age >= 12 && age <= 80);
  if (currentAge) {
    const eventAge = plausible.find(age => age < currentAge - 1);
    if (eventAge) return eventAge;
  }
  return plausible[0] ?? null;
}

/**
 * PATCH /api/game/sessions/:id/chapters
 * 修改章节草稿。
 * body:
 * - { confirm_all: true }
 * - { order_ids: number[] }
 * - { stage_id: number, title?: string, confirmed?: boolean }
 * - { stage_id: number, action: 'seal' }
 */
export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const sessionId = params.id;
  const session = await getSession(sessionId);
  if (!session) return NextResponse.json({ error: '存档不存在' }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const stages = await listLifeStages(sessionId);

  if (body?.confirm_all === true) {
    if (stages.length === 0) {
      return NextResponse.json({ error: '还没有可确认的章节草稿' }, { status: 400 });
    }
    for (const stage of stages) {
      await upsertLifeStage(sessionId, { id: stage.id, confirmed: 1 });
    }
    await addEvidence(
      sessionId,
      `章节确认：用户确认当前 ${stages.length} 章人生路线草稿，可用于识别换乘站。`,
      'self_interpretation',
      'chapter_feedback',
      '人生章节校准',
      0.9,
    );
    const updated = await listLifeStages(sessionId);
    return NextResponse.json({ ok: true, stages: updated });
  }

  if (Array.isArray(body?.order_ids)) {
    const orderIds: number[] = body.order_ids.map((id: unknown) => Number(id));
    const currentIds = stages.map(stage => Number(stage.id)).sort((a, b) => a - b);
    const nextIds = [...orderIds].sort((a, b) => a - b);
    const sameSet = currentIds.length === nextIds.length
      && currentIds.every((id, index) => id === nextIds[index]);

    if (!sameSet) {
      return NextResponse.json({ error: '章节顺序必须包含当前草稿里的全部章节，不能多也不能少。' }, { status: 400 });
    }

    const titleById = new Map(stages.map(stage => [Number(stage.id), stage.title]));
    for (let i = 0; i < orderIds.length; i += 1) {
      await upsertLifeStage(sessionId, { id: orderIds[i], ord: i, confirmed: 0 });
    }
    await addEvidence(
      sessionId,
      `章节调序：用户将章节顺序调整为：${orderIds.map((id: number, index: number) => `${index + 1}. ${titleById.get(id) ?? `章节${id}`}`).join('；')}。`,
      'self_interpretation',
      'chapter_feedback',
      '人生章节校准',
      0.86,
    );
    const updated = await listLifeStages(sessionId);
    return NextResponse.json({ ok: true, stages: updated });
  }

  const stageId = Number(body?.stage_id);
  if (!stageId) return NextResponse.json({ error: 'stage_id 必填' }, { status: 400 });

  const target = stages.find(stage => Number(stage.id) === stageId);
  if (!target) return NextResponse.json({ error: '这张章节卡不属于当前存档' }, { status: 404 });

  if (body?.action === 'seal') {
    if (stages.length <= 1) {
      return NextResponse.json({ error: '草稿里只剩一章，不能再封存。' }, { status: 400 });
    }
    const db = await getDb();
    db._raw.run('DELETE FROM life_stages WHERE id = ? AND session_id = ?', [stageId, sessionId]);
    db._persist();

    const remaining = stages.filter(stage => Number(stage.id) !== stageId);
    for (let i = 0; i < remaining.length; i += 1) {
      await upsertLifeStage(sessionId, { id: remaining[i].id, ord: i, confirmed: 0 });
    }
    await addEvidence(
      sessionId,
      `章节封存：用户将「${target.title}」暂时移出人生章节草稿。该操作属于章节校准，不应写作 confirmed_fact。`,
      'self_interpretation',
      'chapter_feedback',
      '人生章节校准',
      0.84,
    );
    const updated = await listLifeStages(sessionId);
    return NextResponse.json({ ok: true, stages: updated, sealed: target });
  }

  const patch: any = { id: stageId };
  if (typeof body?.title === 'string') patch.title = body.title.trim();
  if ('confirmed' in body) patch.confirmed = body.confirmed === true ? 1 : 0;
  if (Object.keys(patch).length === 1) {
    return NextResponse.json({ error: '没有可更新的章节字段' }, { status: 400 });
  }

  await upsertLifeStage(sessionId, patch);

  if (typeof body?.title === 'string' && body.title.trim()) {
    await addEvidence(
      sessionId,
      `章节改名：用户将「${target.title}」改为「${body.title.trim()}」。`,
      'self_interpretation',
      'chapter_feedback',
      '人生章节校准',
      0.86,
    );
  }

  const updated = await listLifeStages(sessionId);
  return NextResponse.json({ ok: true, stages: updated });
}
