import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';
import { taggingPrompt, parseTaggingResponse } from '@/lib/prompts';
import { safetyGate } from '@/lib/safety';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 采集：用户回答 → 高危兜底 → LLM 结构化打标 → 存 fragments 表。 */
export async function POST(req: NextRequest) {
  const { question, answer } = await req.json();
  if (!answer || typeof answer !== 'string') {
    return NextResponse.json({ error: 'answer required' }, { status: 400 });
  }

  // 安全兜底
  const gate = safetyGate(answer);
  if (gate.blocked) {
    return NextResponse.json({
      safety: true,
      message: gate.message,
      error: '检测到可能的高危内容，已暂停处理。',
    });
  }

  const db = await getDb();
  const settings = db.getSettings();
  if (!settings) {
    return NextResponse.json({ error: '请先在 /settings 配置 LLM' }, { status: 400 });
  }

  try {
    const { system, user } = taggingPrompt(question || '', answer);
    const raw = await callLLM({ settings, system, user, temperature: 0.2 });
    const tag = parseTaggingResponse(raw);
    const id = db.insertFragment({ raw_answer: answer, ...tag });
    return NextResponse.json({ id, ...tag });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
