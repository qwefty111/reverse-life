import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';
import { pivotPrompt, parsePivotResponse } from '@/lib/prompts';
import { affectedDimensions } from '@/lib/event-graph';
import { safetyGate } from '@/lib/safety';
import type { EventType } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 逆转推演：选节点 + 改变假设 → 事件图谱算维度 → LLM 受约束生成对照+洞察。 */
export async function POST(req: NextRequest) {
  const { fragment_id, change_statement } = await req.json();
  if (!change_statement) {
    return NextResponse.json({ error: 'change_statement required' }, { status: 400 });
  }

  // 安全兜底
  const gate = safetyGate(change_statement);
  if (gate.blocked) {
    return NextResponse.json({ safety: true, message: gate.message, error: '检测到高危内容' });
  }

  const db = await getDb();
  const settings = db.getSettings();
  if (!settings) {
    return NextResponse.json({ error: '请先配置 LLM' }, { status: 400 });
  }

  const fragments = db.listFragments();
  if (fragments.length === 0) {
    return NextResponse.json({ error: '请先采集人生碎片' }, { status: 400 });
  }

  const target = fragment_id ? db.getFragment(Number(fragment_id)) : fragments[0];
  const eventType = (target?.event_type ?? 'self') as EventType;
  const dims = affectedDimensions(eventType);
  const context = fragments
    .map(f => `- ${f.anchor_year ?? '未知年份'}: ${f.raw_answer}`)
    .join('\n');

  try {
    const { system, user } = pivotPrompt(change_statement, context, dims);
    const raw = await callLLM({ settings, system, user, temperature: 0.8 });
    const parsed = parsePivotResponse(raw);
    return NextResponse.json({ change_statement, ...parsed });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
