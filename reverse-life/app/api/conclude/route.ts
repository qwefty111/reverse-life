import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';
import { concludePrompt, parseConcludeResponse } from '@/lib/prompts';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 收口：基于洞察生成洞察信 + 行动卡 + 另一条人生的来信。 */
export async function POST(req: NextRequest) {
  const { insight } = await req.json();
  if (!insight) {
    return NextResponse.json({ error: 'insight required' }, { status: 400 });
  }

  const db = await getDb();
  const settings = db.getSettings();
  if (!settings) {
    return NextResponse.json({ error: '请先配置 LLM' }, { status: 400 });
  }

  const context = db
    .listFragments()
    .map(f => `- ${f.anchor_year ?? '未知年份'}: ${f.raw_answer}`)
    .join('\n');

  try {
    const { system, user } = concludePrompt(insight, context);
    const raw = await callLLM({ settings, system, user, temperature: 0.9 });
    const parsed = parseConcludeResponse(raw);
    return NextResponse.json(parsed);
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
