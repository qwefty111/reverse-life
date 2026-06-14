import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { callLLM } from '@/lib/llm-client';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** 测试 LLM 连接：发一个最小请求看是否返回。 */
export async function POST() {
  const db = await getDb();
  const settings = db.getSettings();
  if (!settings) {
    return NextResponse.json({ error: '请先在 /settings 配置 LLM' }, { status: 400 });
  }
  try {
    const out = await callLLM({
      settings,
      system: 'You are a connection tester. Reply with exactly: OK',
      user: 'ping',
      temperature: 0,
    });
    return NextResponse.json({ ok: true, sample: out.slice(0, 100) });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
