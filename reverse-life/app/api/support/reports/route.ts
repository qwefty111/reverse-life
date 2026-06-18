import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const REPORT_TYPES = new Set(['content_safety', 'privacy', 'billing', 'bug', 'other']);

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const reportType = String(body.report_type ?? 'other');
  const content = String(body.content ?? '').trim();
  const sessionId = body.session_id ? String(body.session_id) : null;
  const userKey = body.user_key ? String(body.user_key) : null;

  if (!REPORT_TYPES.has(reportType)) {
    return NextResponse.json({ error: 'report_type 无效' }, { status: 400 });
  }
  if (content.length < 5) {
    return NextResponse.json({ error: 'content 至少 5 个字符' }, { status: 400 });
  }

  const db = await getDb();
  db._raw.run(
    `INSERT INTO support_reports (session_id, user_key, report_type, content) VALUES (?, ?, ?, ?)`,
    [sessionId, userKey, reportType, content]
  );
  const id = db._raw.exec('SELECT last_insert_rowid() AS id')[0]?.values[0]?.[0];
  db._persist();

  return NextResponse.json({ ok: true, report_id: id, status: 'open' });
}
